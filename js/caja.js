// Caja (T7): cada celular es una caja con su letra (A, B…); turno con fondo, entradas y salidas de efectivo, y corte.
// Lo que debe haber en la caja NO se guarda en contadores: se suma de los movimientos del turno, así nunca se descuadra.
import { h, avisar, revisarCampos, hoja } from './ui.js';
import { icono } from './iconos.js';
import { pesos, aCent, corteCaja } from './dinero.js';
import { diaDe } from './fechas.js';
import * as P from './pendientes.js';

const MAX_CENT = 99999999;   // igual que inventario: más de $999,999.99 es un error de dedo
const K = 'alucines-dispositivo';
let ctx;   // { store, esAdmin, pintar, necesitaRed }
let idRam = null, S, dejar = [], turnoOido = null;

// Nombre al azar de este celular (no dice nada de la persona). Si el celular no deja guardarlo, dura hasta cerrar la app.
function dispositivo() {
  try {
    let id = localStorage.getItem(K);
    if (!id) localStorage.setItem(K, id = crypto.randomUUID());
    return id;
  } catch { return idRam ??= crypto.randomUUID(); }
}

export function escuchar(c) {
  ctx = c; S = { cajas: null, abiertos: [], ultimos: [], movs: [], abonos: [], listos: {} }; dejar = []; turnoOido = null;
  const err = e => console.warn(e);
  ctx.store.listen('cajas', null, l => { S.cajas = l; seguirTurno(); ctx.pintar(); }, err);
  ctx.store.listen('turnos', { donde: [['estado', '==', 'abierto']] }, l => { S.abiertos = l; ctx.pintar(); }, err);
  ctx.store.listen('turnos', { orden: ['abiertoEl', 'desc'], limite: 12 }, l => { S.ultimos = l; ctx.pintar(); }, err);
}
export const miCaja = () => S?.cajas?.find(c => c.dispositivo === dispositivo()) || null;
const miTurno = () => { const c = miCaja(); return (c?.turnoId && S.abiertos.find(t => t.id === c.turnoId)) || null; };
const completo = () => S.listos.movs && S.listos.abonos;   // lo que se ve ya viene del servidor
const cuenta = t => corteCaja(t.fondoCent, S.movs, S.abonos);
// Solo se escuchan los movimientos y pagos del turno abierto de ESTA caja; al cambiar de turno se deja de escuchar el anterior.
function seguirTurno() {
  const id = miCaja()?.turnoId || null;
  if (id === turnoOido) return;
  dejar.forEach(f => f()); turnoOido = id; S.movs = []; S.abonos = []; S.listos = {};
  dejar = !id ? [] : [['efectivo', 'movs'], ['abonos', 'abonos']].map(([col, k]) => ctx.store.listen(col, { donde: [['turnoId', '==', id]], conEstado: true },
    (l, m) => { S[k] = l; S.listos[k] = !m.cache; ctx.pintar(); }, e => console.warn(e)));
}
export const resumenMenu = () => { const c = miCaja(); return !c ? 'Fondo, entradas y corte' : miTurno() ? `Caja ${c.serie} abierta` : `Caja ${c.serie} cerrada`; };

// ===== Pantalla =====
const boton = (clase, ico, txt, onclick) => h('button', { type: 'button', class: 'btn btn--' + clase, onclick }, icono(ico), txt);
const milis = f => f?.toMillis ? f.toMillis() : f ? +f : Date.now();   // sin confirmar todavía = ahora
const hora = f => new Date(milis(f)).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dato = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
const vacio = (ico, tit, txt, ...mas) => h('div', { class: 'vacio' }, h('div', { class: 'vacio-ilustracion' }, icono(ico)), h('h3', null, tit), h('p', null, txt), ...mas);

