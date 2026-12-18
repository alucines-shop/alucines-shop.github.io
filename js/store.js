// Capa de datos de Alucines. Todo el negocio vive en Firestore bajo tiendas/alucines/{colección}/{id},
// así el dueño y la administradora ven lo mismo. Solo entran cuentas aprobadas (lo deciden las reglas: firestore.rules).
// En modo prueba (solo en la computadora, ?demo=1) usa datos de ejemplo en memoria.
// Copia local de Firebase dentro del repo (no se carga de internet; ver js/vendor/firebase-13.4.0/LEEME.md).
import * as P from './pendientes.js';
const FB = './vendor/firebase-13.4.0/';
const TIENDA = ['tiendas', 'alucines'];
// Colecciones que llevan firma (quién creó y quién cambió). miembros, solicitudes y ajustes tienen su propia forma.
// (bitacora sí lleva firma: las reglas piden creadoPor. errores no: su regla pide campos exactos.)
const SIN_FIRMA = new Set(['miembros', 'solicitudes', 'ajustes', 'errores']);

// Firma de quién creó / cambió. set = documento nuevo; update y merge = cambio.
const firmar = (o, uid, ahora) => SIN_FIRMA.has(o.c) ? o.data
  : o.t === 'set' ? { ...o.data, creado: ahora, creadoPor: uid, actualizado: ahora, actualizadoPor: uid }
  : { ...o.data, actualizado: ahora, actualizadoPor: uid };
const sinRed = () => Object.assign(new Error('Esto necesita internet. Conéctate y vuelve a intentar.'), { code: 'sin-internet' });

export async function createStore(config, { demo = false, como = 'admin', simular = '' } = {}) {
  return demo ? demoStore(como, simular) : firebaseStore(config);
}

