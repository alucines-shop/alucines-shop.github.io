// App de control de Alucines Shop. Esqueleto: arranque, entrar, crear cuenta, esperar aprobación,
// barra de abajo y Ajustes → Cuentas. Los módulos (inventario, ventas…) se agregan paso a paso.
// Regla de la agencia: los datos que escribe una persona se muestran SIEMPRE con textContent (función h), nunca con innerHTML.
import { firebaseConfig } from './config.js';
import { createStore } from './store.js';

// Si otra página mete la app dentro de un marco (para engañar con clics), no se muestra nada.
if (window.top !== window.self) { document.body.hidden = true; throw new Error('La app no se abre dentro de otra página.'); }

// Modo prueba solo en la computadora de pruebas: en el sitio publicado ?demo=1 no hace nada.
const ES_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const QS = new URLSearchParams(location.search);
const DEMO = ES_LOCAL && QS.has('demo');

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// Crea elementos sin interpretar HTML: h('div', { class: 'x', onclick: fn }, 'texto', otroElemento)
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const dinero = n => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
function avisar(txt) {
  const a = $('#aviso'); a.textContent = txt; a.classList.add('ver');
  clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove('ver'), 2600);
}
function mensaje(sel, txt, tipo = 'mal') { const m = $(sel); m.className = 'msg ' + tipo; m.textContent = txt; }
const errorFirebase = e => ({
  'auth/invalid-credential': 'El correo o la contraseña no coinciden.',
  'auth/invalid-email': 'Revisa que el correo esté bien escrito.',
  'auth/missing-password': 'Escribe tu contraseña.',
  'auth/email-already-in-use': 'No se pudo crear la cuenta con ese correo. Si ya tienes una, toca “Ya tengo cuenta”.',
  'auth/weak-password': 'La contraseña es muy corta. Usa 10 letras o números como mínimo.',
  'auth/password-does-not-meet-requirements': 'La contraseña debe tener 10 letras o números como mínimo.',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos y vuelve a intentar.',
  'auth/network-request-failed': 'No hay internet. Revisa tu conexión.',
}[e && e.code] || 'Algo salió mal. Intenta otra vez.');

// ===== Estado =====
let store, yo = null, miembro = null;
const S = { solicitudes: [], miembros: [] };
let pestana = 'inicio', subvista = null, escuchando = false;

// ===== Arranque =====
const splashDesde = Date.now();
function quitarSplash() {
  const falta = Math.max(0, 1700 - (Date.now() - splashDesde));
  setTimeout(() => {
    $('#splash').classList.add('fuera'); document.body.classList.remove('arrancando');
    setTimeout(() => $('#splash').hidden = true, 600);
  }, falta);
}

async function iniciar() {
  if (DEMO) $('#demo-tag').hidden = false;
  store = await createStore(firebaseConfig, { demo: DEMO, como: QS.get('como') || 'admin' });
  store.onAuth(alCambiarCuenta);
  if ('serviceWorker' in navigator && !ES_LOCAL) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
}

function mostrarAcceso(id) {
  document.body.classList.add('cielo');
  $('#app').hidden = true; $('#acceso').hidden = false;
  for (const p of ['f-entrar', 'f-crear', 'p-verificar', 'p-espera']) $('#' + p).hidden = p !== id;
  quitarSplash();
}

function alCambiarCuenta(u) {
  yo = u; miembro = null; escuchando = false;
  if (!u) return mostrarAcceso('f-entrar');
  if (!u.verificado) { $('#v-correo').textContent = u.email; return mostrarAcceso('p-verificar'); }
  store.escucharMiembro(u.uid, async m => {
    const antes = miembro && miembro.activo;
    miembro = m;
    if (m && m.activo) { if (!antes) entrarApp(); return; }
    if (antes) {
      // Le quitaron el acceso: se deja de escuchar todo y se limpia la pantalla.
      store.cancelar(); escuchando = false; S.solicitudes = []; S.miembros = [];
      $('#vista').replaceChildren(); avisar('Tu acceso fue retirado.');
    }
    $('#app').hidden = true;
    await esperarAprobacion(m);
  }, e => { console.warn('No se pudo leer el registro de miembro', e); esperarAprobacion(null, e); });
}

