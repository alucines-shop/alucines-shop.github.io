// Prueba de la lista de pendientes: node pruebas/pendientes.test.mjs
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const P = await import('../js/pendientes.js');
const espera = () => new Promise(r => setTimeout(r, 10));
let conflictos = 0; P.siHayConflicto(() => conflictos++);

// 1) El servidor confirma → sale de la lista. El id null se llena antes de anotar.
let ok; const store = { commit: ops => { ops.forEach(o => o.id ??= 'auto1'); return new Promise(r => ok = r); } };
const k = P.guardarConPendiente(store, [{ t: 'set', c: 'ventas', id: null, data: {} }], { tipo: 'venta', texto: 'A-000001' });
assert.equal(k, 'ventas/auto1');
assert.equal(P.lista().length, 1);
ok(); await espera();
assert.equal(P.lista().length, 0);

// 2) El servidor rechaza → queda como conflicto y avisa.
const malo = { commit: () => Promise.reject(Object.assign(new Error('x'), { code: 'permission-denied' })) };
P.guardarConPendiente(malo, [{ t: 'set', c: 'ventas', id: 'A-000002', data: {} }], { tipo: 'venta' });
await espera();
assert.equal(P.lista()[0].estado, 'conflicto');
assert.match(P.lista()[0].motivo, /no lo aceptó/);
assert.equal(conflictos, 1);
P.confirmar('ventas/A-000002');

// 3) Al abrir: lo de una sesión anterior se confirma si está en el servidor, y si no, es conflicto.
mem.set('alucines-pendientes-v1', JSON.stringify({
  'ventas/si': { clave: 'ventas/si', c: 'ventas', id: 'si', crea: true, estado: 'pendiente', desde: 0 },
  'ventas/no': { clave: 'ventas/no', c: 'ventas', id: 'no', crea: true, estado: 'pendiente', desde: 0 },
  'ventas/red': { clave: 'ventas/red', c: 'ventas', id: 'red', crea: true, estado: 'pendiente', desde: 0 },
}));
await P.revisarAlAbrir({ esperarSubida: async () => {}, getServidor: async (c, id) => {
  if (id === 'red') throw new Error('sin red'); return id === 'si' ? { id } : null; } });
const l = Object.fromEntries(P.lista().map(p => [p.id, p.estado]));
assert.deepEqual(l, { no: 'conflicto', red: 'pendiente' });
console.log('pendientes: todo bien');
