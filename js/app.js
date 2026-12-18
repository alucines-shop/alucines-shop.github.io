// App de control de Alucines Shop. Esqueleto: arranque, entrar, crear cuenta, esperar aprobación,
// barra de abajo y Ajustes → Cuentas. Los módulos (inventario, ventas…) se agregan paso a paso.
// Regla de la agencia: los datos que escribe una persona se muestran SIEMPRE con textContent (función h), nunca con innerHTML.
import { firebaseConfig } from './config.js';
import { createStore } from './store.js';
import { icono, iniciales } from './iconos.js';
import { pesos } from './dinero.js';
import { VERSION } from './version.js';
import { diaDe } from './fechas.js';
import * as P from './pendientes.js';
import { vigilarErrores, reportar } from './errores.js';
import { $, $$, h, avisar, revisarCampos, hoja } from './ui.js';
import * as Inv from './inventario.js';
import * as Caja from './caja.js';
import * as Ventas from './ventas.js';
import * as Clientas from './clientas.js';
import * as Conteo from './conteo.js';

// Si otra página mete la app dentro de un marco (para engañar con clics), no se muestra nada.
if (window.top !== window.self) { document.body.hidden = true; throw new Error('La app no se abre dentro de otra página.'); }

// Modo prueba solo en la computadora de pruebas: en el sitio publicado ?demo=1 no hace nada.
const ES_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const QS = new URLSearchParams(location.search);
const DEMO = ES_LOCAL && QS.has('demo');

function mensaje(sel, txt, tipo = 'mal') { const m = $(sel); m.className = 'msg ' + tipo; m.textContent = txt; }
const errCorreo = i => !i.value.trim() ? 'Escribe tu correo.' : !i.checkValidity() ? 'Revisa que el correo esté bien escrito.' : '';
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
    $('#arranque').classList.add('fuera'); document.body.classList.remove('arrancando');
    setTimeout(() => $('#arranque').hidden = true, 600);
  }, falta);
}

$('#version-acceso').textContent = 'Versión ' + VERSION;

async function iniciar() {
  if (DEMO) $('#demo-tag').hidden = false;
  store = await createStore(firebaseConfig, { demo: DEMO, como: QS.get('como') || 'admin', simular: QS.get('simular') || '' });
  // Errores al registro (solo con una cuenta con acceso: las reglas lo piden). No se espera: sin internet sube después.
  vigilarErrores(doc => miembro?.activo && store.commit([{ t: 'set', c: 'errores', id: null,
    data: { ...doc, pantalla: String(subvista || pestana).slice(0, 40), dia: diaDe(), fecha: store.ahora(), uid: yo.uid } }]));
  store.onAuth(alCambiarCuenta);
  if (DEMO) window.alucinesPrueba = { store, P };   // solo modo prueba en la computadora: para probar pendientes desde la consola
  if ('serviceWorker' in navigator && !ES_LOCAL) navigator.serviceWorker.register('sw.js?v=' + VERSION, { scope: './' }).catch(() => {});
}

