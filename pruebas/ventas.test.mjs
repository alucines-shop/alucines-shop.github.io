// Folios, descuento y paquete de una venta: node pruebas/ventas.test.mjs
import assert from 'node:assert/strict';
import { siguienteFolio, folioCorto, idFolio, sumar, opsVenta, opsAnulada, opsCancelar, opsAbono, opsCancelaAbono, huecos } from '../js/venta-paquete.js';

const caja = { serie: 'A', ultimo: 7, turnoId: 't1' };
assert.equal(idFolio('A', 12), 'A-000012');
assert.equal(folioCorto('A-000120'), 'A-120');
assert.equal(siguienteFolio(caja, []), 8);
assert.equal(siguienteFolio(caja, [{ c: 'ventas', id: 'A-000009' }, { c: 'ventas', id: 'B-000040' }, { c: 'efectivo', id: 'x' }]), 10);   // no repite uno rechazado ni cuenta otra caja
assert.throws(() => siguienteFolio(caja, [{ c: 'ventas', id: 'A-000057' }]));

const l = (piezaId, precioCent, costoCent) => ({ piezaId, productoId: 'p', desc: 'Tenis', talla: '27', codigo: 'AL-1', precioCent, costoCent });
const lineas = [l('a', 33333, 10000), l('b', 33333, 0), l('c', 33334, 5000)];
const s = sumar(lineas, 10001);
assert.equal(s.totalCent, 89999);
assert.equal(s.lineas.reduce((a, x) => a + x.descCent, 0), 10001);
assert.ok(s.lineas.every(x => x.finalCent === x.precioCent - x.descCent && x.finalCent >= 0));

const { id, ops } = opsVenta({ caja, numero: 8, lineas, descuentoCent: 10001, pagos: { efectivo: 50000, tarjeta: 39999, transferencia: 0 }, canal: 'tienda', dia: '2026-12-11', ahora: 'T' });
const de = c => ops.filter(o => o.c === c);
assert.equal(id, 'A-000008');
assert.equal(ops[0].c, 'ventas');   // el primero firma el paquete (pendientes.js)
assert.equal(de('ventas')[0].data.pagadoCent, 89999);
assert.equal(de('cajas')[0].data.ultimo, 8);
assert.deepEqual([de('piezas').length, de('movimientos').length, de('abonos').length], [3, 3, 2]);   // sin abono en cero
assert.equal(de('abonos').reduce((a, o) => a + o.data.montoCent, 0), 89999);

assert.equal(opsAnulada({ id: 'A-000008', uid: 'u', dia: 'd', ahora: 'T' }).length, 1);   // la caja no se mueve
const v = (serie, numero) => ({ serie, numero });
assert.deepEqual(huecos([v('A', 3), v('A', 7), v('A', 5), v('B', 1)], [{ c: 'ventas', id: 'A-000006' }]), ['A-000004']);
assert.deepEqual(huecos([]), []);
const c = opsCancelar({ venta: { id, ...de('ventas')[0].data }, motivo: 'No le quedó', uid: 'u', turnoId: null, dia: 'd', ahora: 'T' });
assert.equal(c.filter(o => o.c === 'abonos').reduce((a, o) => a + o.data.montoCent, 0), 89999);
assert.equal(c.filter(o => o.c === 'piezas' && o.data.estado === 'disponible').length, 3);
// A cuenta, cambio a favor, abono y sus cancelaciones: el saldo se mueve lo mismo y en sentido contrario.
const mas = n => n, saldo = l => l.filter(o => o.c === 'clientes').reduce((a, o) => a + o.data.saldoCent, 0);
const a = pagos => opsVenta({ caja, numero: 9, lineas, descuentoCent: 0, pagos, canal: 'tienda', dia: 'd', ahora: 'T', clienteId: 'k', mas });
for (const [pagos, debe, estado] of [[{}, 100000, 'credito'], [{ efectivo: 30000, tarjeta: 10000 }, 60000, 'credito'], [{ efectivo: 100000 }, 0, 'pagada'], [{ efectivo: 110000 }, -10000, 'pagada']]) {
  const r = a(pagos), venta = { id: r.id, ...r.ops[0].data };
  assert.deepEqual([saldo(r.ops), venta.estado], [debe, estado]);
  assert.equal(saldo(opsCancelar({ venta, motivo: 'x', uid: 'u', turnoId: 't', dia: 'd', ahora: 'T', mas })), -debe || 0);
}
assert.deepEqual(a({ efectivo: 1 }).ops.filter(o => o.c === 'abonos').map(o => o.id), ['A-000009-efectivo']);
assert.throws(() => opsVenta({ caja, numero: 9, lineas, descuentoCent: 0, pagos: {}, canal: 'tienda', dia: 'd', ahora: 'T', mas }));   // a cuenta sin clienta
const ab = opsAbono({ id: 'x1', clienteId: 'k', metodo: 'efectivo', montoCent: 500, turnoId: 't', dia: 'd', mas });
assert.equal(saldo(ab), -500);
assert.equal(saldo(opsCancelaAbono({ abono: { id: 'x1', ...ab[0].data }, motivo: 'x', turnoId: 't', dia: 'd', ahora: 'T', mas })), 500);
console.log('ventas: todo bien');
