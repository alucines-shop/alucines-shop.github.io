// Dinero SIEMPRE en centavos enteros (int). Nunca guardar decimales. (Estándar de infraestructura de la agencia §5.1)
export function aCent(texto) {                       // "1,234.5" -> 123450 ; inválido -> null
  const s = String(texto ?? '').replace(/[\s,$]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [e, d = ''] = s.split('.');
  return Number(e) * 100 + Number((d + '00').slice(0, 2));
}
const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const pesos = c => MXN.format((Number(c) || 0) / 100);
export const pct = (cent, porcentaje) => Math.round(cent * porcentaje / 100);
// Dólares a pesos con tipo de cambio en diezmilésimos (18.2345 -> 182345).
export const usdAMxn = (usdCent, tc4) => Math.round(usdCent * tc4 / 10000);

// Reparte un total en centavos según bases (precio, peso, 1 = igual) sin que sobre ni falte un centavo
// (método del mayor residuo). La suma del resultado es SIEMPRE igual a totalCent.
export function repartir(totalCent, bases) {
  const n = bases.length; if (!n) return [];
  const suma = bases.reduce((a, b) => a + b, 0);
  const b = suma > 0 ? bases : bases.map(() => 1), s = suma > 0 ? suma : n;
  const exactos = b.map(x => totalCent * x / s);
  const res = exactos.map(Math.floor);
  const falta = totalCent - res.reduce((a, c) => a + c, 0);
  exactos.map((x, i) => [x - Math.floor(x), i]).sort((p, q) => q[0] - p[0])
    .slice(0, falta).forEach(([, i]) => res[i]++);
  return res;
}

// Efectivo que debe haber en la caja: fondo + entradas − salidas + ventas en efectivo − devoluciones en efectivo.
// movs: [{ tipo: 'entrada' | 'salida', montoCent }] · abonos: [{ tipo, metodo, montoCent, estado }] ('reembolso' y 'cancela_abono' = dinero que se devolvió)
export function corteCaja(fondoCent, movs, abonos = []) {
  const suma = t => movs.filter(m => m.tipo === t).reduce((a, m) => a + m.montoCent, 0);
  const entradasCent = suma('entrada'), salidasCent = suma('salida');
  const pagos = (metodo, devuelto) => abonos.filter(a => a.estado === 'ok' && a.metodo === metodo && ['reembolso', 'cancela_abono'].includes(a.tipo) === devuelto).reduce((a, x) => a + x.montoCent, 0);
  const ventasEfectivoCent = pagos('efectivo', false), reembolsosEfectivoCent = pagos('efectivo', true);
  return { entradasCent, salidasCent, ventasEfectivoCent, reembolsosEfectivoCent, esperadoCent: fondoCent + entradasCent - salidasCent + ventasEfectivoCent - reembolsosEfectivoCent,
    tarjetaCent: pagos('tarjeta', false) - pagos('tarjeta', true), transferenciaCent: pagos('transferencia', false) - pagos('transferencia', true) };
}