function mostrarAcceso(id) {
  document.body.classList.add('con-cielo');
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
      store.cancelar(); hoja.cerrar(); escuchando = false; S.solicitudes = []; S.miembros = [];
      $('#vista').replaceChildren(); avisar('Tu acceso fue retirado.', true);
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
  // Lo que dejó sin subir antes de perder el acceso: ya no se puede subir con esta cuenta. Se muestra para que lo avise.
  const pend = P.lista();
  $('#w-pendientes').hidden = !pend.length;
  $('#w-pendientes').replaceChildren(icono('triangle-alert'), h('div', null,
    h('b', null, pend.length === 1 ? 'Quedó 1 movimiento sin subir en este celular' : `Quedaron ${pend.length} movimientos sin subir en este celular`),
    h('p', null, 'Con esta cuenta ya no se pueden subir. Avísale a la administradora antes de salir:'),
    h('ul', { class: 'lista-simple' }, pend.slice(0, 10).map(p => h('li', null, p.texto || p.tipo)))));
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
  mensaje('#e-msg', '');
  if (!revisarCampos(ev.target, [[$('#e-correo'), errCorreo($('#e-correo'))], [$('#e-pass'), $('#e-pass').value ? '' : 'Escribe tu contraseña.']])) return;
  const btn = ev.submitter; btn.disabled = true;
  try { await store.entrar($('#e-correo').value.trim(), $('#e-pass').value); }
  catch (e) { mensaje('#e-msg', errorFirebase(e)); }
  finally { btn.disabled = false; $('#e-pass').value = ''; }
});
$('#e-olvide').addEventListener('click', async () => {
  const correo = $('#e-correo').value.trim();
  mensaje('#e-msg', '');
  if (!revisarCampos($('#f-entrar'), [[$('#e-correo'), errCorreo($('#e-correo'))]])) return;
  try { await store.olvide(correo); } catch (e) { console.warn(e); }
  mensaje('#e-msg', 'Si ese correo tiene cuenta, te llegará un enlace para crear una contraseña nueva. Revisa también “Spam”.', 'ok');
});
$('#f-crear').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nombre = $('#c-nombre').value.trim(), correo = $('#c-correo').value.trim(), pass = $('#c-pass').value;
  mensaje('#c-msg', '');
  if (!revisarCampos(ev.target, [[$('#c-nombre'), nombre ? '' : 'Escribe tu nombre.'], [$('#c-correo'), errCorreo($('#c-correo'))],
    [$('#c-pass'), pass.length >= 10 ? '' : 'Te faltan letras o números.']])) return;
  const btn = ev.submitter; btn.disabled = true;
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
  let limpio = await store.salir();
  if (limpio === 'pendientes') {
    const n = P.lista().length, que = n === 1 ? '1 movimiento sin subir' : `${n} movimientos sin subir`;
    // Con acceso y sin ser admin: hay que esperar a tener internet. Sin acceso ya no se pueden subir: puede salir avisando.
    if (miembro?.activo && !esAdmin()) return avisar(`Tienes ${que}. Conéctate a internet antes de salir.`, true);
    const cuales = P.lista().slice(0, 10).map(p => '• ' + (p.texto || p.tipo)).join('\n');
    if (!confirm(`Tienes ${que} a internet. Si sales ahora ${n === 1 ? 'SE PIERDE' : `SE PIERDEN estos ${n}`}:\n${cuales}\n\n¿Salir de todos modos?`)) return;
    limpio = await store.salir(true);
  }
  if (!limpio) alert('Saliste, pero la app sigue abierta en otra pestaña o ventana. Ciérrala para que no quede ninguna copia de los datos en este aparato.');
  Conteo.borrar();
  if (!DEMO) location.reload();
}

// ===== La app =====
const esAdmin = () => miembro && miembro.activo && miembro.rol === 'admin';
// Socia: entra con su cuenta y ve su mercancía y sus ganancias (más las cuentas generales de la tienda).
const esSocia = () => !!miembro && miembro.rol === 'socia';
const quienSoy = () => ({ uid: yo.uid, nombre: miembro.nombre || yo.nombre || yo.email || '' });
const socias = () => S.miembros.filter(m => m.activo);

function entrarApp() {
  $('#acceso').hidden = true; $('#app').hidden = false;
  $('#top-quien').textContent = (miembro.nombre || yo.nombre || yo.email) + (esAdmin() ? ' · administrador' : esSocia() ? ' · socia' : '');
  quitarSplash();
  if (!escuchando) {
    escuchando = true;
    if (esAdmin()) {   // solo un administrador ve quién pide entrar y la lista de cuentas
      store.listen('solicitudes', null, l => { S.solicitudes = l; pintar(); }, e => console.warn(e));
      store.listen('miembros', null, l => { S.miembros = l; pintar(); }, e => console.warn(e));
    }
    Inv.escuchar({ store, esAdmin, esSocia, yo: quienSoy, socias, pintar, necesitaRed });
    Clientas.escuchar({ store, esAdmin, pintar, necesitaRed, verVenta: Ventas.detalle });
    Conteo.escuchar({ pintar });
    Caja.escuchar({ store, esAdmin, pintar, necesitaRed });
    Ventas.escuchar({ store, esAdmin, esSocia, yo: quienSoy, pintar, necesitaRed, abrir, ir: t => { subvista = null; ir(t); } });
    if (navigator.onLine) P.revisarAlAbrir(store).catch(e => console.warn(e));
  }
  ir(pestana);
}

