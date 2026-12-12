// Prueba de la lista de pendientes: node pruebas/pendientes.test.mjs
import assert from 'node:assert/strict';
const mem = new Map(); let llena = false;
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, removeItem: k => mem.delete(k),
  setItem: (k, v) => { if (llena) throw new Error('QuotaExceeded'); mem.set(k, String(v)); } };
console.warn = () => {};
const P = await import('../js/pendientes.js');
const espera = () => new Promise(r => setTimeout(r, 10));
let conflictos = 0, fallas = 0; P.siHayConflicto(() => conflictos++); P.siFallaLaMemoria(() => fallas++);
const SENTINELA = new (class FieldValue {})();
const rechaza = () => Promise.reject(Object.assign(new Error('x'), { code: 'permission-denied' }));
const tienda = (commit, uid = 'ana') => ({ newId: () => 'auto1', uid: () => uid, commit });

// 1) Se anota ANTES de mandar (id, uid, opId y datos planos) y sale al confirmar el servidor.
let ok, vistoAlMandar;
const k = P.guardarConPendiente(tienda(ops => { vistoAlMandar = P.lista()[0]; return new Promise(r => ok = r); }),
  [{ t: 'set', c: 'ventas', id: null, data: { totalCent: 50000, fecha: SENTINELA, piezas: ['p1'] } }], { tipo: 'venta', texto: 'A-000001' });
assert.match(k, /^ventas\/auto1#/);
assert.equal(vistoAlMandar.uid, 'ana');
assert.match(vistoAlMandar.opId, /^[0-9a-f-]{36}$/);
assert.deepEqual(vistoAlMandar.ops, [{ t: 'set', c: 'ventas', id: 'auto1', data: { totalCent: 50000, piezas: ['p1'], opId: vistoAlMandar.opId } }]);
ok(); await espera();
assert.equal(P.lista().length, 0);

// 2) El servidor rechaza → conflicto con sus datos para recapturar.
P.guardarConPendiente(tienda(rechaza), [{ t: 'set', c: 'ventas', id: 'A-000002', data: { totalCent: 100 } }], { tipo: 'venta' });
await espera();
assert.equal(P.lista()[0].estado, 'conflicto');
assert.equal(P.lista()[0].ops[0].data.totalCent, 100);
assert.equal(conflictos, 1);
// Otra venta con el mismo folio no borra el aviso de la rechazada.
const otra = P.guardarConPendiente(tienda(async () => {}), [{ t: 'set', c: 'ventas', id: 'A-000002', data: { totalCent: 900 } }], { tipo: 'venta' });
assert.equal(P.lista().length, 2);
await espera();
assert.deepEqual(P.lista().map(p => [p.estado, p.ops[0].data.totalCent]), [['conflicto', 100]]);
assert.ok(!P.lista().some(p => p.clave === otra));
P.confirmar(P.lista()[0].clave);

// 3) Sin documento nuevo con firma no se acepta (ni bitácora ni errores).
assert.throws(() => P.guardarConPendiente(tienda(rechaza), [{ t: 'update', c: 'piezas', id: 'p1', data: {} }], { tipo: 'x' }));
assert.throws(() => P.guardarConPendiente(tienda(rechaza), [{ t: 'set', c: 'bitacora', id: 'b1', data: {} }], { tipo: 'x' }));

// 4) Al abrir: solo los de esta cuenta. Existe con su opId y creadoPor → sale; otro ocupó el folio → conflicto;
//    no existe → conflicto; la consulta falla → sigue; de otra cuenta → no se toca.
const pend = (id, uid = 'ana') => [`ventas/${id}`, { clave: `ventas/${id}`, c: 'ventas', id, uid, opId: 'op-' + id, estado: 'pendiente', desde: 0, ops: [] }];
mem.set('alucines-pendientes-v1', JSON.stringify(Object.fromEntries([pend('si'), pend('ocupado'), pend('otroAutor'), pend('no'), pend('red'), pend('deBeto', 'beto')])));
const servidor = { si: { creadoPor: 'ana', opId: 'op-si' }, ocupado: { creadoPor: 'ana', opId: 'op-otra' }, otroAutor: { creadoPor: 'beto', opId: 'op-otroAutor' } };
await P.revisarAlAbrir({ uid: () => 'ana', esperarSubida: async () => {}, getServidor: async (c, id) => {
  if (id === 'red') throw new Error('sin red'); return servidor[id] || null; } });
assert.deepEqual(Object.fromEntries(P.lista().map(p => [p.id, p.estado])),
  { ocupado: 'conflicto', otroAutor: 'conflicto', no: 'conflicto', red: 'pendiente', deBeto: 'pendiente' });
assert.equal(P.lista().find(p => p.id === 'ocupado').motivo, 'Otro registro ocupó ese folio');
P.vaciar();

// 5) Memoria del celular llena: la venta sigue en la lista (en RAM), un rechazo sale en rojo y avisa.
llena = true; fallas = 0;
P.guardarConPendiente(tienda(rechaza), [{ t: 'set', c: 'ventas', id: 'A-000009', data: { totalCent: 7 } }], { tipo: 'venta' });
assert.equal(P.lista().length, 1);
assert.ok(fallas >= 1);
await espera();
assert.equal(P.lista()[0].estado, 'conflicto');
llena = false; P.vaciar();

// 6) Lista dañada: no se sobrescribe, se ve como conflicto, y lo nuevo también cuenta (en RAM).
mem.set('alucines-pendientes-v1', '{roto');
P.guardarConPendiente(tienda(() => new Promise(() => {})), [{ t: 'set', c: 'ventas', id: 'A-000010', data: {} }], { tipo: 'venta' });
assert.deepEqual(P.lista().map(p => p.clave.split('#')[0]), ['danado', 'ventas/A-000010']);
assert.equal(mem.get('alucines-pendientes-v1'), '{roto');
P.vaciar();
assert.equal(P.lista().length, 0);
console.log('pendientes: todo bien');