// m = su registro de miembro: null si nunca lo han aprobado; con activo: false si lo rechazaron o le quitaron el acceso.
async function esperarAprobacion(m, err) {
  $('#w-nombre').textContent = yo.nombre || yo.email;
  $('#w-uid').textContent = yo.uid;
  $('#w-titulo').textContent = m ? 'Tu cuenta no tiene acceso' : 'Tu cuenta espera aprobación';
  $('#w-texto-espera').hidden = !!m; $('#w-texto-sin').hidden = !m;
  // Diagnóstico para la administradora (sin datos de nadie más): qué contestó Firebase al buscar el registro.
  $('#w-estado').textContent = err ? `Error al revisar el acceso: ${err.code || err.message || 'desconocido'}`
    : m ? 'Registro encontrado, sin acceso activo.' : 'Firebase no encuentra un registro de miembro con este código.';
  mostrarAcceso('p-espera');
  if (m || err) return;   // rechazada o sin acceso: no vuelve a pedir sola
  try {
    if (!(await store.miSolicitud(yo.uid))) await store.pedirAcceso(yo.uid, yo.nombre || yo.email.split('@')[0], yo.email);
  } catch (e) { console.warn(e); }
}

// ===== Formularios de acceso =====
$$('[data-ir]').forEach(b => b.addEventListener('click', () => mostrarAcceso(b.dataset.ir)));
$$('[data-salir]').forEach(b => b.addEventListener('click', salir));

$('#f-entrar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const btn = ev.submitter; btn.disabled = true; mensaje('#e-msg', '');
  try { await store.entrar($('#e-correo').value.trim(), $('#e-pass').value); }
  catch (e) { mensaje('#e-msg', errorFirebase(e)); }
  finally { btn.disabled = false; $('#e-pass').value = ''; }
});
$('#e-olvide').addEventListener('click', async () => {
  const correo = $('#e-correo').value.trim();
  if (!correo) return mensaje('#e-msg', 'Escribe tu correo arriba y vuelve a tocar “Olvidé mi contraseña”.');
  try { await store.olvide(correo); } catch (e) { console.warn(e); }
  mensaje('#e-msg', 'Si ese correo tiene cuenta, te llegará un enlace para crear una contraseña nueva. Revisa también “Spam”.', 'ok');
});
$('#f-crear').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nombre = $('#c-nombre').value.trim(), correo = $('#c-correo').value.trim(), pass = $('#c-pass').value;
  if (!nombre) return mensaje('#c-msg', 'Escribe tu nombre.');
  if (pass.length < 10) return mensaje('#c-msg', 'La contraseña debe tener 10 letras o números como mínimo.');
  const btn = ev.submitter; btn.disabled = true; mensaje('#c-msg', '');
  try { await store.crearCuenta(nombre, correo, pass); }
  catch (e) { mensaje('#c-msg', errorFirebase(e)); }
  finally { btn.disabled = false; $('#c-pass').value = ''; }
});
$('#v-listo').addEventListener('click', async () => {
  const u = await store.refrescar().catch(() => null);
  if (u && u.verificado) alCambiarCuenta(u);
  else mensaje('#v-msg', 'Todavía no aparece confirmado. Abre el enlace del correo y vuelve a tocar el botón.');
});
$('#v-reenviar').addEventListener('click', async () => {
  try { await store.reenviarCorreo(); mensaje('#v-msg', 'Listo, te lo mandamos otra vez.', 'ok'); }
  catch (e) { mensaje('#v-msg', errorFirebase(e)); }
});
$('#w-borrar').addEventListener('click', async () => {
  if (!confirm('¿Borrar tu cuenta? Se borran tu nombre y tu correo de la app. Esto no se puede deshacer.')) return;
  try { await store.borrarMiCuenta(); if (!DEMO) location.reload(); }
  catch (e) {
    if (e && e.code === 'auth/requires-recent-login') mensaje('#w-msg', 'Por seguridad, sal, vuelve a entrar y toca “Borrar mi cuenta” otra vez.');
    else mensaje('#w-msg', 'No se pudo borrar. Intenta otra vez.');
  }
});
$('#w-copiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(yo.uid); mensaje('#w-msg', 'Código copiado.', 'ok'); }
  catch { mensaje('#w-msg', 'No se pudo copiar; selecciónalo y cópialo a mano.'); }
});