export function vista() {
  if (!S?.cajas) return [vacio('loader-circle', 'Abriendo tu caja', 'Un momento…')];
  const c = miCaja();
  if (!c) return sinCaja();
  const t = miTurno();
  if (c.turnoId && !t) return [vacio('loader-circle', 'Buscando tu turno', 'Si no aparece, conéctate a internet.')];
  return [
    ...(t ? abierta(c, t) : [vacio('lock', `Caja ${c.serie} cerrada`, 'Cuenta el dinero con el que empiezas el día y abre tu caja.',
      boton('primario', 'banknote', 'Abrir caja', () => abrirTurno(c)))]),
    ...cortes(),
  ];
}

function sinCaja() {
  if (!ctx.esAdmin()) return [vacio('calculator', 'Este celular no tiene caja', 'Pídele a un administrador que la asigne.')];
  const usadas = [...S.cajas].sort((a, b) => a.serie.localeCompare(b.serie));
  return [
    vacio('calculator', 'Este celular todavía no es una caja', 'Cada celular que cobra tiene su letra, para que los folios no se repitan.',
      boton('primario', 'plus', 'Usar este celular como caja', nuevaCaja)),
    usadas.length > 0 && h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, '¿Cambiaste de celular? Pasa tu caja a este'),
      usadas.map(c => h('div', { class: 'fila fila--caja' },
        h('div', { class: 'fila-texto' }, h('b', null, `Caja ${c.serie}`), h('span', null, c.nombre || '')),
        h('div', { class: 'fila-acciones' }, h('button', { type: 'button', class: 'btn btn--secundario btn--chico', onclick: ev => pasarCaja(c, ev.currentTarget) }, icono('refresh-cw'), 'Pasar aquí'))))),
  ];
}

function abierta(c, t) {
  const r = cuenta(t);
  const movs = [...S.movs].sort((a, b) => milis(b.creado) - milis(a.creado));
  return [
    h('div', { class: 'kpi kpi--destacado' },
      h('span', { class: 'kpi-titulo' }, icono('banknote', { tam: 16 }), 'Debe haber en efectivo'),
      h('span', { class: 'kpi-valor dinero' }, pesos(r.esperadoCent)),
      h('span', { class: 'kpi-pie' }, `Caja ${c.serie} · abierta ${hora(t.abiertoEl)}`)),
    h('dl', { class: 'datos datos--caja' }, dato('Empezaste con', pesos(t.fondoCent)), dato('Cobrado en efectivo', pesos(r.ventasEfectivoCent)),
      dato('Entradas', pesos(r.entradasCent)), dato('Salidas', pesos(r.salidasCent)), r.reembolsosEfectivoCent > 0 && dato('Devoluciones', pesos(r.reembolsosEfectivoCent))),
    otrosPagos(r) && h('p', { class: 'tenue otros-pagos' }, otrosPagos(r)),
    h('div', { class: 'grupo-btns' },
      boton('secundario', 'plus', 'Entrada', () => movimiento(t, 'entrada')),
      boton('secundario', 'minus', 'Salida', () => movimiento(t, 'salida'))),
    h('button', { type: 'button', class: 'btn btn--primario btn--bloque boton-espacio', onclick: () => cerrarTurno(c, t) }, icono('lock'), 'Cerrar caja'),
    h('p', { class: 'rotulo rotulo--espacio' }, 'Movimientos de este turno'),
    movs.length ? h('section', { class: 'tarjeta' }, movs.map(m => h('div', { class: 'fila fila--caja' },
      h('div', { class: 'fila-texto' }, h('b', null, m.motivo), h('span', null, hora(m.creado))),
      h('div', { class: 'fila-dato ' + (m.tipo === 'entrada' ? 'fila-dato--ok' : 'fila-dato--error') },
        h('span', { class: 'dinero' }, (m.tipo === 'entrada' ? '+' : '−') + pesos(m.montoCent))))))
      : h('p', { class: 'tenue' }, 'Todavía no hay entradas ni salidas.'),
  ];
}