async function firebaseStore(cfg) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FB + 'firebase-app.js'),
    import(FB + 'firebase-auth.js'),
    import(FB + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(cfg);
  // initializeAuth (y no getAuth) para no cargar el código de "entrar con Google" (ventanas emergentes) desde apis.google.com:
  // solo usamos correo y contraseña, y la CSP lo bloquearía.
  const auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
  auth.languageCode = 'es';
  let db;
  try {
    db = F.initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    });
  } catch (e) {
    db = F.initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  const unsubs = [], datos = [];  // unsubs: mi registro de miembro · datos: listas del negocio
  const cancelar = () => datos.splice(0).forEach(f => f());
  const ref = (c, id) => F.doc(db, ...TIENDA, c, id);
  const quien = () => auth.currentUser;
  const yo = u => u && { uid: u.uid, email: u.email, nombre: u.displayName || '', verificado: u.emailVerified };

  return {
    mode: 'firebase',
    onAuth(cb) { A.onAuthStateChanged(auth, u => cb(yo(u))); },
    entrar: (correo, pass) => A.signInWithEmailAndPassword(auth, correo, pass),
    async crearCuenta(nombre, correo, pass) {
      const { user } = await A.createUserWithEmailAndPassword(auth, correo, pass);
      await A.updateProfile(user, { displayName: nombre });
      await A.sendEmailVerification(user);
      return yo(user);
    },
    reenviarCorreo: () => A.sendEmailVerification(quien()),
    // Vuelve a leer la cuenta (para saber si ya confirmó su correo) y renueva el permiso que leen las reglas.
    async refrescar() { const u = quien(); if (!u) return null; await A.reload(u); await u.getIdToken(true); return yo(auth.currentUser); },
    olvide: correo => A.sendPasswordResetEmail(auth, correo),
    // Al salir se borra la copia de los datos que quedó en el celular. Si hay cosas sin subir no sale ('pendientes'),
    // salvo forzar (solo admin, desde app.js): lo que no subió se pierde.
    // Devuelve false si no se pudo borrar (por ejemplo, la app sigue abierta en otra pestaña).
    async salir(forzar = false) {
      if (!forzar && P.lista().length) return 'pendientes';
      P.vaciar();
      cancelar(); unsubs.splice(0).forEach(f => f());
      await A.signOut(auth);
      try { await F.terminate(db); await F.clearIndexedDbPersistence(db); return true; }
      catch (e) { console.warn('No se pudo borrar la copia local', e); return false; }
    },
    // Deja de escuchar todo (por ejemplo, cuando le quitan el acceso).
    cancelar,
    // La persona borra su propia cuenta (mientras espera aprobación): primero su solicitud, luego la cuenta.
    async borrarMiCuenta() {
      const u = quien(); if (!u) return;
      try { await F.deleteDoc(ref('solicitudes', u.uid)); } catch (e) { console.warn(e); }
      await A.deleteUser(u);
    },
    // Mi registro de miembro (para saber si estoy aprobado). Cada quien puede leer el suyo.
    escucharMiembro(uid, cb, onErr) {
      unsubs.push(F.onSnapshot(ref('miembros', uid), s => cb(s.exists() ? s.data() : null), onErr));
    },
    async miSolicitud(uid) { const s = await F.getDoc(ref('solicitudes', uid)); return s.exists() ? s.data() : null; },
    pedirAcceso(uid, nombre, correo) {
      return F.setDoc(ref('solicitudes', uid), { correo, nombre: nombre.slice(0, 60), creado: F.serverTimestamp() });
    },
    newId: c => F.doc(F.collection(db, ...TIENDA, c)).id,
    uid: () => quien()?.uid || null,
    // filtros: { donde: [[campo, op, valor]…], orden: [campo, 'desc'], limite: n } o null. Nunca colecciones enormes enteras.
    // conEstado: avisa también cuando solo cambia cache/subiendo (por ejemplo, al confirmar el servidor).
    // Devuelve la función para dejar de escuchar esa lista.
    // cb(lista, { cache: datos guardados en el celular, subiendo: hay cambios sin confirmar }).
    listen(c, filtros, cb, onErr) {
      const { donde = [], orden, limite, conEstado = false } = filtros || {};
      const q = F.query(F.collection(db, ...TIENDA, c), ...donde.map(w => F.where(...w)),
        ...(orden ? [F.orderBy(...orden)] : []), ...(limite ? [F.limit(limite)] : []));
      const dejar = F.onSnapshot(q, { includeMetadataChanges: conEstado }, s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })),
        { cache: s.metadata.fromCache, subiendo: s.metadata.hasPendingWrites }), onErr);
      datos.push(dejar);
      return dejar;
    },
    // ops: [{ t: 'set' | 'merge' | 'update' | 'del', c: colección, id (null = nuevo), data }]. Se guardan juntas (todas o ninguna).
    // merge solo sobre documentos que ya existen (o resumenes): si crea, no lleva creadoPor y las reglas lo rechazan.
    // Les pone id a las que traen null ANTES de esperar (quien llama lo lee en ops[i].id). La promesa se cumple cuando el
    // servidor confirma: sin internet tarda hasta que vuelva, así que para no congelar la pantalla usar guardarConPendiente.
    async commit(ops) {
      for (const o of ops) if (o.id == null) o.id = F.doc(F.collection(db, ...TIENDA, o.c)).id;
      const uid = quien().uid, ahora = F.serverTimestamp();
      // Un solo paquete = todo o nada. Más de 400 no cabe: partirlo dejaría la mitad guardada si falla la otra.
      if (ops.length > 400) throw new Error('Demasiados cambios juntos (más de 400). Hazlo en partes.');
      const b = F.writeBatch(db);
      for (const o of ops) {
        const r = ref(o.c, o.id);
        if (o.t === 'del') b.delete(r);
        else if (o.t === 'update') b.update(r, firmar(o, uid, ahora));
        else b.set(r, firmar(o, uid, ahora), { merge: o.t === 'merge' });
      }
      await b.commit();
    },
    // Leer y escribir con la última versión del servidor (vender con internet). Sin internet avisa de inmediato.
    // fn recibe { get(c, id) → doc | null, escribir(op) } con las mismas ops que commit.
    async transaccion(fn) {
      if (!navigator.onLine) throw sinRed();   // solo una pista: abajo también se atrapa 'unavailable'
      const uid = quien().uid, ahora = F.serverTimestamp();
      return F.runTransaction(db, tx => fn({
        get: async (c, id) => { const s = await tx.get(ref(c, id)); return s.exists() ? { id: s.id, ...s.data() } : null; },
        escribir(o) {
          if (o.id == null) o.id = F.doc(F.collection(db, ...TIENDA, o.c)).id;
          const r = ref(o.c, o.id);
          if (o.t === 'del') tx.delete(r);
          else if (o.t === 'update') tx.update(r, firmar(o, uid, ahora));
          else tx.set(r, firmar(o, uid, ahora), { merge: o.t === 'merge' });
        },
      })).catch(e => {
        if (e?.code === 'unavailable') throw sinRed();
        if (e?.code === 'permission-denied') throw Object.assign(new Error('No se pudo: alguien más lo cambió o no tienes permiso.'), { code: e.code });
        throw e;
      });
    },
    // Lee directo del servidor (no de la copia del celular). Sin internet falla.
    async getServidor(c, id) { const s = await F.getDocFromServer(ref(c, id)); return s.exists() ? { id: s.id, ...s.data() } : null; },
    mas: n => F.increment(n),   // sumar en el servidor: dos celulares sin internet no se pisan el saldo
    esperarSubida: () => F.waitForPendingWrites(db),
    ahora: () => F.serverTimestamp(),
  };
}