$$('#barra button').forEach(b => b.addEventListener('click', () => { subvista = null; ir(b.dataset.t); }));

function ir(t) {
  pestana = t;
  $$('#barra button').forEach(b => b.dataset.t === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  pintar();
  window.scrollTo(0, 0);
}

const TITULOS = { inicio: 'Inicio', ganancias: 'Resumen y ganancias', inventario: 'Inventario', vender: 'Vender', clientas: 'Clientas', mas: 'Más', cuentas: 'Cuentas', pendientes: 'Sin subir', papelera: 'Papelera', caja: 'Caja', ventas: 'Ventas', conteo: 'Contar inventario' };

// ===== Sin internet: aviso arriba ("Sin conexión · N pendientes" / "Conflicto") =====
// navigator.onLine es solo una pista (puede decir "sí" sin señal real); lo que manda es la lista de pendientes.
function pintarRed() {
  const l = P.lista(), conf = l.filter(p => p.estado === 'conflicto').length, pend = l.length - conf, sinRed = !navigator.onLine;
  const b = $('#red');
  b.hidden = !conf && !pend && !sinRed;
  b.className = 'chip ' + (conf ? 'chip--error' : 'chip--aviso');
  const nPend = pend === 1 ? '1 pendiente' : `${pend} pendientes`;
  // En pantallas chicas "Sin conexión · " se esconde si hay pendientes (el icono ya lo dice); el lector de pantalla oye todo.
  const txt = conf ? [`Conflicto: revisa ${conf}`] : sinRed && pend ? [h('span', { class: 'solo-ancho' }, 'Sin conexión · '), nPend]
    : [sinRed ? 'Sin conexión' : nPend];
  b.setAttribute('aria-label', conf ? `Conflicto: revisa ${conf}` : [sinRed && 'Sin conexión', pend && nPend].filter(Boolean).join(', '));
  b.replaceChildren(icono(conf ? 'triangle-alert' : sinRed ? 'wifi-off' : 'cloud-sync', { tam: 16 }), ...txt);
  if (subvista === 'pendientes') pintar();
}
$('#red').addEventListener('click', () => abrir('pendientes'));
addEventListener('online', () => { pintarRed(); if (miembro?.activo) P.revisarAlAbrir(store).catch(e => console.warn(e)); });
addEventListener('offline', pintarRed);
P.alCambiar(pintarRed);
P.siHayConflicto(p => { avisar('Algo no se pudo subir. Toca el aviso rojo de arriba.', true); reportar(`conflicto: ${p.tipo} ${p.clave}`, 'pendientes', true); });
P.siFallaLaMemoria(() => avisar('No se pudo anotar en el celular lo que falta por subir. No salgas de la app y revisa el aviso de arriba.', true));
// Lo que necesita internet (aprobar cuentas, cancelar, ajustar…) avisa en vez de quedarse esperando.
const necesitaRed = () => !navigator.onLine && (avisar('Esto necesita internet. Conéctate y vuelve a intentar.', true), true);

function pintar() {
  if ($('#app').hidden) return;
  const v = subvista || pestana;
  document.body.classList.toggle('con-cielo', v === 'inicio');
  $('#top-titulo').textContent = TITULOS[v] || 'Alucines';
  const vista = $('#vista');
  vista.replaceChildren(...(VISTAS[v] || VISTAS.pronto)(v).filter(x => x != null && x !== false && x !== 0 && x !== ''));
}

// Mosaico de menú (Más): icono de línea en rosa, nombre y un dato.
function menu(ico, tit, sub, onclick, alerta = false) {
  return h('button', { type: 'button', class: 'mosaico mosaico--menu', onclick },
    icono(ico, { clase: alerta ? 'texto-error' : '' }), h('b', null, tit), sub && h('span', { class: 'tenue' + (alerta ? ' texto-error' : '') }, sub));
}
// KPI de Inicio. tipo: '' | 'destacado' | 'ok' | 'error' | 'aviso' | 'info'
function kpi({ ico, tit, valor, pie, tipo = '', onclick }) {
  return h(onclick ? 'button' : 'div', { type: onclick ? 'button' : null, class: 'kpi' + tipo.split(' ').filter(Boolean).map(t => ' kpi--' + t).join(''), onclick },
    h('span', { class: 'kpi-titulo' }, icono(ico, { tam: 16 }), tit),
    h('span', { class: 'kpi-valor ' + (typeof valor === 'string' && valor.startsWith('$') ? 'dinero' : 'num') }, valor),
    pie && h('span', { class: 'kpi-pie' }, pie));
}
function pronto(ico, txt) {
  return [h('div', { class: 'vacio' },
    h('div', { class: 'vacio-ilustracion' }, icono(ico)), h('h3', null, 'Muy pronto'), h('p', null, txt))];
}
const abrirVentas = () => { abrir('ventas'); Ventas.cargarMes(); };
const abrirGanancias = () => { abrir('ganancias'); Ventas.cargarMes(); };
const volver = () => h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => { subvista = null; pintar(); } }, icono('arrow-left'), 'Volver');
const abrir = sv => { subvista = sv; pintar(); window.scrollTo(0, 0); };

