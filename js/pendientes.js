// Registro propio de lo que se guardó sin que el servidor lo confirme (estándar de infraestructura §6.2 + condiciones de
// Seguridad para T2). Si el servidor rechaza un paquete hecho sin internet, Firebase lo deshace en el celular y la venta
// desaparecería: por eso aquí se guarda el paquete completo en datos planos hasta que el servidor lo confirme, para poder
// volver a capturarlo. Quien llama manda ids (clienteId…), nunca nombres ni teléfonos.
const K = 'alucines-pendientes-v1';
const CARGA = Date.now();   // lo anotado antes de abrir la app es de una sesión anterior
const oyentes = new Set();
let alConflicto = () => {}, alFallar = () => {};

// Si lo guardado está dañado NO se reemplaza por una lista vacía: se muestra como conflicto y bloquea Salir.
const DANADO = { clave: 'danado', tipo: 'memoria', texto: 'Lista del celular dañada', estado: 'conflicto',
  motivo: 'No se pudo leer lo que estaba sin subir. No salgas de la app y avisa a la agencia', desde: 0, ops: [] };
function leer() {
  const raw = localStorage.getItem(K);
  if (!raw) return {};
  const p = JSON.parse(raw);   // si falla, lanza: nadie escribe encima
  if (!p || typeof p !== 'object') throw new Error('dañado');
  return p;
}
function escribir(p) { localStorage.setItem(K, JSON.stringify(p)); avisar(); }
function avisar() { const l = lista(); oyentes.forEach(f => f(l)); }
function cambiar(fn) {
  try { const p = leer(); fn(p); escribir(p); }
  catch (e) { console.warn(e); alFallar(); avisar(); }
}

export function lista() { try { return Object.values(leer()); } catch { return [DANADO]; } }
export const alCambiar = f => { oyentes.add(f); f(lista()); };
export const siHayConflicto = f => { alConflicto = f; };
export const siFallaLaMemoria = f => { alFallar = f; };   // no se pudo guardar en el celular: avisar en rojo
export const vaciar = () => { localStorage.removeItem(K); avisar(); };   // solo "Salir de todos modos"

export const confirmar = clave => cambiar(p => { delete p[clave]; });
export function conflicto(clave, motivo) {
  let c = null;
  cambiar(p => { if (p[clave]) { p[clave].estado = 'conflicto'; p[clave].motivo = motivo; c = p[clave]; } });
  if (c) alConflicto(c);
}

// Copia en datos planos: quita serverTimestamp, increment y demás objetos de Firebase (no se pueden guardar en texto).
function plano(v) {
  if (v == null || ['string', 'number', 'boolean'].includes(typeof v)) return v;
  if (Array.isArray(v)) return v.map(plano);
  if (Object.getPrototypeOf(v) === Object.prototype) {
    const r = {}; for (const [k, x] of Object.entries(v)) { const y = plano(x); if (y !== undefined) r[k] = y; } return r;
  }
  return undefined;
}

// Guarda sin bloquear la pantalla. Orden: ids → anotar en el celular → mandar. El paquete debe CREAR un documento
// (t:'set'), que es el que se consulta en el servidor para saber si llegó.
export function guardarConPendiente(store, ops, { tipo, texto = '' }) {
  const doc = ops.find(o => o.t === 'set');
  if (!doc) throw new Error('guardarConPendiente: el paquete debe crear un documento (t:"set")');
  for (const o of ops) if (o.id == null) o.id = store.newId(o.c);
  const clave = `${doc.c}/${doc.id}`;
  cambiar(p => { p[clave] = { clave, tipo, texto: String(texto).slice(0, 80), c: doc.c, id: doc.id, desde: Date.now(),
    estado: 'pendiente', ops: plano(ops.map(({ t, c, id, data }) => ({ t, c, id, data }))) }; });
  store.commit(ops).then(() => confirmar(clave), e => conflicto(clave, e?.code === 'permission-denied'
    ? 'El servidor no lo aceptó (¿alguien más vendió esa pieza?)' : 'No se pudo guardar'));
  return clave;
}

// Al abrir con internet: lo de una sesión anterior se quita solo si el servidor tiene su documento. Si el servidor
// contesta que no existe (después de subir lo que había: también termina si hubo rechazo) → conflicto. Si la consulta
// falla (sin red, permiso…) sigue pendiente.
export async function revisarAlAbrir(store) {
  const viejos = lista().filter(p => p.estado === 'pendiente' && p.desde < CARGA);
  if (!viejos.length) return;
  await store.esperarSubida();
  for (const p of viejos) {
    const d = await store.getServidor(p.c, p.id).catch(() => undefined);
    if (d === undefined) continue;
    if (d) confirmar(p.clave); else conflicto(p.clave, 'No llegó al servidor');
  }
}