async function salir() {
  const limpio = await store.salir();
  if (!limpio) alert('Saliste, pero la app sigue abierta en otra pestaña o ventana. Ciérrala para que no quede ninguna copia de los datos en este aparato.');
  if (!DEMO) location.reload();
}

// ===== La app =====
const esAdmin = () => miembro && miembro.activo && miembro.rol === 'admin';

function entrarApp() {
  $('#acceso').hidden = true; $('#app').hidden = false;
  $('#top-quien').textContent = (miembro.nombre || yo.nombre || yo.email) + (esAdmin() ? ' · administrador' : '');
  quitarSplash();
  if (!escuchando) {
    escuchando = true;
    if (esAdmin()) {   // solo un administrador ve quién pide entrar y la lista de cuentas
      store.listen('solicitudes', l => { S.solicitudes = l; pintar(); }, e => console.warn(e));
      store.listen('miembros', l => { S.miembros = l; pintar(); }, e => console.warn(e));
    }
  }
  ir(pestana);
}

$$('#barra button').forEach(b => b.addEventListener('click', () => { subvista = null; ir(b.dataset.t); }));

function ir(t) {
  pestana = t;
  $$('#barra button').forEach(b => b.classList.toggle('activo', b.dataset.t === t));
  pintar();
  window.scrollTo(0, 0);
}

const TITULOS = { inicio: 'Inicio', inventario: 'Inventario', vender: 'Vender', clientas: 'Clientas', mas: 'Más', cuentas: 'Cuentas' };

function pintar() {
  if ($('#app').hidden) return;
  const v = subvista || pestana;
  document.body.classList.toggle('cielo', v === 'inicio');
  $('#top-titulo').textContent = TITULOS[v] || 'Alucines';
  const vista = $('#vista');
  vista.replaceChildren(...(VISTAS[v] || VISTAS.pronto)(v));
}

function mosaico({ ico, tit, dato, sub, color = '', onclick }) {
  return h('button', { type: 'button', class: 'mosaico ' + color, onclick },
    h('span', { class: 'm-ico' }, ico), h('span', { class: 'm-tit' }, tit),
    dato != null && h('span', { class: 'm-dato' }, dato), sub && h('span', { class: 'm-sub' }, sub));
}
function pronto(ico, txt) {
  return [h('div', { class: 'pronto' }, h('span', { class: 'p-ico' }, ico), h('b', null, 'Muy pronto'), h('p', null, txt))];
}
const abrir = sv => { subvista = sv; pintar(); window.scrollTo(0, 0); };