const VISTAS = {
  inicio() {
    const nombre = (miembro.nombre || yo.nombre || '').split(' ')[0];
    const fecha = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    const n = S.solicitudes.length, v = Ventas.resumen(), deben = Clientas.deudores();
    return [
      h('div', { class: 'encabezado' }, h('div', null,
        h('h1', { class: 'saludo' }, `Hola${nombre ? ', ' + nombre : ''}`),
        h('p', { class: 'fecha' }, fecha))),
      esAdmin() && n > 0 && h('div', { class: 'lista-avisos' },
        h('button', { type: 'button', class: 'aviso aviso--error tocable', onclick: () => abrir('cuentas') },
          icono('user-plus'),
          h('span', null, h('b', null, n === 1 ? '1 cuenta por aprobar' : `${n} cuentas por aprobar`),
            h('p', null, n === 1 ? 'Alguien pide entrar a la app' : 'Personas piden entrar a la app')),
          icono('chevron-right', { clase: 'ico-fin' }))),
      h('div', { class: 'kpis' },
        kpi({ ico: 'receipt-text', tit: 'Vendido hoy', valor: pesos(v.hoyCent), pie: Ventas.piezasTxt(v.hoyPiezas), tipo: 'destacado', onclick: () => abrirVentas() }),
        esAdmin() && kpi({ ico: 'trending-up', tit: 'Ganancia de la tienda', valor: v.mes === 'listo' ? pesos(v.gananciaCent) : v.mes ? 'Cargando…' : 'Ver',
          pie: v.mes === 'listo' && v.sinCosto ? `Este mes · falta el costo de ${v.sinCosto}` : 'Este mes', tipo: 'ok', onclick: abrirGanancias }),
        kpi({ ico: 'wallet', tit: 'Mis ganancias', valor: v.mes === 'listo' ? pesos(v.mia.gananciaCent) : v.mes ? 'Cargando…' : 'Ver',
          pie: `Este mes · hoy ${pesos(v.mia.hoyCent)} de tus prendas`, tipo: 'ok', onclick: abrirGanancias }),
        kpi({ ico: 'hand-coins', tit: 'Te deben', valor: pesos(deben.cent), pie: deben.n === 1 ? '1 clienta' : `${deben.n} clientas`, tipo: 'error', onclick: () => ir('clientas') }),
        kpi({ ico: 'calendar-clock', tit: 'Apartados', valor: '0', pie: 'Abiertos', tipo: 'aviso', onclick: () => ir('clientas') }),
        kpi({ ico: 'package-check', tit: 'Existencias', valor: String(Inv.existencias()), pie: 'Piezas en tienda', onclick: () => ir('inventario') }),
        kpi({ ico: 'hourglass', tit: 'Por liberar ML / Amazon', valor: pesos(0), pie: 'Esperan depósito', tipo: 'info ancho' }),
      ),
      h('p', { class: 'tenue nota-pie' }, 'Los números se llenan solos cuando empieces a registrar compras y ventas.'),
    ];
  },
  inventario: Inv.vista,
  papelera() {
    if (!esAdmin()) return pronto('lock', 'Solo un administrador puede ver la papelera.');
    return [h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => { subvista = null; pintar(); } }, icono('arrow-left'), 'Volver a Más'), ...Inv.papelera()];
  },
  caja: () => [h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => { subvista = null; pintar(); } }, icono('arrow-left'), 'Volver a Más'), ...Caja.vista()],
  vender: Ventas.vista,
  ventas: () => [h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => { subvista = null; pintar(); } }, icono('arrow-left'), 'Volver'), ...Ventas.lista()],
  clientas: Clientas.vista,
  conteo: () => [volver(), ...Conteo.vista()],
  ganancias: () => [volver(), ...Ventas.ganancias()],
  mas() {
    const m = (ico, tit, sub) => menu(ico, tit, sub, () => avisar('Este apartado viene muy pronto.'));
    const n = S.solicitudes.length;
    return [
      h('div', { class: 'mosaicos' },
        menu('calculator', 'Caja', Caja.resumenMenu(), () => abrir('caja')),
        menu('list-checks', 'Contar inventario', 'Con el lector o la cámara', () => abrir('conteo')),
        m('plane-landing', 'Compras EE. UU.', 'Costo real por pieza'),
        m('truck', 'Envíos', 'Por empacar y enviados'),
        m('wallet', 'Gastos', 'Renta, empaque, publicidad'),
        m('store', 'Mercado Libre', 'Publicaciones y ventas'),
        m('warehouse', 'Amazon', 'Publicaciones y depósitos'),
        menu('receipt-text', 'Ventas', 'Las de este mes', () => abrirVentas()),
        m('arrow-left-right', 'Cambios y devoluciones', 'Tallas y defectos'),
        m('badge-percent', 'Promociones', 'Descuentos con fecha'),
        menu('chart-column', 'Resumen y ganancias', esSocia() ? 'Mis ganancias del mes' : 'Del mes, por persona', abrirGanancias),
        m('database-backup', 'Respaldo', 'Descargar en Excel'),
        esAdmin() && menu('trash-2', 'Papelera', 'Recuperar lo borrado', () => abrir('papelera')),
        esAdmin() && menu('user-cog', 'Cuentas', n ? `${n} por aprobar` : 'Quién puede entrar', () => abrir('cuentas'), n > 0),
      ),
      h('div', { class: 'salir' }, h('button', { type: 'button', class: 'btn btn--peligro', onclick: salir }, icono('log-out'), 'Salir')),
      h('p', { class: 'nota nota-pie' }, 'Versión ' + VERSION),
    ];
  },
  cuentas() {
    if (!esAdmin()) return pronto('lock', 'Solo un administrador puede ver las cuentas.');
    const fila = (ini, titulo, detalle, ...acciones) => h('div', { class: 'fila' }, ini,
      h('div', { class: 'fila-texto' }, h('b', null, titulo), h('span', null, detalle)), h('div', { class: 'fila-acciones' }, acciones));
    const pend = S.solicitudes.map(s => {
      const rol = h('select', { 'aria-label': 'Qué puede hacer', class: 'rol' },
        h('option', { value: 'socia', selected: true }, 'Socia (su mercancía y sus ganancias)'),
        h('option', { value: 'vendedora' }, 'Vendedora (vende y aparta)'),
        h('option', { value: 'admin' }, 'Administrador (puede todo)'));
      return fila(iniciales(s.nombre), s.nombre || 'Sin nombre', s.correo || '', rol,
        h('button', { type: 'button', class: 'btn btn--primario btn--chico', onclick: () => aprobar(s, rol.value) }, icono('user-check'), 'Aprobar'),
        h('button', { type: 'button', class: 'btn btn--peligro btn--chico', onclick: () => rechazar(s) }, icono('user-x'), 'Rechazar'));
    });
    const ord = [...S.miembros].sort((a, b) => (b.activo - a.activo) || String(a.nombre).localeCompare(String(b.nombre)));
    const bien = ord.map(m => {
      const ini = iniciales(m.nombre || m.correo); if (!m.activo) ini.classList.add('iniciales--apagada');
      const estado = h('span', { class: 'chip ' + (m.activo ? 'chip--ok' : 'chip--error') },
        icono(m.activo ? 'circle-check' : 'ban', { tam: 16 }), m.activo ? 'Con acceso' : 'Sin acceso');
      return fila(ini, m.nombre || m.correo,
        `${m.correo || ''} · ${{ admin: 'Administrador', socia: 'Socia' }[m.rol] || 'Vendedora'}`, estado,
        m.id === yo.uid ? h('span', { class: 'tenue' }, 'Eres tú')
          : m.activo && m.rol === 'admin' ? h('span', { class: 'tenue' }, 'Administrador: solo se quita en la consola de Firebase')
          : m.activo ? h('button', { type: 'button', class: 'btn btn--peligro btn--chico', onclick: () => cambiarAcceso(m, false) }, icono('user-x'), 'Quitar acceso')
            : h('button', { type: 'button', class: 'btn btn--secundario btn--chico', onclick: () => cambiarAcceso(m, true) }, icono('user-check'), 'Devolver acceso'));
    });
    return [
      h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => { subvista = null; pintar(); } }, icono('arrow-left'), 'Volver a Más'),
      h('div', { class: 'dos-lados' },
        h('section', { class: 'lado lado--pend' }, h('div', { class: 'lado-cabeza' }, h('h3', null, 'Esperan aprobación'), h('span', { class: 'lado-total' }, String(pend.length))),
          pend.length ? pend : h('p', { class: 'tenue' }, 'Nadie está esperando.')),
        h('section', { class: 'lado lado--bien' }, h('div', { class: 'lado-cabeza' }, h('h3', null, 'Cuentas registradas'), h('span', { class: 'lado-total tenue' }, String(bien.length))),
          bien.length ? bien : h('p', { class: 'tenue' }, 'Sin cuentas todavía.'))),
      h('p', { class: 'nota' }, 'Aprueba solo a personas que conoces. “Vendedora” puede vender y apartar; “Administrador” además aprueba cuentas y cambia ajustes.'),
    ];
  },
  pendientes() {
    const l = P.lista().sort((a, b) => (b.estado === 'conflicto') - (a.estado === 'conflicto') || a.desde - b.desde);
    const enPesos = (k, v) => k.endsWith('Cent') && typeof v === 'number' ? pesos(v) : v;   // 89900 → $899.00 para recapturar bien
    const hora = t => new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const filas = l.map(p => {
      const conf = p.estado === 'conflicto';
      return h('div', { class: 'fila fila--caja' },
        icono(conf ? 'triangle-alert' : 'cloud-sync', { clase: conf ? 'texto-error' : 'texto-aviso' }),
        h('div', { class: 'fila-texto' }, h('b', null, p.texto || p.tipo), h('span', null, conf ? `${p.motivo} · ${hora(p.desde)}` : `Guardado en el celular · ${hora(p.desde)}`),
          conf && p.c === 'ventas' && Ventas.datosPendiente(p).map(t => h('span', null, t)),
          conf && p.c === 'abonos' && h('span', null, `Clienta: ${Clientas.nombre(p.ops?.[0]?.data.clienteId)}`),
          // shortcut: los datos se muestran tal cual (texto) para volver a capturarlos; las ventas tienen sus propios botones.
          conf && p.ops?.length && h('details', { class: 'tecnico' }, h('summary', null, 'Datos para volver a capturarlo'),
            h('pre', null, p.ops.map(o => `${o.c} ${o.id}\n` + Object.entries(o.data || {}).map(([k, v]) => `  ${k.replace(/Cent$/, '')}: ${typeof v === 'object' ? JSON.stringify(v, enPesos) : enPesos(k, v)}`).join('\n')).join('\n\n')))),
        h('div', { class: 'fila-acciones' },
          h('span', { class: 'chip ' + (conf ? 'chip--error' : 'chip--aviso') }, conf ? 'No se subió' : 'Esperando internet'),
          conf && p.c === 'ventas' && [
            p.tipo === 'Venta' && h('button', { type: 'button', class: 'btn btn--primario', onclick: ev => Ventas.resolver(p, true, ev.currentTarget) }, icono('shopping-cart'), 'Cobrar otra vez'),
            esAdmin() && h('button', { type: 'button', class: 'btn btn--peligro', onclick: ev => Ventas.resolver(p, false, ev.currentTarget) }, icono('ban'), 'Anular folio')],
          conf && p.clave !== 'danado' && p.c !== 'ventas' && esAdmin() && h('button', { type: 'button', class: 'btn btn--secundario',
            onclick: () => confirm('¿Quitar este aviso? Hazlo solo si ya lo corregiste.') && P.confirmar(p.clave) }, icono('check'), 'Ya lo revisé')));
    });
    return [
      h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => { subvista = null; pintar(); } }, icono('arrow-left'), 'Volver'),
      !navigator.onLine && h('div', { class: 'aviso aviso--aviso aviso-red' }, icono('wifi-off'),
        h('p', null, 'Sin conexión. Puedes seguir trabajando: lo que guardes se sube solo cuando vuelva el internet. No salgas de la app hasta entonces.')),
      filas.length ? h('section', { class: 'tarjeta' }, filas)
        : h('div', { class: 'vacio' }, h('div', { class: 'vacio-ilustracion' }, icono('cloud-check')), h('h3', null, 'Todo está subido'), h('p', null, 'No hay nada esperando internet.')),
    ];
  },
  pronto: () => pronto('clock', 'Este apartado viene muy pronto.'),
};

