// Prueba de la lista de pendientes: node pruebas/pendientes.test.mjs
import assert from 'node:assert/strict';
const mem = new Map(); let llena = false;
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, removeItem: k => mem.delete(k),
  setItem: (k, v) => { if (llena) throw new Error('QuotaExceeded'); mem.set(k, String(v)); } };
const P = await import('../js/pendientes.js');
const espera = () => new Promise(r => setTimeout(r, 10));
let conflictos = 0, fallas = 0; P.siHayConflicto(() => conflictos++); P.siFallaLaMemoria(() => fallas++);
const SENTINELA = new (class FieldValue {})();

// 1) Se anota ANTES de mandar (con id ya puesto y datos planos) y sale al confirmar el servidor.
let ok, vistoAlMandar;
const store = { newId: () => 'auto1', commit: ops => { vistoAlMandar = P.lista()[0]; return new Promise(r => ok = r); } };
const k = P.guardarConPendiente(store, [{ t: 'set', c: 'ventas', id: null, data: { totalCent: 50000, fecha: SENTINELA, piezas: ['p1'] } }], { tipo: 'venta', texto: 'A-000001' });
assert.equal(k, 'ventas/auto1');
assert.deepEqual(vistoAlMandar.ops, [{ t: 'set', c: 'ventas', id: 'auto1', data: { totalCent: 50000, piezas: ['p1'] } }]);
ok(); await espera();
assert.equal(P.lista().length, 0);

// 2) El servidor rechaza → conflicto con sus datos para recapturar.
const malo = { newId: () => 'x', commit: () => Promise.reject(Object.assign(new Error('x'), { code: 'permission-denied' })) };
P.guardarConPendiente(malo, [{ t: 'set', c: 'ventas', id: 'A-000002', data: { totalCent: 100 } }], { tipo: 'venta' });
await espera();
assert.equal(P.lista()[0].estado, 'conflicto');
assert.equal(P.lista()[0].ops[0].data.totalCent, 100);
assert.equal(conflictos, 1);
P.confirmar('ventas/A-000002');

// 3) Sin documento nuevo no se acepta.
assert.throws(() => P.guardarConPendiente(store, [{ t: 'update', c: 'piezas', id: 'p1', data: {} }], { tipo: 'x' }));

// 4) Al abrir: existe → sale; no existe → conflicto; la consulta falla → sigue pendiente.
mem.set('alucines-pendientes-v1', JSON.stringify(Object.fromEntries(['si', 'no', 'red'].map(id =>
  [`ventas/${id}`, { clave: `ventas/${id}`, c: 'ventas', id, estado: 'pendiente', desde: 0, ops: [] }]))));
await P.revisarAlAbrir({ esperarSubida: async () => {}, getServidor: async (c, id) => {
  if (id === 'red') throw new Error('sin red'); return id === 'si' ? { id } : null; } });
assert.deepEqual(Object.fromEntries(P.lista().map(p => [p.id, p.estado])), { no: 'conflicto', red: 'pendiente' });

// 5) Lista dañada: no se sobrescribe, se ve como conflicto. Memoria llena: avisa.
mem.set('alucines-pendientes-v1', '{roto');
assert.equal(P.lista()[0].clave, 'danado');
P.confirmar('ventas/no');
assert.equal(mem.get('alucines-pendientes-v1'), '{roto');
assert.equal(fallas, 1);
P.vaciar(); llena = true;
P.guardarConPendiente({ newId: () => 'y', commit: () => new Promise(() => {}) }, [{ t: 'set', c: 'ventas', id: null, data: {} }], { tipo: 'venta' });
assert.equal(fallas, 2);
console.log('pendientes: todo bien');
