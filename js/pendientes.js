// Registro propio de lo que se guardó sin que el servidor lo confirme (estándar de infraestructura §6.2 + condiciones de
// Seguridad para T2). Si el servidor rechaza un paquete hecho sin internet, Firebase lo deshace en el celular y la venta
// desaparecería: por eso aquí se guarda el paquete completo en datos planos hasta que el servidor lo confirme, para poder
// volver a capturarlo. Quien llama manda ids (clienteId…), nunca nombres ni teléfonos.
const K = 'alucines-pendientes-v1';
const CARGA = Date.now();   // lo anotado antes de abrir la app es de una sesión anterior
const oyentes = new Set();
let alConflicto = () => {}, alFallar = () => {};
const ram = {};   // lo que el celular no dejó guardar (memoria llena o lista dañada): sigue contando hasta que se confirme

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
function avisar() { const l = lista(); oyentes.forEach(f => f(l)); }
// El cambio va al celular y a la memoria; si se pudo guardar en el celular, la copia en memoria sobra.
function cambiar(fn) {
  let p = null, guardado = false;
  try { p = leer(); fn(p); localStorage.setItem(K, JSON.stringify(p)); guardado = true; } catch (e) { console.warn(e); }
  fn(ram);
  if (guardado) { for (const k of Object.keys(ram)) if (k in p) delete ram[k]; }
  else alFallar();
  avisar();
}

export function lista() {
  let p; try { p = leer(); } catch { return [DANADO, ...Object.values(ram)]; }
  return Object.values({ ...p, ...ram });
}
export const alCambiar = f => { oyentes.add(f); f(lista()); };
export const siHayConflicto = f => { alConflicto = f; };
export const siFallaLaMemoria = f => { alFallar = f; };   // no se pudo guardar en el celular: avisar en rojo
export const vaciar = () => { localStorage.removeItem(K); for (const k of Object.keys(ram)) delete ram[k]; avisar(); };   // solo "Salir de todos modos"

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
// (t:'set', con firma: no bitacora ni errores), que es el que se consulta en el servidor para saber si llegó. Ese documento
// lleva un opId al azar: así se sabe que es ESTA operación y no otra que usó el mismo folio.
const SIN_FIRMA = ['bitacora', 'errores', 'miembros', 'solicitudes', 'ajustes'];
export function guardarConPendiente(store, ops, { tipo, texto = '' }) {
  const doc = ops.find(o => o.t === 'set' && !SIN_FIRMA.includes(o.c));
  if (!doc) throw new Error('guardarConPendiente: el paquete debe crear un documento con firma (t:"set")');
  for (const o of ops) if (o.id == null) o.id = store.newId(o.c);
  const opId = crypto.randomUUID(), uid = store.uid();
  if (doc.c !== 'fotos') doc.data = { ...doc.data, opId };   // fotos tiene campos exactos en sus reglas
  const clave = `${doc.c}/${doc.id}#${opId}`;   // con opId: otra operación con el mismo folio no borra el aviso de esta
  cambiar(p => { p[clave] = { clave, tipo, texto: String(texto).slice(0, 80), c: doc.c, id: doc.id, uid, opId, desde: Date.now(),
    estado: 'pendiente', ops: plano(ops.map(({ t, c, id, data }) => ({ t, c, id, data: c === 'clientes' ? {} : data }))) }; });   // nunca nombres ni teléfonos
  store.commit(ops).then(() => confirmar(clave), e => conflicto(clave, e?.code === 'permission-denied'
    ? 'El servidor no lo aceptó (¿alguien más vendió esa pieza?)' : 'No se pudo guardar'));
  return clave;
}

// Al abrir con internet: lo de una sesión anterior DE ESTA CUENTA se quita solo si el servidor tiene su documento creado
// por esta cuenta y con el mismo opId. Si no existe (después de subir lo que había: también termina si hubo rechazo) o lo
// ocupó otra operación → conflicto. Si la consulta falla (sin red, permiso…) sigue pendiente. Los de otra cuenta no se tocan.
export async function revisarAlAbrir(store) {
  const uid = store.uid();
  const viejos = lista().filter(p => p.estado === 'pendiente' && p.desde < CARGA && p.uid === uid);
  if (!viejos.length) return;
  await store.esperarSubida();
  for (const p of viejos) {
    const d = await store.getServidor(p.c, p.id).catch(() => undefined);
    if (d === undefined) continue;
    if (d && d.creadoPor === p.uid && (p.c === 'fotos' || d.opId === p.opId)) confirmar(p.clave);
    else conflicto(p.clave, d ? 'Otro registro ocupó ese folio' : 'No llegó al servidor');
  }
}