// Lo que se cobró y no está en el cajón.
function otrosPagos(r) {
  const l = [r.tarjetaCent && `tarjeta ${pesos(r.tarjetaCent)}`, r.transferenciaCent && `transferencia ${pesos(r.transferenciaCent)}`].filter(Boolean);
  return l.length ? `Aparte del cajón: ${l.join(' · ')}` : '';
}

function cortes() {
  const l = S.ultimos.filter(t => t.estado === 'cerrado' && t.cierre);
  if (!l.length) return [];
  return [h('p', { class: 'rotulo rotulo--espacio' }, 'Últimos cortes'),
    h('section', { class: 'tarjeta' }, l.map(t => {
      const d = t.cierre.diferenciaCent;
      return h('div', { class: 'fila fila--caja' },
        h('div', { class: 'fila-texto' }, h('b', null, hora(t.cierre.fecha)),
          h('span', null, `Caja ${t.cajaId} · Debía haber ${pesos(t.cierre.esperadoCent)} · Contaste ${pesos(t.cierre.contadoCent)}`),
          otrosPagos(t.cierre) && h('span', null, otrosPagos(t.cierre)),
          t.cierre.nota && h('span', null, t.cierre.nota)),
        chipDiferencia(d));
    }))];
}
const chipDiferencia = d => h('span', { class: 'chip ' + (!d ? 'chip--ok' : d < 0 ? 'chip--error' : 'chip--aviso') },
  icono(!d ? 'circle-check' : 'circle-alert', { tam: 16 }), !d ? 'Cuadra' : d < 0 ? `Faltan ${pesos(-d)}` : `Sobran ${pesos(d)}`);

// ===== Asignar la caja (admin, con internet) =====
async function enServidor(btn, fn, bien) {
  btn.disabled = true;
  try { await fn(); hoja.cerrar(); avisar(bien); }
  catch (e) { console.warn(e); avisar(e.message || 'No se pudo guardar. Intenta otra vez.', true); btn.disabled = false; }
}
const falla = txt => Object.assign(new Error(txt), { code: 'cambio' });
const nota = (accion, detalle) => ({ t: 'set', c: 'bitacora', id: null, data: { accion, detalle: detalle.slice(0, 200), fecha: ctx.store.ahora() } });

function nuevaCaja() {
  const i = h('input', { id: 'k-nombre', maxlength: 40, autocomplete: 'off', placeholder: 'Ej. Celular de la tienda' });
  formulario('Nueva caja', 'Guardar', [campo('k-nombre', '¿Cómo se llama este celular?', i)], (form, btn) => {
    const nombre = i.value.trim();
    if (!revisarCampos(form, [[i, nombre ? '' : 'Escribe un nombre para reconocerlo.']]) || ctx.necesitaRed()) return;
    const serie = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(x => !S.cajas.some(c => c.serie === x));
    if (!serie) return avisar('Ya no quedan letras para otra caja.', true);
    enServidor(btn, () => ctx.store.transaccion(async tx => {
      if (await tx.get('cajas', serie)) throw falla('Otro celular acaba de tomar esa letra. Intenta otra vez.');
      tx.escribir({ t: 'set', c: 'cajas', id: serie, data: { serie, nombre, ultimo: 0, uid: ctx.store.uid(), dispositivo: dispositivo(), turnoId: null } });
      tx.escribir(nota('nueva_caja', `Caja ${serie} · ${nombre}`));
    }), `Listo: este celular es la caja ${serie}`);
  });
}