const VISTAS = {
  inicio() {
    const nombre = (miembro.nombre || yo.nombre || '').split(' ')[0];
    const fecha = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    const avisos = [];
    if (esAdmin() && S.solicitudes.length) avisos.push(mosaico({
      ico: '🔔', tit: 'Cuentas por aprobar', dato: S.solicitudes.length, color: 'rojo',
      sub: S.solicitudes.length === 1 ? 'Alguien pide entrar' : 'Personas piden entrar', onclick: () => abrir('cuentas'),
    }));
    return [
      h('p', { class: 'saludo' }, `Hola${nombre ? ', ' + nombre : ''} 🦩`),
      h('p', { class: 'fecha' }, fecha),
      avisos.length && h('div', { class: 'mosaicos separa' }, avisos),
      h('div', { class: 'mosaicos' },
        mosaico({ ico: '🛍️', tit: 'Vendido hoy', dato: dinero(0), sub: '0 piezas', color: 'rosa', onclick: () => ir('vender') }),
        mosaico({ ico: '💚', tit: 'Ganancia real', dato: dinero(0), sub: 'Este mes', color: 'verde' }),
        mosaico({ ico: '⏳', tit: 'Te deben', dato: dinero(0), sub: '0 clientas', color: 'rojo', onclick: () => ir('clientas') }),
        mosaico({ ico: '🎀', tit: 'Apartados', dato: '0', sub: 'Abiertos', color: 'amarillo', onclick: () => ir('clientas') }),
        mosaico({ ico: '📦', tit: 'Por liberar ML / Amazon', dato: dinero(0), color: 'azul' }),
        mosaico({ ico: '👟', tit: 'Piezas disponibles', dato: '0', sub: 'En tienda', color: 'verde', onclick: () => ir('inventario') }),
      ),
      h('p', { class: 'vacio' }, 'Los números se llenan solos cuando empieces a registrar compras y ventas.'),
    ];
  },
  inventario: () => pronto('👟', 'Aquí verás cada pieza en mosaicos con sus tallas: verde disponible, rojo vendida, amarillo apartada y azul en Mercado Libre o Amazon.'),
  vender: () => pronto('🛍️', 'Aquí vas a cobrar: buscas la pieza, eliges la talla, aplicas el descuento y registras el pago o el abono.'),
  clientas: () => pronto('👩', 'Aquí verás a tus clientas: a la izquierda las que te deben y a la derecha las que están al corriente.'),
  mas() {
    const m = (ico, tit, sub, sv) => mosaico({ ico, tit, sub, onclick: () => sv ? abrir(sv) : avisar('Este apartado viene muy pronto.') });
    return [
      h('div', { class: 'mosaicos' },
        m('🇺🇸', 'Compras EE. UU.', 'Costo real por pieza'),
        m('📦', 'Envíos', 'Por empacar y enviados'),
        m('💸', 'Gastos', 'Renta, empaque, publicidad'),
        m('🟡', 'Mercado Libre', 'Publicaciones y ventas'),
        m('🟠', 'Amazon', 'Publicaciones y depósitos'),
        m('🧾', 'Ventas', 'Todas las ventas'),
        m('🔁', 'Cambios y devoluciones', 'Tallas y defectos'),
        m('🏷️', 'Promociones', 'Descuentos con fecha'),
        m('📊', 'Resumen y ganancias', 'Día, semana y mes'),
        m('💾', 'Respaldo', 'Descargar en Excel'),
        esAdmin() && mosaico({ ico: '🔐', tit: 'Cuentas', sub: S.solicitudes.length ? `${S.solicitudes.length} por aprobar` : 'Quién puede entrar',
          color: S.solicitudes.length ? 'rojo' : '', onclick: () => abrir('cuentas') }),
      ),
      h('div', { class: 'centro' }, h('button', { type: 'button', class: 'btn mal', onclick: salir }, 'Salir')),
    ];
  },
  cuentas() {
    if (!esAdmin()) return pronto('🔐', 'Solo un administrador puede ver las cuentas.');
    const fila = (ico, titulo, detalle, ...btns) => h('div', { class: 'fila' }, h('span', { class: 'f-ico' }, ico),
      h('div', { class: 'f-txt' }, h('b', null, titulo), h('span', null, detalle)), h('div', { class: 'f-btns' }, btns));
    const pend = S.solicitudes.map(s => {
      const rol = h('select', { 'aria-label': 'Qué puede hacer', class: 'rol' },
        h('option', { value: 'vendedora', selected: true }, 'Vendedora (vende y aparta)'),
        h('option', { value: 'admin' }, 'Administrador (puede todo)'));
      return fila('🙋', s.nombre || 'Sin nombre', s.correo || '', rol,
        h('button', { type: 'button', class: 'btn sm ok', onclick: () => aprobar(s, rol.value) }, 'Aprobar'),
        h('button', { type: 'button', class: 'btn sm mal', onclick: () => rechazar(s) }, 'Rechazar'));
    });
    const ord = [...S.miembros].sort((a, b) => (b.activo - a.activo) || String(a.nombre).localeCompare(String(b.nombre)));
    const bien = ord.map(m => fila(m.activo ? '✅' : '⛔', m.nombre || m.correo,
      `${m.correo || ''} · ${m.rol === 'admin' ? 'Administrador' : 'Vendedora'}${m.activo ? '' : ' · sin acceso'}`,
      m.id === yo.uid ? h('span', { class: 'm-sub' }, 'Eres tú')
        : m.activo && m.rol === 'admin' ? h('span', { class: 'm-sub' }, 'Administrador: solo se quita en la consola de Firebase')
        : m.activo ? h('button', { type: 'button', class: 'btn sm mal', onclick: () => cambiarAcceso(m, false) }, 'Quitar acceso')
          : h('button', { type: 'button', class: 'btn sm', onclick: () => cambiarAcceso(m, true) }, 'Devolver acceso')));
    return [
      h('button', { type: 'button', class: 'linkbtn', onclick: () => { subvista = null; pintar(); } }, '← Volver a Más'),
      h('div', { class: 'dos-lados' },
        h('section', { class: 'lado pend' }, h('h3', null, 'Esperan aprobación'), pend.length ? pend : h('p', { class: 'vacio' }, 'Nadie está esperando.')),
        h('section', { class: 'lado bien' }, h('h3', null, 'Cuentas registradas'), bien.length ? bien : h('p', { class: 'vacio' }, 'Sin cuentas todavía.'))),
      h('p', { class: 'nota arriba' }, 'Aprueba solo a personas que conoces. “Vendedora” puede vender y apartar; “Administrador” además aprueba cuentas y cambia ajustes.'),
    ];
  },
  pronto: () => pronto('✨', 'Este apartado viene muy pronto.'),
};

