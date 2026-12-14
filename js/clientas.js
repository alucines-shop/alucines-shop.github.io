// Clientas (T8b): un solo saldo por persona (+ debe, − a favor). Sube con lo que compra a cuenta y baja con sus abonos; si abona
// de más, queda a favor y se usa solo en su siguiente compra a cuenta. Nombre y teléfono SOLO viven en clientes/: ventas, abonos,
// bitácora y pendientes guardan su id.
import { h, avisar, revisarCampos, hoja } from './ui.js';
import { icono, iniciales } from './iconos.js';
import { pesos, aCent } from './dinero.js';
import { diaDe } from './fechas.js';
import * as P from './pendientes.js';
import * as Caja from './caja.js';
import { METODOS, opsAbono, opsCancelaAbono, folioCorto } from './venta-paquete.js';
import { enlaceWhatsApp, PRIVACIDAD } from './compartir.js';

const MAX_CENT = 99999999;
let ctx, S, ficha = null;   // ficha: la clienta abierta { id, ventas, abonos, dejar, pintar }
const ver = { q: '' };

export function escuchar(c) {
  ctx = c; S = { clientes: [] }; ficha = null;
  // Una borrada vuelve a verse si al cancelar una venta suya le quedó saldo: se deja en ceros cancelando su abono.
  ctx.store.listen('clientes', {}, l => { S.clientes = l.filter(c => c.activo || c.saldoCent); ficha?.pintar(); ctx.pintar(); }, e => console.warn(e));
}
export const clienta = id => S?.clientes.find(c => c.id === id) || null;
export const nombre = id => clienta(id)?.nombre || 'Clienta borrada';
export const textoSaldo = c => c > 0 ? `debe ${pesos(c)}` : c < 0 ? `tiene ${pesos(-c)} a favor` : 'está al corriente';
export function deudores() {
  const l = (S?.clientes || []).filter(c => c.saldoCent > 0);
  return { n: l.length, cent: l.reduce((a, c) => a + c.saldoCent, 0) };
}