function pasarCaja(c, btn) {
  if (ctx.necesitaRed()) return;
  if (!confirm(`¿Pasar la caja ${c.serie} (${c.nombre || 'sin nombre'}) a este celular?\nEl otro celular ya no podrá usarla. Antes revisa que no tenga nada “sin subir”.`)) return;
  enServidor(btn, () => ctx.store.transaccion(async tx => {
    const s = await tx.get('cajas', c.id);
    if (!s || s.dispositivo !== c.dispositivo) throw falla('Esa caja acaba de cambiar de celular. Revisa y vuelve a intentar.');
    tx.escribir({ t: 'update', c: 'cajas', id: c.id, data: { uid: ctx.store.uid(), dispositivo: dispositivo() } });
    tx.escribir(nota('pasar_caja', `Caja ${c.serie} a otro celular`));
  }), `La caja ${c.serie} ya está en este celular`);
}

// ===== Turno =====
const campo = (id, txt, input, ayuda) => h('div', { class: 'campo' }, h('label', { for: id }, txt), input, ayuda && h('span', { class: 'ayuda' }, ayuda));
const conPesos = input => h('div', { class: 'entrada-con-prefijo' }, h('span', null, '$'), input);
const entradaDinero = id => h('input', { id, inputmode: 'decimal', autocomplete: 'off' });
const errMonto = (texto, cent, min) => !texto.trim() ? 'Escribe la cantidad.' : cent == null || cent > MAX_CENT ? 'Revisa la cantidad: solo números, por ejemplo 500 o 500.50.' : cent < min ? 'Debe ser más de $0.' : '';
function formulario(titulo, accion, campos, guardar) {
  const btn = h('button', { type: 'submit', form: 'f-caja', class: 'btn btn--primario' }, icono('check'), accion);
  const form = h('form', { id: 'f-caja', novalidate: true, onsubmit: e => { e.preventDefault(); if (!btn.disabled) guardar(form, btn); } }, campos);
  hoja.abrir(titulo, [form], [btn]);
}

export const abrirMiTurno = () => abrirTurno(miCaja());
function abrirTurno(c) {
  const i = entradaDinero('k-fondo');
  formulario('Abrir caja', 'Abrir caja', [campo('k-fondo', '¿Con cuánto efectivo empiezas?', conPesos(i), 'Cuenta los billetes y monedas. Si no hay nada, escribe 0.')], (form, btn) => {
    const fondoCent = aCent(i.value);
    if (!revisarCampos(form, [[i, errMonto(i.value, fondoCent, 0)]])) return;
    if (miCaja()?.turnoId) { hoja.cerrar(); return avisar('Esta caja ya está abierta.', true); }
    btn.disabled = true;
    const id = ctx.store.newId('turnos');
    P.guardarConPendiente(ctx.store, [
      { t: 'set', c: 'turnos', id, data: { cajaId: c.serie, uid: ctx.store.uid(), dia: diaDe(), abiertoEl: ctx.store.ahora(), fondoCent, estado: 'abierto', cierre: null } },
      { t: 'update', c: 'cajas', id: c.id, data: { turnoId: id } },
    ], { tipo: 'Abrir caja', texto: `Abrir caja ${c.serie} · ${pesos(fondoCent)}` });
    hoja.cerrar(); avisar('Caja abierta');
  });
}

function movimiento(t, tipo) {
  const entra = tipo === 'entrada', i = entradaDinero('k-monto');
  const m = h('input', { id: 'k-motivo', maxlength: 100, autocomplete: 'off', placeholder: entra ? 'Ej. Cambio para la caja' : 'Ej. Pago de envío' });
  formulario(entra ? 'Entrada de efectivo' : 'Salida de efectivo', 'Guardar', [campo('k-monto', 'Cantidad', conPesos(i)), campo('k-motivo', 'Motivo', m, 'No escribas nombres ni teléfonos.')], (form, btn) => {
    const montoCent = aCent(i.value), motivo = m.value.trim(), hay = cuenta(t).esperadoCent;
    if (!revisarCampos(form, [
      [i, errMonto(i.value, montoCent, 1) || (!entra && montoCent > hay ? `Solo debe haber ${pesos(hay)} en la caja.` : '')],
      [m, motivo.length >= 3 ? '' : 'Escribe para qué fue.']])) return;
    if (miTurno()?.id !== t.id) { hoja.cerrar(); return avisar('Esta caja ya se cerró.', true); }
    btn.disabled = true;
    P.guardarConPendiente(ctx.store, [{ t: 'set', c: 'efectivo', id: null, data: { turnoId: t.id, tipo, montoCent, motivo, dia: diaDe() } }],
      { tipo: entra ? 'Entrada de efectivo' : 'Salida de efectivo', texto: `${entra ? 'Entrada' : 'Salida'} ${pesos(montoCent)} · ${motivo}` });
    hoja.cerrar(); avisar(entra ? 'Entrada guardada' : 'Salida guardada');
  });
}