async function aprobar(s, rol) {
  if (necesitaRed()) return;
  rol = ['admin', 'socia'].includes(rol) ? rol : 'vendedora';
  const que = { admin: 'como ADMINISTRADOR (podrá hacer todo, también aprobar cuentas)', socia: 'como SOCIA (verá su mercancía y sus ganancias)' }[rol] || 'como vendedora';
  if (!confirm(`¿Dar acceso a ${s.nombre} (${s.correo}) ${que}?`)) return;
  try {
    await store.commit([
      { t: 'set', c: 'miembros', id: s.id, data: { correo: s.correo, nombre: s.nombre, rol, activo: true, aprobadoPor: yo.uid, aprobadoEl: store.ahora() } },
      { t: 'del', c: 'solicitudes', id: s.id },
    ]);
    avisar(`${s.nombre} ya tiene acceso`);
  } catch (e) { console.warn(e); avisar('No se pudo aprobar. Intenta otra vez.', true); }
}
async function rechazar(s) {
  if (necesitaRed()) return;
  if (!confirm(`¿Rechazar la solicitud de ${s.nombre}? Ya no podrá volver a pedir acceso (puedes dárselo después desde “Cuentas registradas”).`)) return;
  try {
    // Se guarda como cuenta "sin acceso" para que no vuelva a pedir sola (las reglas lo impiden).
    await store.commit([
      { t: 'set', c: 'miembros', id: s.id, data: { correo: s.correo, nombre: s.nombre, rol: 'vendedora', activo: false, aprobadoPor: yo.uid, aprobadoEl: store.ahora() } },
      { t: 'del', c: 'solicitudes', id: s.id },
    ]);
    avisar('Solicitud rechazada.');
  }
  catch (e) { console.warn(e); avisar('No se pudo rechazar. Intenta otra vez.', true); }
}
async function cambiarAcceso(m, activo) {
  if (necesitaRed()) return;
  if (!activo && !confirm(`¿Quitarle el acceso a ${m.nombre}? Ya no podrá entrar.`)) return;
  try {
    await store.commit([{ t: 'update', c: 'miembros', id: m.id, data: { activo, aprobadoPor: yo.uid, aprobadoEl: store.ahora() } }]);
    avisar(activo ? 'Acceso devuelto.' : 'Acceso retirado.');
  } catch (e) { console.warn(e); avisar('No se pudo cambiar. Intenta otra vez.', true); }
}

iniciar().catch(e => { console.error(e); mostrarAcceso('f-entrar'); mensaje('#e-msg', 'No se pudo cargar. Revisa tu internet y vuelve a abrir.'); });
