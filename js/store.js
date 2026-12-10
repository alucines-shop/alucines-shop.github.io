// Capa de datos de Alucines. Todo el negocio vive en Firestore bajo tiendas/alucines/{colección}/{id},
// así el dueño y la administradora ven lo mismo. Solo entran cuentas aprobadas (lo deciden las reglas: firestore.rules).
// En modo prueba (solo en la computadora, ?demo=1) usa datos de ejemplo en memoria.
// Copia local de Firebase dentro del repo (no se carga de internet; ver js/vendor/firebase-13.4.0/LEEME.md).
const FB = './vendor/firebase-13.4.0/';
const TIENDA = ['tiendas', 'alucines'];
// Colecciones que llevan firma (quién creó y quién cambió). miembros, solicitudes y ajustes tienen su propia forma.
// (bitacora sí lleva firma: las reglas piden creadoPor.)
const SIN_FIRMA = new Set(['miembros', 'solicitudes', 'ajustes']);

export async function createStore(config, { demo = false, como = 'admin' } = {}) {
  return demo ? demoStore(como) : firebaseStore(config);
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
    // Al salir se borra la copia de los datos que quedó en el celular.
    // Devuelve false si no se pudo borrar (por ejemplo, la app sigue abierta en otra pestaña).
    async salir() {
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
    listen(c, cb, onErr) {
      datos.push(F.onSnapshot(F.collection(db, ...TIENDA, c), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })), s.metadata.fromCache), onErr));
    },
    // ops: [{ t: 'set' | 'update' | 'del', c: colección, id, data }]. Se guardan juntas (todas o ninguna).
    async commit(ops) {
      const uid = quien().uid, ahora = F.serverTimestamp();
      for (let i = 0; i < ops.length; i += 400) {
        const b = F.writeBatch(db);
        for (const o of ops.slice(i, i + 400)) {
          const r = ref(o.c, o.id);
          const firma = !SIN_FIRMA.has(o.c);
          if (o.t === 'del') b.delete(r);
          else if (o.t === 'update') b.update(r, firma ? { ...o.data, actualizado: ahora, actualizadoPor: uid } : o.data);
          else b.set(r, firma ? { ...o.data, creado: ahora, creadoPor: uid, actualizado: ahora, actualizadoPor: uid } : o.data);
        }
        await b.commit();
      }
    },
    ahora: () => F.serverTimestamp(),
  };
}

// ===== Modo prueba: todo en memoria, nada sale de la computadora =====
function demoStore(como) {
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
    async salir() { for (const k in subs) delete subs[k]; usuario = null; miembroSubs.length = 0; cbAuth(null); return true; },
    cancelar() { for (const k in subs) delete subs[k]; },
    async borrarMiCuenta() { if (usuario) delete data.solicitudes[usuario.uid]; usuario = null; miembroSubs.length = 0; cbAuth(null); },
    escucharMiembro(uid, cb) { miembroSubs.push(cb); setTimeout(() => cb(data.miembros[uid] || null), 30); },
    async miSolicitud(uid) { return data.solicitudes[uid] || null; },
    async pedirAcceso(uid, nombre, correo) { data.solicitudes[uid] = { correo, nombre, creado: new Date() }; emit('solicitudes'); },
    newId: () => 'd' + Date.now().toString(36) + (n++),
    listen(c, cb) { (subs[c] = subs[c] || []).push(cb); setTimeout(() => cb(lista(c), false), 30); },
    async commit(ops) {
      const touched = new Set();
      for (const o of ops) {
        data[o.c] = data[o.c] || {};
        if (o.t === 'del') delete data[o.c][o.id];
        else if (o.t === 'update') data[o.c][o.id] = { ...(data[o.c][o.id] || {}), ...o.data };
        else data[o.c][o.id] = { ...o.data };
        touched.add(o.c);
      }
      touched.forEach(emit);
    },
    ahora: () => new Date(),
  };
}

// Datos de ejemplo (ropa importada) para probar sin tocar la información real.
function seed(como) {
  const hoy = new Date();
  const miembros = {
    'demo-admin': { correo: 'administradora@ejemplo.com', nombre: 'Administradora', rol: 'admin', activo: true, aprobadoPor: 'demo-admin', aprobadoEl: hoy },
  };
  if (como === 'rechazado') miembros['demo-nuevo'] = { correo: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', rol: 'vendedora', activo: false, aprobadoPor: 'demo-admin', aprobadoEl: hoy };
  const solicitudes = como === 'admin'
    ? { 'demo-dueno': { correo: 'dueno@ejemplo.com', nombre: 'Dueño de Alucines', creado: hoy } }
    : {};
  return { miembros, solicitudes, ajustes: {} };
}