// El corte ya no se puede cambiar: pide internet y que no quede nada sin subir, para que la suma esté completa.
function cerrarTurno(c, t) {
  if (ctx.necesitaRed()) return;
  if (P.lista().length || !completo()) return avisar('Todavía hay movimientos subiendo. Espera un momento y vuelve a intentar.', true);
  const i = entradaDinero('k-contado'), n = h('input', { id: 'k-nota', maxlength: 200, autocomplete: 'off' });
  const antes = cuenta(t), { esperadoCent } = antes;
  const dif = h('p', { 'aria-live': 'polite' });
  i.addEventListener('input', () => { const x = aCent(i.value); dif.replaceChildren(...(x == null || x > MAX_CENT ? [] : [chipDiferencia(x - esperadoCent)])); });
  formulario('Cerrar caja', 'Cerrar caja', [
    h('dl', { class: 'datos' }, dato('Debe haber', pesos(esperadoCent)), dato('Empezaste con', pesos(t.fondoCent))),
    otrosPagos(antes) && h('p', { class: 'tenue otros-pagos' }, otrosPagos(antes)),
    h('div', { class: 'campo boton-espacio' }, h('label', { for: 'k-contado' }, '¿Cuánto efectivo contaste?'), conPesos(i), dif),
    campo('k-nota', 'Nota (opcional)', n, 'No escribas nombres ni teléfonos.'),
  ], (form, btn) => {
    const contadoCent = aCent(i.value);
    if (!revisarCampos(form, [[i, errMonto(i.value, contadoCent, 0)]]) || ctx.necesitaRed()) return;
    // Pudo entrar un movimiento mientras la hoja estaba abierta: se vuelve a sumar.
    const r = cuenta(t);
    if (P.lista().length || !completo() || JSON.stringify(r) !== JSON.stringify(antes)) { hoja.cerrar(); return avisar('Hubo un movimiento nuevo. Vuelve a cerrar la caja.', true); }
    const diferenciaCent = contadoCent - esperadoCent;
    if (!confirm(`¿Cerrar la caja ${c.serie}?\nDebe haber ${pesos(esperadoCent)} y contaste ${pesos(contadoCent)}.\nDespués ya no se puede cambiar.`)) return;
    enServidor(btn, () => ctx.store.transaccion(async tx => {
      const [st, sc] = [await tx.get('turnos', t.id), await tx.get('cajas', c.id)];
      if (st?.estado !== 'abierto' || sc?.turnoId !== t.id || sc.dispositivo !== dispositivo()) throw falla('Esta caja ya se cerró o está en otro celular.');
      tx.escribir({ t: 'update', c: 'turnos', id: t.id, data: { estado: 'cerrado', cierre: { contadoCent, ...r, diferenciaCent, nota: n.value.trim(), uid: ctx.store.uid(), fecha: ctx.store.ahora() } } });
      tx.escribir({ t: 'update', c: 'cajas', id: c.id, data: { turnoId: null } });
      tx.escribir(nota('corte_caja', `Caja ${c.serie} · debía ${pesos(esperadoCent)} · contado ${pesos(contadoCent)}`));
    }), !diferenciaCent ? 'Caja cerrada: todo cuadra' : 'Caja cerrada');
  });
}