// ===== Modo prueba: todo en memoria, nada sale de la computadora =====
// simular (solo para probar): 'sinred' = nada se confirma, como sin internet · 'rechazar' = el servidor rechaza cada paquete.
function demoStore(como, simular) {
  const data = seed(como);
  const subs = {}, miembroSubs = [];
  let n = 0, cbAuth = null, usuario = null;
  const lista = c => Object.entries(data[c] || {}).map(([id, d]) => ({ id, ...d }));
  const emit = c => {
    (subs[c] || []).forEach(cb => cb(lista(c), false));
    if (c === 'miembros' && usuario) miembroSubs.forEach(cb => cb(data.miembros[usuario.uid] || null));
  };
  const USUARIOS = {
    admin: { uid: 'demo-admin', email: 'administradora@ejemplo.com', nombre: 'Administradora', verificado: true },
    socia: { uid: 'demo-ana', email: 'ana@ejemplo.com', nombre: 'Ana Torres', verificado: true },
    pendiente: { uid: 'demo-nuevo', email: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', verificado: true },
    rechazado: { uid: 'demo-nuevo', email: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', verificado: true },
    sinverificar: { uid: 'demo-nuevo', email: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', verificado: false },
  };
  return {
    mode: 'demo',
    onAuth(cb) { cbAuth = cb; setTimeout(() => cb(null), 50); },
    async entrar() { usuario = { ...USUARIOS[como] || USUARIOS.admin }; cbAuth(usuario); },
    async crearCuenta(nombre, correo) { usuario = { uid: 'demo-nuevo', email: correo, nombre, verificado: false }; cbAuth(usuario); return usuario; },
    async reenviarCorreo() {},
    async refrescar() { if (usuario) usuario.verificado = true; return usuario; },
    async olvide() {},
    async salir(forzar = false) {
      if (!forzar && P.lista().length) return 'pendientes';
      P.vaciar(); for (const k in subs) delete subs[k]; usuario = null; miembroSubs.length = 0; cbAuth(null); return true;
    },
    cancelar() { for (const k in subs) delete subs[k]; },
    async borrarMiCuenta() { if (usuario) delete data.solicitudes[usuario.uid]; usuario = null; miembroSubs.length = 0; cbAuth(null); },
    escucharMiembro(uid, cb) { miembroSubs.push(cb); setTimeout(() => cb(data.miembros[uid] || null), 30); },
    async miSolicitud(uid) { return data.solicitudes[uid] || null; },
    async pedirAcceso(uid, nombre, correo) { data.solicitudes[uid] = { correo, nombre, creado: new Date() }; emit('solicitudes'); },
    newId: () => 'd' + Date.now().toString(36) + (n++),
    uid: () => usuario?.uid || null,
    listen(c, filtros, cb) {
      const f = l => filtrar(l, filtros);
      const oir = l => cb(f(l), { cache: simular === 'sinred', subiendo: false });
      (subs[c] = subs[c] || []).push(oir);
      setTimeout(() => oir(lista(c)), 30);
      return () => { subs[c] = (subs[c] || []).filter(x => x !== oir); };
    },
    commit(ops) {
      for (const o of ops) if (o.id == null) o.id = 'd' + Date.now().toString(36) + (n++);
      const antes = structuredClone(data), touched = new Set();
      for (const o of ops) {
        data[o.c] = data[o.c] || {};
        if (o.t === 'del') delete data[o.c][o.id];
        else if (o.t === 'update' || o.t === 'merge') data[o.c][o.id] = aplicar(data[o.c][o.id] || {}, o.data);
        else data[o.c][o.id] = { ...o.data, creado: new Date(), creadoPor: usuario?.uid };
        touched.add(o.c);
      }
      touched.forEach(emit);
      if (simular === 'sinred') return new Promise(() => {});   // como Firestore sin internet: se ve en pantalla, no se confirma
      if (simular === 'rechazar') return new Promise((_, no) => setTimeout(() => {
        for (const c of touched) data[c] = antes[c] || {};   // el servidor lo rechaza y el celular lo deshace
        touched.forEach(emit); no(Object.assign(new Error('rechazado'), { code: 'permission-denied' }));
      }, 400));
      return Promise.resolve();
    },
    async transaccion(fn) {
      if (simular === 'sinred' || !navigator.onLine) throw sinRed();
      const ops = [], r = await fn({ get: async (c, id) => (data[c] || {})[id] ? { id, ...data[c][id] } : null, escribir: o => ops.push(o) });
      await this.commit(ops); return r;
    },
    async getServidor(c, id) { if (simular === 'sinred') throw sinRed(); return (data[c] || {})[id] ? { id, ...data[c][id] } : null; },
    mas: n => new Mas(n),
    esperarSubida: () => simular === 'sinred' ? new Promise(() => {}) : Promise.resolve(),
    ahora: () => new Date(),
  };
}

// Suma en memoria: lo mismo que hace increment en Firestore.
class Mas { constructor(n) { this.n = n; } }
const aplicar = (antes, cambio) => ({ ...antes, ...Object.fromEntries(Object.entries(cambio).map(([k, v]) => [k, v instanceof Mas ? (antes[k] || 0) + v.n : v])) });

// Filtros de listen en memoria (mismos que Firestore para ==, !=, <, <=, >, >=, in).
function filtrar(l, filtros) {
  const { donde = [], orden, limite } = filtros || {};
  const ops = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b,
    '>': (a, b) => a > b, '>=': (a, b) => a >= b, in: (a, b) => b.includes(a) };
  let r = l.filter(d => donde.every(([k, op, v]) => ops[op](d[k], v)));
  if (orden) { const [k, dir] = orden, s = dir === 'desc' ? -1 : 1; r = r.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * s); }
  return limite ? r.slice(0, limite) : r;
}

// Datos de ejemplo (ropa importada) para probar sin tocar la información real.
function seed(como) {
  const hoy = new Date();
  const miembros = {
    'demo-admin': { correo: 'administradora@ejemplo.com', nombre: 'Administradora', rol: 'admin', activo: true, aprobadoPor: 'demo-admin', aprobadoEl: hoy },
    'demo-ana': { correo: 'ana@ejemplo.com', nombre: 'Ana Torres', rol: 'socia', activo: true, aprobadoPor: 'demo-admin', aprobadoEl: hoy },
    'demo-luz': { correo: 'luz@ejemplo.com', nombre: 'Luz Ramírez', rol: 'socia', activo: true, aprobadoPor: 'demo-admin', aprobadoEl: hoy },
  };
  if (como === 'rechazado') miembros['demo-nuevo'] = { correo: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', rol: 'vendedora', activo: false, aprobadoPor: 'demo-admin', aprobadoEl: hoy };
  const solicitudes = como === 'admin'
    ? { 'demo-dueno': { correo: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', creado: hoy } }
    : {};
  // Inventario de ejemplo (sin fotos): [tipo, marca, modelo, color, precio, tallas por pieza]
  const productos = {}, piezas = {};
  [['tenis', 'Steve Madden', 'Tenis Possession', 'Blanco/rosa', 169000, ['24', '27', '27', '27.5']],
   ['bolsa', 'Coach', 'Bolsa Tote City', 'Camel', 489000, ['Única']],
   ['ropa', 'EA7 Emporio Armani', 'Playera logo', 'Negro', 129000, ['M', 'G', 'XL']],
   ['perfume', 'Michael Kors', 'Wonderlust', '', 215000, ['100 ml']],
   ['pantalon', 'True Religion', 'Pantalón Ricky straight', 'Azul', 185000, []]].forEach(([tipo, marca, modelo, color, precioCent, tallas], i) => {
    const pid = 'demo-p' + i;
    // Dueña de cada producto (el último queda sin asignar, como el inventario de antes de 0.11.0).
    const [duenaUid, duenaNombre] = [['demo-admin', 'Administradora'], ['demo-admin', 'Administradora'], ['demo-ana', 'Ana Torres'], ['demo-luz', 'Luz Ramírez'], [null, null]][i];
    productos[pid] = { tipo, marca, modelo, color, precioCent, fotoMini: null, activo: true, creadoPor: 'demo-admin', ...(duenaUid && { duenaUid, duenaNombre }) };
    // Códigos UPC de prueba (uno por producto y talla, como los de fábrica: 4000000{i}{talla}+dígito); el perfume queda con uno viejo AL-.
    const upc = talla => { const b = '4000000' + String(i).padStart(2, '0') + String(tallas.indexOf(talla)).padStart(2, '0');
      const s = [...b].reduce((a, d, k) => a + +d * (k % 2 ? 1 : 3), 0); return b + (10 - s % 10) % 10; };
    tallas.forEach((talla, j) => { piezas[`${pid}-${j}`] = { productoId: pid, codigo: i === 3 ? `AL-DEMO${i}${j}` : upc(talla), talla, color, costoCent: Math.round(precioCent * 0.45), estado: j === 3 ? 'apartada' : 'disponible', creadoPor: 'demo-admin' }; });
  });
  const clientes = {};
  [['Karla Méndez', '2481112233', 289000], ['Fernanda Ríos', '', 169000], ['Ana Lucía Pérez', '2489998877', -35000], ['Marisol Cruz', '', 0]].forEach(([nombre, tel, saldoCent], i) => {
    clientes['demoC' + i] = { nombre, tel, notas: '', inicialCent: Math.max(0, saldoCent), saldoCent, ultimoMov: null, movDia: null, activo: true, dia: '2026-12-01', creadoPor: 'demo-admin' };
  });
  return { miembros, solicitudes, ajustes: {}, productos, piezas, clientes };
}
