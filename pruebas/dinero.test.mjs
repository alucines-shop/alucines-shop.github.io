// Prueba rápida de dinero.js y fechas.js: node pruebas/dinero.test.mjs
import assert from 'node:assert/strict';
import { aCent, pesos, usdAMxn, repartir, corteCaja } from '../js/dinero.js';
import { diaDe, mesDe } from '../js/fechas.js';

assert.equal(aCent('1,234.5'), 123450);
assert.equal(aCent('$ 80'), 8000);
assert.equal(aCent('0.07'), 7);
assert.equal(aCent('1.234'), null);
assert.equal(aCent('-5'), null);
assert.equal(aCent('abc'), null);
assert.equal(usdAMxn(2500, 184000), 46000);              // 25.00 USD × 18.40 = $460.00
assert.deepEqual(repartir(100, [1, 1, 1]), [34, 33, 33]);
assert.deepEqual(repartir(1000, [0, 0]), [500, 500]);     // bases en cero → partes iguales
for (const [t, b] of [[1856, [8000, 12000, 2500]], [6000, [2, 4, 0.5]], [1, [3, 3, 3]], [999999, [7, 11, 13, 17]]])
  assert.equal(repartir(t, b).reduce((a, c) => a + c, 0), t);   // nunca sobra ni falta un centavo
assert.match(pesos(123450), /^\$1,234\.50$/);
assert.equal(diaDe(new Date('2026-12-11T05:30:00Z')), '2026-12-10');   // 23:30 en México sigue siendo el día 10
assert.equal(mesDe(new Date('2026-12-11T05:30:00Z')), '2026-12');
assert.deepEqual(corteCaja(50000, [{ tipo: 'entrada', montoCent: 10000 }, { tipo: 'salida', montoCent: 2550 }]), { entradasCent: 10000, salidasCent: 2550, ventasEfectivoCent: 0, reembolsosEfectivoCent: 0, esperadoCent: 57450, tarjetaCent: 0, transferenciaCent: 0 });
const ab = (tipo, metodo, montoCent, estado = 'ok') => ({ tipo, metodo, montoCent, estado });
assert.deepEqual(corteCaja(1000, [], [ab('pago_venta', 'efectivo', 500), ab('reembolso', 'efectivo', 200), ab('pago_venta', 'tarjeta', 900), ab('reembolso', 'transferencia', 50), ab('pago_venta', 'efectivo', 7, 'cancelado')]),
  { entradasCent: 0, salidasCent: 0, ventasEfectivoCent: 500, reembolsosEfectivoCent: 200, esperadoCent: 1300, tarjetaCent: 900, transferenciaCent: -50 });
assert.equal(corteCaja(0, [], [ab('abono_cuenta', 'efectivo', 900), ab('cancela_abono', 'efectivo', 400)]).esperadoCent, 500);
assert.equal(corteCaja(0, []).esperadoCent, 0);
console.log('dinero y fechas: todo bien');