const sinAcentos = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const coincide = (c, q) => { const t = sinAcentos(q).trim(); return !t || sinAcentos(c.nombre).includes(t) || (c.tel && c.tel.includes(t.replace(/\s/g, ''))); };
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
const boton = (clase, ico, txt, onclick) => h('button', { type: 'button', class: 'btn btn--' + clase, onclick }, icono(ico), txt);
const campo = (id, txt, input, ayuda) => h('div', { class: 'campo' }, h('label', { for: id }, txt), input, ayuda && h('span', { class: 'ayuda' }, ayuda));
const conPesos = input => h('div', { class: 'entrada-con-prefijo' }, h('span', null, '$'), input);
const milis = f => f?.toMillis ? f.toMillis() : f ? +f : Date.now();
const fecha = dia => new Date(dia + 'T12:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: dia.slice(0, 4) === diaDe().slice(0, 4) ? undefined : 'numeric' });

// ===== Pantalla =====
const saldoCorto = c => c < 0 ? h('div', { class: 'fila-dato' }, h('span', { class: 'chip chip--info dinero' }, `A favor ${pesos(-c)}`)) : h('div', { class: 'fila-dato ' + (c > 0 ? 'fila-dato--error' : 'fila-dato--ok') }, h('span', { class: 'dinero' }, c ? pesos(c) : 'En ceros'));
const fila = (c, onclick) => h('button', { type: 'button', class: 'fila fila--caja', onclick }, iniciales(c.nombre),
  h('div', { class: 'fila-texto' }, h('b', null, c.nombre), h('span', null, c.movDia ? `Últ. mov. ${fecha(c.movDia)}` : c.saldoCent < 0 ? 'Saldo a favor' : c.saldoCent ? 'Deuda anterior a la app' : 'Sin movimientos en su cuenta')),
  saldoCorto(c.saldoCent));
export function vista() {
  const caja = h('div', { class: 'dos-lados' });
  const llenar = () => {
    const l = S.clientes.filter(c => coincide(c, ver.q)), debe = l.filter(c => c.saldoCent > 0).sort((a, b) => b.saldoCent - a.saldoCent), bien = l.filter(c => c.saldoCent <= 0).sort(porNombre);
    const lado = (clase, tit, total, filas, nada) => h('section', { class: 'lado lado--' + clase }, h('div', { class: 'lado-cabeza' }, h('h3', null, tit), h('span', { class: 'lado-total' }, total)),
      filas.length ? filas.map(c => fila(c, () => abrirFicha(c.id))) : h('p', { class: 'tenue' }, nada));
    caja.replaceChildren(lado('pend', 'Te deben', pesos(debe.reduce((a, c) => a + c.saldoCent, 0)), debe, ver.q ? 'Nadie con ese nombre.' : 'Nadie te debe.'),
      lado('bien', 'Al corriente', String(bien.length), bien, ver.q ? 'Nadie con ese nombre.' : 'Aquí aparecen las que no deben.'));
  };
  llenar();
  return [
    h('div', { class: 'encabezado' },
      h('label', { class: 'buscador buscador--crece' }, h('span', { class: 'solo-lector' }, 'Buscar clienta por nombre o teléfono'), icono('search'),
        h('input', { class: 'entrada', type: 'search', placeholder: 'Buscar', value: ver.q, oninput: e => { ver.q = e.target.value; llenar(); } })),
      boton('primario', 'user-plus', 'Nueva', () => formulario(null))),
    S.clientes.length ? caja : h('div', { class: 'vacio' }, h('div', { class: 'vacio-ilustracion' }, icono('users')), h('h3', null, 'Aún no hay clientas'),
      h('p', null, 'Agrega a quien te compra a cuenta o te debe. También puedes hacerlo al cobrar.')),
  ];
}

// ===== Ficha =====
function abrirFicha(id) {
  const arriba = h('div'), historia = h('div', null, h('p', { class: 'tenue boton-espacio', role: 'status' }, 'Cargando historial…'));
  const f = { id, ventas: null, abonos: null, dejar: [], pintar };
  function pintar() {
    if (ficha !== f) return;
    const c = clienta(id); if (!c) return;
    const s = c.saldoCent, texto = s > 0 ? `Hola, te saludamos de Alucines Shop. Tu saldo pendiente es de ${pesos(s)}. ¡Gracias!` : 'Hola, te saludamos de Alucines Shop.';
    arriba.replaceChildren(
      h('div', { class: 'ficha-persona' }, iniciales(c.nombre), h('b', null, c.nombre), c.tel && h('span', { class: 'tenue' }, c.tel.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')), c.notas && h('p', { class: 'tenue' }, c.notas)),
      h('div', { class: 'kpi kpi--destacado' + (s > 0 ? ' kpi--error' : s < 0 ? ' kpi--ok' : '') }, h('span', { class: 'kpi-titulo' }, icono('hand-coins', { tam: 16 }), s > 0 ? 'Te debe' : s < 0 ? 'A su favor' : 'Al corriente'),
        h('span', { class: 'kpi-valor dinero' }, pesos(Math.abs(s)))),
      c.activo ? h('div', { class: 'grupo-btns boton-espacio' }, boton('primario', 'hand-coins', 'Abonar', () => abonar(clienta(id))), c.tel && enlaceWhatsApp(c.tel, texto))
        : h('p', { class: 'nota' }, 'Ya se borró, pero le quedó saldo al cancelar una venta. Para dejarla en ceros, cancela su abono en el historial.'));
    if (f.ventas && f.abonos) historia.replaceChildren(...historial(c, f));
  }
  hoja.abrir('Clienta', [arriba, historia], clienta(id)?.activo === false ? [] : [
    ctx.esAdmin() && boton('peligro', 'trash-2', 'Borrar', () => borrar(clienta(id))),
    boton('secundario', 'pencil', 'Editar', () => formulario(clienta(id)))],
  () => { f.dejar.forEach(d => d()); if (ficha === f) ficha = null; });
  ficha = f;
  // shortcut: lee todas las compras y abonos de esa clienta al abrirla; si alguna pasa de ~200, poner límite con "ver más".
  f.dejar = ['ventas', 'abonos'].map(k => ctx.store.listen(k, { donde: [['clienteId', '==', id]] }, l => { f[k] = l; pintar(); }, e => console.warn(e)));
  pintar();
}
function historial(c, { ventas, abonos }) {
  const cancelados = new Set(abonos.filter(a => a.tipo === 'cancela_abono').map(a => a.abonoId));
  const movs = [
    ...ventas.map(v => ({ t: milis(v.creado), v })),
    ...abonos.filter(a => a.tipo === 'abono_cuenta').map(a => ({ t: milis(a.creado), a })),
  ].sort((x, y) => y.t - x.t);
  const renglon = (onclick, tit, sub, cent, clase, chip) => h(onclick ? 'button' : 'div', { type: onclick ? 'button' : null, class: 'fila fila--caja', onclick },
    h('div', { class: 'fila-texto' }, h('b', null, tit), h('span', null, sub)),
    h('div', { class: 'fila-dato ' + clase }, h('span', { class: 'dinero' }, cent), chip && h('span', { class: 'chip chip--error' }, chip)));
  const filas = movs.map(({ v, a }) => {
    if (v) {
      const debe = v.totalCent - v.pagadoCent;
      return renglon(() => ctx.verVenta(v), `Compra ${folioCorto(v.id)} · ${v.lineas[0]?.desc || ''}${v.lineas.length > 1 ? ` y ${v.lineas.length - 1} más` : ''}`,
        `${fecha(v.dia)} · ${debe > 0 ? `${pesos(debe)} a cuenta` : debe < 0 ? `dejó ${pesos(-debe)} a favor` : 'pagada'}`, pesos(v.totalCent), '', v.estado === 'cancelada' && 'Cancelada');
    }
    const mal = cancelados.has(a.id);
    return renglon(ctx.esAdmin() && !mal ? () => cancelarAbono(c, a) : null, `Abono · ${METODOS[a.metodo] || a.metodo}`, fecha(a.dia), '−' + pesos(a.montoCent), mal ? '' : 'fila-dato--ok', mal && 'Cancelado');
  });
  if (c.inicialCent) filas.push(renglon(null, 'Debía antes de la app', fecha(c.dia), pesos(c.inicialCent), ''));
  return [h('p', { class: 'rotulo rotulo--espacio' }, 'Historial'),
    filas.length ? h('section', { class: 'tarjeta tarjeta--lista' }, filas) : h('p', { class: 'tenue' }, 'Todavía no hay compras ni abonos.'),
    ctx.esAdmin() && abonos.length > 0 && h('p', { class: 'nota' }, 'Para corregir un abono mal capturado, tócalo.')].filter(Boolean);
}

// ===== Abonar =====
function turnoAbierto() {
  const caja = Caja.miCaja();
  if (!caja) { avisar('Este celular no tiene caja. Asígnala en Más → Caja.', true); return null; }
  if (!caja.turnoId) { avisar('Primero abre tu caja: el dinero se anota en el turno de hoy.', true); return null; }
  return caja.turnoId;
}
function formularioCorto(titulo, accion, campos, guardar, ico = 'check', clase = 'primario') {
  const btn = h('button', { type: 'submit', form: 'f-clienta', class: 'btn btn--' + clase }, icono(ico), accion);
  const form = h('form', { id: 'f-clienta', class: 'form-producto', novalidate: true, onsubmit: e => { e.preventDefault(); if (!btn.disabled) guardar(form, btn); } }, campos);
  hoja.abrir(titulo, [form], [btn]);
}
const ICO_PAGO = { efectivo: 'banknote', transferencia: 'landmark', tarjeta: 'credit-card' };
function abonar(c) {
  if (!turnoAbierto()) return;
  let metodo = 'efectivo';
  const i = h('input', { id: 'n-monto', inputmode: 'decimal', autocomplete: 'off', oninput: () => pintar() });
  const aviso = h('p', { class: 'cambio', 'aria-live': 'polite' });
  const gMet = h('div', { class: 'opciones', role: 'group', 'aria-labelledby': 'n-met' });
  const pintarMet = () => gMet.replaceChildren(...Object.entries(METODOS).map(([k, t]) => h('button', { type: 'button', class: 'opcion', 'aria-pressed': String(metodo === k),
    onclick: () => { metodo = k; pintarMet(); } }, icono(ICO_PAGO[k]), t)));
  const actual = () => clienta(c.id)?.saldoCent ?? c.saldoCent;
  const pintar = () => { const m = aCent(i.value); aviso.textContent = m > 0 && m <= MAX_CENT ? `Después de este abono ${textoSaldo(actual() - m)}.` : ''; };
  pintarMet();
  formularioCorto('Abono', 'Guardar abono', [
    h('p', null, h('b', null, c.nombre), ` ${textoSaldo(c.saldoCent)}`),
    campo('n-monto', '¿Cuánto abona?', conPesos(i)),
    c.saldoCent > 0 && h('button', { type: 'button', class: 'btn btn--fantasma', onclick: () => { i.value = String(actual() / 100); pintar(); } }, 'Liquidar todo'),
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta', id: 'n-met' }, 'Forma de pago'), gMet), aviso,
  ], (form, btn) => {
    const montoCent = aCent(i.value);
    if (!revisarCampos(form, [[i, !i.value.trim() ? 'Escribe la cantidad.' : montoCent == null || montoCent > MAX_CENT ? 'Revisa la cantidad: solo números, por ejemplo 500 o 500.50.' : !montoCent ? 'Debe ser más de $0.' : '']])) return;
    const turnoId = turnoAbierto(); if (!turnoId) return;
    const queda = actual() - montoCent;
    if (queda < 0 && !confirm(`Abona más de lo que debe: ${pesos(Math.min(montoCent, -queda))} quedan a su favor. ¿Guardar?`)) return;
    btn.disabled = true;
    P.guardarConPendiente(ctx.store, opsAbono({ id: ctx.store.newId('abonos'), clienteId: c.id, metodo, montoCent, turnoId, dia: diaDe(), mas: ctx.store.mas }),
      { tipo: 'Abono', texto: `Abono ${pesos(montoCent)} en ${METODOS[metodo].toLowerCase()}` });
    const frase = queda > 0 ? `Te quedan ${pesos(queda)} por pagar.` : queda < 0 ? `Tienes ${pesos(-queda)} a tu favor.` : 'Tu cuenta quedó al corriente.';
    hoja.abrir('Abono guardado', [h('div', { class: 'vacio vacio--ancho' }, h('div', { class: 'vacio-ilustracion' }, icono('circle-check-big')), h('h3', null, pesos(montoCent)),
      h('p', null, `${c.nombre} ${textoSaldo(queda)}.`), !navigator.onLine && h('p', null, 'Sin conexión: se sube solo cuando vuelva el internet.'))],
    [enlaceWhatsApp(c.tel, `Alucines Shop: recibimos tu abono de ${pesos(montoCent)}. ${frase} ¡Gracias!\n${PRIVACIDAD}`, 'Avisarle'), boton('primario', 'check', 'Listo', () => abrirFicha(c.id))]);
  });
}
// Admin, con internet: el dinero sale del turno de hoy y la deuda regresa.
function cancelarAbono(c, a) {
  if (P.lista().some(p => p.c === 'abonos' && p.id === a.id)) return avisar('Este abono todavía se está subiendo. Espera un momento.', true);
  const i = h('input', { id: 'n-motivo', maxlength: 120, autocomplete: 'off', placeholder: 'Ej. Me equivoqué de cantidad' });
  formularioCorto('Cancelar abono', 'Cancelar abono', [
    h('p', null, `Abono de ${pesos(a.montoCent)} en ${METODOS[a.metodo].toLowerCase()} del ${fecha(a.dia)}. Al cancelarlo se anota la devolución en el turno de hoy y la deuda regresa.`),
    campo('n-motivo', '¿Por qué se cancela?', i, 'No escribas nombres ni teléfonos.'),
  ], async (form, btn) => {
    const motivo = i.value.trim();
    if (!revisarCampos(form, [[i, motivo.length >= 3 ? '' : 'Escribe por qué se cancela.']]) || ctx.necesitaRed()) return;
    const turnoId = turnoAbierto(); if (!turnoId || !confirm(`¿Cancelar el abono de ${pesos(a.montoCent)}?\nEsto no se puede deshacer.`)) return;
    btn.disabled = true;
    try {
      await ctx.store.transaccion(async tx => {
        const abono = await tx.get('abonos', a.id), ya = await tx.get('abonos', a.id + '-dev');
        if (!abono || ya) throw new Error('Este abono ya estaba cancelado.');
        opsCancelaAbono({ abono, motivo, turnoId, dia: diaDe(), ahora: ctx.store.ahora(), mas: ctx.store.mas }).forEach(o => tx.escribir(o));
      });
      avisar('Abono cancelado.'); if (hoja.muestra(form)) { if (c.activo) abrirFicha(c.id); else hoja.cerrar(); }
    } catch (e) { console.warn(e); avisar(e.message || 'No se pudo cancelar. Intenta otra vez.', true); btn.disabled = false; }
  }, 'ban', 'peligro');
}

// ===== Agregar / editar / borrar =====
const limpiarTel = t => t.replace(/\D/g, '').replace(/^(521|52)(?=\d{10}$)/, '');
function crear(nombre, { tel = '', notas = '', inicialCent = 0 } = {}) {
  const id = ctx.store.newId('clientes');
  P.guardarConPendiente(ctx.store, [{ t: 'set', c: 'clientes', id, data: { nombre, tel, notas, inicialCent, saldoCent: inicialCent, ultimoMov: null, movDia: null, activo: true, dia: diaDe() } }],
    { tipo: 'Clienta nueva', texto: 'Clienta nueva' });
  return id;
}
function formulario(c) {
  const iNombre = h('input', { id: 'n-nombre', maxlength: 60, autocomplete: 'off', value: c?.nombre || '' });
  const iTel = h('input', { id: 'n-tel', type: 'tel', inputmode: 'tel', maxlength: 20, autocomplete: 'off', value: c?.tel || '' });
  const iNotas = h('input', { id: 'n-notas', maxlength: 200, autocomplete: 'off', value: c?.notas || '', placeholder: 'Ej. Calza 25, le gusta Coach' });
  const conDeuda = !c && ctx.esAdmin(), iDebe = h('input', { id: 'n-debe', inputmode: 'decimal', autocomplete: 'off' });
  formularioCorto(c ? 'Editar clienta' : 'Nueva clienta', 'Guardar', [
    campo('n-nombre', 'Nombre', iNombre), campo('n-tel', 'WhatsApp (opcional)', iTel, '10 números, para mandarle su ticket o su saldo.'),
    campo('n-notas', 'Notas (opcional)', iNotas, 'Solo tallas y gustos. Nada de domicilios, identificaciones ni datos delicados.'),
    conDeuda && campo('n-debe', '¿Ya te debía? (opcional)', conPesos(iDebe), 'Lo que debe de antes de usar la app. Después no se puede cambiar.'),
  ], (form, btn) => {
    const nombre = iNombre.value.trim().replace(/\s+/g, ' '), tel = limpiarTel(iTel.value), debe = iDebe.value.trim() ? aCent(iDebe.value) : 0;
    if (!revisarCampos(form, [[iNombre, nombre ? '' : 'Escribe su nombre.'], [iTel, !iTel.value.trim() || tel.length === 10 ? '' : 'Deben ser 10 números.'],
      ...(conDeuda ? [[iDebe, debe == null || debe > MAX_CENT ? 'Revisa la cantidad: solo números.' : '']] : [])])) return;
    const igual = S.clientes.find(x => x.activo && x.id !== c?.id && sinAcentos(x.nombre) === sinAcentos(nombre));
    if (igual && !confirm(`Ya hay una clienta llamada ${igual.nombre}. ¿Guardar de todos modos?`)) return;
    btn.disabled = true;
    const datos = { nombre, tel, notas: iNotas.value.trim() };
    if (c) ctx.store.commit([{ t: 'update', c: 'clientes', id: c.id, data: datos }]).catch(e => { console.warn(e); avisar('No se pudo guardar el cambio. Intenta otra vez.', true); });
    const id = c ? c.id : crear(nombre, { ...datos, inicialCent: debe });
    avisar(c ? 'Cambios guardados' : 'Clienta guardada'); abrirFicha(id);
  });
}
// Se borran sus datos, no el documento: sus compras siguen contando en las ventas sin decir de quién eran.
async function borrar(c) {
  if (c.saldoCent) return alert(`No se puede: ${c.nombre} ${textoSaldo(c.saldoCent)}. Primero deja su cuenta en ceros.`);
  if (ctx.necesitaRed() || !confirm(`¿Borrar a ${c.nombre}?\nSe borran su nombre, teléfono y notas. Sus compras se quedan en las ventas sin nombre.\nEsto no se puede deshacer.`)) return;
  try {
    await ctx.store.commit([{ t: 'update', c: 'clientes', id: c.id, data: { nombre: 'Clienta borrada', tel: '', notas: '', activo: false } }]);
    hoja.cerrar(); avisar('Clienta borrada.');
  } catch (e) { console.warn(e); avisar('No se pudo borrar. Revisa que su cuenta esté en ceros.', true); }
}

// ===== Elegir clienta dentro de Cobrar =====
// Devuelve { campo, input, id() }. Escribir busca; si no existe, se agrega ahí mismo solo con su nombre.
export function selector(idInput, inicial, alCambiar) {
  let elegida = inicial || null;
  const input = h('input', { id: idInput, maxlength: 60, autocomplete: 'off', placeholder: 'Escribe su nombre', oninput: () => pintar(),
    onkeydown: e => { if (e.key === 'Enter') e.preventDefault(); } });   // Enter no cobra mientras se busca
  const abajo = h('div', { class: 'sugerencias' });
  const poner = id => { elegida = id; input.value = ''; pintar(); alCambiar(); };
  // Recién creada todavía no está en la lista (llega con el siguiente aviso de la base): mientras, se usa su nombre.
  let nueva = null;
  const actual = () => elegida && (clienta(elegida) || (nueva?.id === elegida ? nueva : null));
  function pintar() {
    const c = actual(), q = input.value.trim().replace(/\s+/g, ' ');
    input.hidden = !!c;
    const l = c || !q ? [] : S.clientes.filter(x => x.activo && coincide(x, q)).sort(porNombre).slice(0, 5);
    abajo.replaceChildren(...(c ? [h('div', { class: 'elegida' }, iniciales(c.nombre), h('div', { class: 'fila-texto' }, h('b', null, c.nombre), h('span', null, textoSaldo(c.saldoCent))),
      h('button', { type: 'button', class: 'btn-icono', 'aria-label': `Quitar a ${c.nombre}`, onclick: () => { poner(null); input.focus(); } }, icono('x')))]
      : [...l.map(x => fila(x, () => poner(x.id))),
        q && !l.some(x => sinAcentos(x.nombre) === sinAcentos(q)) && boton('secundario', 'user-plus', `Agregar a “${q}”`, () => { const id = crear(q); nueva = { id, nombre: q, tel: '', saldoCent: 0 }; poner(id); })].filter(Boolean)));
  }
  pintar();
  return { campo: h('div', { class: 'campo' }, h('label', { for: idInput }, 'Clienta (opcional)'), input, abajo), input, actual };
}
