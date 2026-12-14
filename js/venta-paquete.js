// Arma las escrituras de una venta o un abono (sin pantalla: se prueba con node y en el emulador). Todo va en UN paquete: o se guarda completo o nada.
import { repartir } from './dinero.js';

export const METODOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' };
export const CANALES = { tienda: 'Tienda', instagram: 'Instagram', whatsapp: 'WhatsApp', facebook: 'Facebook', otro: 'Otro' };
export const MAX_LINEAS = 30;
const SALTO = 50;   // igual que en las reglas: folios que puede adelantar la caja de una vez

export const idFolio = (serie, n) => `${serie}-${String(n).padStart(6, '0')}`;
export const folioCorto = id => String(id).replace(/-0+(?=\d)/, '-');   // A-000123 → A-123

// Siguiente folio de la caja. Los folios que siguen anotados en el celular (sin subir o rechazados) NO se vuelven a usar:
// el cliente ya se llevó ese número y el aviso de lo que no se subió se guarda con ese folio.
export function siguienteFolio(caja, pendientes) {
  const usados = pendientes.filter(p => p.c === 'ventas' && p.id.startsWith(caja.serie + '-')).map(p => Number(p.id.slice(2)));
  const n = Math.max(caja.ultimo, ...usados) + 1;
  if (n > caja.ultimo + SALTO) throw new Error('Hay muchas ventas sin subir. Revisa el aviso de arriba antes de seguir vendiendo.');
  return n;
}

// Reparte el descuento entre las piezas según su precio, sin perder un centavo.
export function sumar(lineas, descuentoCent = 0) {
  const desc = repartir(descuentoCent, lineas.map(l => l.precioCent));
  const r = lineas.map((l, i) => ({ ...l, descCent: desc[i], finalCent: l.precioCent - desc[i] }));
  const suma = k => r.reduce((a, l) => a + l[k], 0);
  return { lineas: r, subtotalCent: suma('precioCent'), descuentoCent, totalCent: suma('finalCent'), costoCent: suma('costoCent') };
}

// lineas: [{ piezaId, productoId, desc, talla, codigo, precioCent, costoCent }] · pagos: { efectivo: 1000, … } · ahora = fecha del servidor
// Lo que no se paga queda en la cuenta de la clienta (clienteId) y lo que se paga de más, a su favor. mas = store.mas (sumar en el servidor).
export function opsVenta({ caja, numero, lineas, descuentoCent, pagos, canal, dia, ahora, clienteId = null, mas }) {
  const id = idFolio(caja.serie, numero), turnoId = caja.turnoId || null, s = sumar(lineas, descuentoCent);
  const pagados = Object.entries(pagos).filter(([, c]) => c > 0);
  const pagadoCent = pagados.reduce((a, [, c]) => a + c, 0), debe = s.totalCent - pagadoCent;
  if (debe && !clienteId) throw new Error('Falta elegir a la clienta.');
  return { id, ops: [
    { t: 'set', c: 'ventas', id, data: { serie: caja.serie, numero, tipo: debe > 0 ? 'credito' : 'contado', canal, clienteId, ...s, lineas: s.lineas.map(({ codigo, ...l }) => l),
      pagadoCent, pagos: Object.fromEntries(pagados), turnoId, estado: debe > 0 ? 'credito' : 'pagada', cancelacion: null, dia } },
    { t: 'update', c: 'cajas', id: caja.serie, data: { ultimo: numero } },
    ...lineas.flatMap(l => [
      { t: 'update', c: 'piezas', id: l.piezaId, data: { estado: 'vendida', ventaCol: 'ventas', ventaId: id, fechaSalida: ahora } },
      { t: 'set', c: 'movimientos', id: null, data: { tipo: 'venta', cant: -1, piezaId: l.piezaId, productoId: l.productoId, talla: l.talla, codigo: l.codigo, costoCent: l.costoCent, ventaId: id, dia } },
    ]),
    ...pagados.map(([metodo, montoCent]) => ({ t: 'set', c: 'abonos', id: `${id}-${metodo}`, data: { tipo: 'pago_venta', ventaId: id, metodo, montoCent, turnoId, estado: 'ok', cancelacion: null, dia } })),
    ...(debe ? [moverSaldo(clienteId, mas(debe), `ventas/${id}`, dia)] : []),
  ] };
}