async function aprobar(s, rol) {
  rol = rol === 'admin' ? 'admin' : 'vendedora';
  const que = rol === 'admin' ? 'como ADMINISTRADOR (podrá hacer todo, también aprobar cuentas)' : 'como vendedora';
  if (!confirm(`¿Dar acceso a ${s.nombre} (${s.correo}) ${que}?`)) return;
  try {
    await store.commit([
      { t: 'set', c: 'miembros', id: s.id, data: { correo: s.correo, nombre: s.nombre, rol, activo: true, aprobadoPor: yo.uid, aprobadoEl: store.ahora() } },
      { t: 'del', c: 'solicitudes', id: s.id },
    ]);
    avisar(`${s.nombre} ya tiene acceso ✅`);
  } catch (e) { console.warn(e); avisar('No se pudo aprobar. Intenta otra vez.'); }
}
async function rechazar(s) {
  if (!confirm(`¿Rechazar la solicitud de ${s.nombre}? Ya no podrá volver a pedir acceso (puedes dárselo después desde “Cuentas registradas”).`)) return;
  try {
    // Se guarda como cuenta "sin acceso" para que no vuelva a pedir sola (las reglas lo impiden).
    await store.commit([
      { t: 'set', c: 'miembros', id: s.id, data: { correo: s.correo, nombre: s.nombre, rol: 'vendedora', activo: false, aprobadoPor: yo.uid, aprobadoEl: store.ahora() } },
      { t: 'del', c: 'solicitudes', id: s.id },
    ]);
    avisar('Solicitud rechazada.');
  }
  catch (e) { console.warn(e); avisar('No se pudo rechazar. Intenta otra vez.'); }
}
async function cambiarAcceso(m, activo) {
  if (!activo && !confirm(`¿Quitarle el acceso a ${m.nombre}? Ya no podrá entrar.`)) return;
  try {
    await store.commit([{ t: 'update', c: 'miembros', id: m.id, data: { activo, aprobadoPor: yo.uid, aprobadoEl: store.ahora() } }]);
    avisar(activo ? 'Acceso devuelto.' : 'Acceso retirado.');
  } catch (e) { console.warn(e); avisar('No se pudo cambiar. Intenta otra vez.'); }
}

iniciar().catch(e => { console.error(e); mostrarAcceso('f-entrar'); mensaje('#e-msg', 'No se pudo cargar. Revisa tu internet y vuelve a abrir.'); });
