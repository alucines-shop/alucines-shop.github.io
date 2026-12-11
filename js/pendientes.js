// Registro propio de lo que se guardó sin que el servidor lo confirme (estándar de infraestructura §6.2).
// Si el servidor rechaza un paquete hecho sin internet cuando la app ya estaba cerrada, Firebase lo deshace sin avisar:
// esta lista (en el celular) es lo que permite avisar. Solo guarda tipo, un texto corto y la ruta del documento,
// nunca nombres, teléfonos ni montos.
const K = 'alucines-pendientes-v1';
const CARGA = Date.now();   // lo anotado antes de abrir la app es de una sesión anterior
const oyentes = new Set();
let alConflicto = () => {};

const leer = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } };
function escribir(p) { localStorage.setItem(K, JSON.stringify(p)); const l = lista(); oyentes.forEach(f => f(l)); }

export const lista = () => Object.values(leer());
export const alCambiar = f => { oyentes.add(f); f(lista()); };
export const siHayConflicto = f => { alConflicto = f; };
export const vaciar = () => escribir({});

export function anotar(clave, info) { const p = leer(); p[clave] = { clave, ...info, desde: Date.now(), estado: 'pendiente' }; escribir(p); }
export function confirmar(clave) { const p = leer(); delete p[clave]; escribir(p); }
export function conflicto(clave, motivo) {
  const p = leer(); if (!p[clave]) return;
  p[clave].estado = 'conflicto'; p[clave].motivo = motivo; escribir(p); alConflicto(p[clave]);
}

// Guarda sin bloquear la pantalla: store.commit solo se cumple cuando el SERVIDOR confirma (sin internet, hasta que vuelva).
// Se vigila el primer documento que el paquete crea (ops con t:'set'); store.commit le pone id a las que traen id: null.
export function guardarConPendiente(store, ops, { tipo, texto = '' }) {
  const listo = store.commit(ops);
  const doc = ops.find(o => o.t === 'set') || ops[0];
  const clave = `${doc.c}/${doc.id}`;
  anotar(clave, { tipo, texto: String(texto).slice(0, 80), c: doc.c, id: doc.id, crea: doc.t === 'set' });
  listo.then(() => confirmar(clave), e => conflicto(clave, e?.code === 'permission-denied'
    ? 'El servidor no lo aceptó (¿alguien más vendió esa pieza?)' : 'No se pudo guardar'));
  return clave;
}

// Al abrir con internet: lo que quedó pendiente de una sesión anterior se confirma si su documento ya está en el servidor.
// shortcut: si el paquete solo cambiaba documentos (crea: false), no hay cómo saber si llegó y se da por bueno; cuando T8
// tenga paquetes sin documento nuevo, agregarles uno (bitácora) para poder revisarlos.
export async function revisarAlAbrir(store) {
  const viejos = lista().filter(p => p.estado === 'pendiente' && p.desde < CARGA);
  if (!viejos.length) return;
  await store.esperarSubida();
  for (const p of viejos) {
    if (!p.crea) { confirmar(p.clave); continue; }
    const d = await store.getServidor(p.c, p.id).catch(() => undefined);
    if (d === undefined) continue;   // sin red: se revisa la próxima vez
    if (d) confirmar(p.clave); else conflicto(p.clave, 'No llegó al servidor');
  }
}