// El saldo de la clienta solo se mueve junto con su venta o su abono: las reglas comparan los dos.
const moverSaldo = (id, cambio, ultimoMov, dia) => ({ t: 'update', c: 'clientes', id, data: { saldoCent: cambio, ultimoMov, movDia: dia } });
export function opsAbono({ id, clienteId, metodo, montoCent, turnoId, dia, mas }) {
  return [
    { t: 'set', c: 'abonos', id, data: { tipo: 'abono_cuenta', clienteId, metodo, montoCent, turnoId, estado: 'ok', cancelacion: null, dia } },
    moverSaldo(clienteId, mas(-montoCent), `abonos/${id}`, dia),
  ];
}
// El abono no se borra: se anota su devolución (mismo medio, en el turno de hoy) y la deuda regresa.
export function opsCancelaAbono({ abono, motivo, turnoId, dia, ahora, mas }) {
  const id = abono.id + '-dev', { clienteId, metodo, montoCent } = abono;
  return [
    { t: 'set', c: 'abonos', id, data: { tipo: 'cancela_abono', abonoId: abono.id, clienteId, metodo, montoCent, turnoId, estado: 'ok', cancelacion: null, dia } },
    moverSaldo(clienteId, mas(montoCent), `abonos/${id}`, dia),
    { t: 'set', c: 'bitacora', id: null, data: { accion: 'cancelar_abono', detalle: `Abono ${abono.id} · ${motivo}`.slice(0, 200), fecha: ahora } },
  ];
}

// Folios que faltan entre las ventas de la lista (por caja). Los que siguen en el celular sin subir no cuentan.
export function huecos(ventas, pendientes = []) {
  const series = new Map(), r = [];
  for (const v of ventas) { if (!series.has(v.serie)) series.set(v.serie, new Set()); series.get(v.serie).add(v.numero); }
  const enCelular = new Set(pendientes.filter(p => p.c === 'ventas').map(p => p.id));
  for (const [serie, nums] of series) for (let n = Math.min(...nums); n < Math.max(...nums); n++)
    if (!nums.has(n) && !enCelular.has(idFolio(serie, n))) r.push(idFolio(serie, n));
  return r;
}

// Folio saltado (su venta no la aceptó el servidor): el admin lo llena con una venta anulada, en cero y con motivo.
export function opsAnulada({ id, uid, dia, ahora }) {
  const serie = id[0], numero = Number(id.slice(2));
  return [
    { t: 'set', c: 'ventas', id, data: { serie, numero, tipo: 'contado', canal: 'otro', lineas: [], subtotalCent: 0, descuentoCent: 0, totalCent: 0, costoCent: 0,
      pagadoCent: 0, pagos: {}, turnoId: null, estado: 'anulada', cancelacion: { motivo: 'La venta no se pudo guardar', uid, fecha: ahora }, dia } },
  ];
}

// Cancelar: la venta no se borra; se marca, las piezas vuelven al inventario, cada pago se devuelve por el mismo medio y la cuenta de la clienta queda como antes.
export function opsCancelar({ venta, motivo, uid, turnoId, dia, ahora, mas }) {
  const debe = venta.totalCent - venta.pagadoCent;
  return [
    { t: 'update', c: 'ventas', id: venta.id, data: { estado: 'cancelada', cancelacion: { motivo, uid, fecha: ahora } } },
    ...venta.lineas.flatMap(l => [
      { t: 'update', c: 'piezas', id: l.piezaId, data: { estado: 'disponible', ventaCol: null, ventaId: null, fechaSalida: null } },
      { t: 'set', c: 'movimientos', id: null, data: { tipo: 'cancelacion', cant: 1, piezaId: l.piezaId, productoId: l.productoId, talla: l.talla, costoCent: l.costoCent, ventaId: venta.id, motivo, dia } },
    ]),
    ...Object.entries(venta.pagos).map(([metodo, montoCent]) => ({ t: 'set', c: 'abonos', id: `${venta.id}-dev-${metodo}`, data: { tipo: 'reembolso', ventaId: venta.id, metodo, montoCent, turnoId, estado: 'ok', cancelacion: null, dia } })),
    ...(debe ? [moverSaldo(venta.clienteId, mas(-debe), `ventas/${venta.id}`, dia)] : []),
    { t: 'set', c: 'bitacora', id: null, data: { accion: 'cancelar_venta', detalle: `Venta ${folioCorto(venta.id)} · ${motivo}`.slice(0, 200), fecha: ahora } },
  ];
}
