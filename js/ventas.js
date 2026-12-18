// Vender y lista de ventas (T8a/T8b): pagadas, o a cuenta de una clienta.
// No hay contadores: lo vendido y la ganancia se suman de las ventas, así nunca se descuadran.
import { h, avisar, revisarCampos, hoja } from './ui.js';
import { icono, avatar, tonoDe, TONOS } from './iconos.js';
import { pesos, aCent, pct } from './dinero.js';
import { diaDe, mesDe } from './fechas.js';
import * as P from './pendientes.js';
import * as Inv from './inventario.js';
import * as Caja from './caja.js';
import * as Clientas from './clientas.js';
import { escanear } from './escaner.js';
import { normalizar } from './codigo.js';
import { botonesTicket } from './ticket.js';
import { METODOS, CANALES, MAX_LINEAS, siguienteFolio, folioCorto, sumar, opsVenta, opsAnulada, opsCancelar, huecos } from './venta-paquete.js';

let ctx, S, rehacer = null, carro = [];   // carro: ids de piezas; precio y datos se leen siempre del inventario
const ver = { q: '', tipo: '' };

export function escuchar(c) {
  ctx = c; S = { ventas: [], mes: '' }; carro = []; rehacer = null;
  S.dejar = oir(diaDe(), () => {});
}
const oir = (desde, listo) => ctx.store.listen('ventas', { donde: [['dia', '>=', desde]] }, l => { S.ventas = l; listo(); ctx.pintar(); }, e => console.warn(e));
// Al abrir la app solo se leen las ventas de hoy; el mes se lee al abrir Ventas o tocar Ganancia (cada venta leída cuenta en el plan gratis).
// Trae este mes, y al menos 15 días para poder cancelar a principios de mes.
// shortcut: lee todas las ventas del mes; con más de ~500 al mes pasar a resumenes (T16).
export function cargarMes() {
  if (S.mes) return;
  S.mes = 'cargando'; S.dejar();
  S.dejar = oir([mesDe() + '-01', diaDe(new Date(Date.now() - 15 * 864e5))].sort()[0], () => { S.mes = 'listo'; });
  ctx.pintar();
}

const vale = v => v.estado === 'pagada' || v.estado === 'credito';   // lo vendido a cuenta también es venta
// Para Inicio. La ganancia solo cuenta piezas con costo capturado.
// Cada línea es de la socia dueña de su pieza (la venta guarda copia: el historial no se mueve).
// porSocia: id ('-' = sin asignar) → { vendidoCent, gananciaCent, piezas, sinCosto, hoyCent, lineas } del mes.
const vacia = () => ({ vendidoCent: 0, gananciaCent: 0, piezas: 0, sinCosto: 0, hoyCent: 0, hoyPiezas: 0, lineas: [] });
export function resumen() {
  const hoy = diaDe(), mes = mesDe(), r = { hoyCent: 0, hoyPiezas: 0, gananciaCent: 0, sinCosto: 0, vendidoCent: 0, mes: S?.mes, porSocia: new Map() };
  const de = l => { const k = l.socia || '-'; if (!r.porSocia.has(k)) r.porSocia.set(k, { ...vacia(), nombre: l.sociaNombre || 'Sin asignar' }); return r.porSocia.get(k); };
  for (const v of S?.ventas || []) if (vale(v)) {
    if (v.dia === hoy) { r.hoyCent += v.totalCent; r.hoyPiezas += v.lineas.length; for (const l of v.lineas) { de(l).hoyCent += l.finalCent; de(l).hoyPiezas++; } }
    if (v.dia.startsWith(mes)) for (const l of v.lineas) {
      const d = de(l), g = l.costoCent > 0 ? l.finalCent - l.costoCent : null;
      d.vendidoCent += l.finalCent; r.vendidoCent += l.finalCent; d.piezas++; d.lineas.push({ ...l, dia: v.dia, ventaId: v.id, gananciaCent: g });
      if (g != null) { r.gananciaCent += g; d.gananciaCent += g; } else { r.sinCosto++; d.sinCosto++; }
    }
  }
  return r;
}

// ===== Socios y ganancias: un mosaico por socia (abre su perfil) + uno con el total y la comparativa =====
const mesTxt = () => new Date().toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
const primero = n => String(n || '').trim().split(/\s+/)[0];
// Las socias de la lista, más quien tenga ventas este mes y ya no esté (y "Sin asignar" si hay).
function personas(r) {
  const l = ctx.socias().map(s => ({ id: s.id, nombre: s.nombre }));
  for (const [id, d] of r.porSocia) if (!l.some(s => s.id === id)) l.push({ id, nombre: id === '-' ? 'Sin asignar' : d.nombre });
  if (!l.some(s => s.id === '-') && Inv.existenciasDe('-')) l.push({ id: '-', nombre: 'Sin asignar' });
  return l.map(s => ({ ...s, ...(r.porSocia.get(s.id) || vacia()) }));
}
let sel = null;   // socia abierta en su perfil
const tono = id => id && id !== '-' ? ' tono-' + tonoDe(id) : '';
const cara = s => s.id === '-' ? h('span', { class: 'iniciales socia-av socia-av--grande' }, icono('user-round')) : avatar(s.nombre, s.id, 'grande');
const atras = () => h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => ctx.abrir('ganancias') }, icono('arrow-left'), 'Volver a Socios');

export function ganancias() {
  const r = resumen(), cargando = r.mes !== 'listo', lista = personas(r);
  const ganTxt = c => cargando ? '…' : pesos(c);
  return [
    h('p', { class: 'tenue intro-socias' }, `Ganancias de ${mesTxt()}. Toca a un socio para ver lo suyo.`),
    ctx.esAdmin() && !ctx.socias().length && h('div', { class: 'grupo-btns' }, boton('primario', 'user-plus', 'Agregar socio', () => editarSocia())),
    h('div', { class: 'mosaicos' },
      h('button', { type: 'button', class: 'mosaico mosaico--socia mosaico--total', onclick: () => ctx.abrir('comparativa') },
        h('div', { class: 'mosaico-cuerpo' }, h('span', { class: 'iniciales socia-av socia-av--grande' }, icono('chart-column')),
          h('span', { class: 'mosaico-nombre' }, 'Total de la tienda'),
          h('div', { class: 'mosaico-dato' }, h('span', { class: 'dinero' }, ganTxt(r.gananciaCent)), h('span', { class: 'rotulo-chico' }, 'Comparar a todos')))),
      lista.map(s => h('button', { type: 'button', class: 'mosaico mosaico--socia' + tono(s.id), 'aria-label': `${s.nombre}: ganancia ${ganTxt(s.gananciaCent)}`, onclick: () => { sel = s.id; ctx.abrir('socia'); } },
        h('div', { class: 'mosaico-cuerpo' }, cara(s), h('span', { class: 'mosaico-nombre' }, s.nombre),
          h('div', { class: 'mosaico-dato' }, h('span', { class: 'dinero' }, ganTxt(s.gananciaCent)), h('span', { class: 'rotulo-chico' }, `${Inv.existenciasDe(s.id)} en tienda`))))),
      ctx.esAdmin() && h('button', { type: 'button', class: 'mosaico mosaico--socia mosaico--nueva', onclick: () => editarSocia() },
        h('div', { class: 'mosaico-cuerpo' }, h('span', { class: 'iniciales socia-av socia-av--grande' }, icono('user-plus')), h('span', { class: 'mosaico-nombre' }, 'Agregar socio')))),
  ];
}

// Perfil de una socia: su ganancia, lo vendido, lo que tiene en tienda y sus ventas del mes.
export function perfil() {
  const r = resumen(), s = personas(r).find(x => x.id === sel);
  if (!s) return [atras(), vacio('user-round', 'Ese socio ya no está', 'Vuelve a la lista.')];
  const cifra = (tit, val) => h('div', null, h('span', { class: 'rotulo-chico' }, tit), h('span', { class: 'dinero' }, val));
  const cargando = r.mes !== 'listo', socia = ctx.socias().find(x => x.id === s.id);
  return [atras(),
    h('div', { class: 'ficha-persona' }, cara(s), h('b', null, s.nombre), h('span', { class: 'tenue' }, mesTxt())),
    // "Sin asignar" no es una persona: son las prendas de antes que aún no tienen dueña. Aquí se explica cómo repartirlas.
    s.id === '-' && h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, 'Prendas que todavía no son de nadie'),
      h('p', { class: 'tenue' }, ctx.socias().length ? 'Toca un socio para pasarle todas estas prendas de una vez (o reparte una por una desde Inventario → Editar). Cuando no quede ninguna, este mosaico desaparece.'
        : 'Primero agrega al socio. Después aquí mismo le pasas todas estas prendas de una vez.'),
      ctx.esAdmin() && h('div', { class: 'grupo-btns' },
        ctx.socias().map(x => h('button', { type: 'button', class: 'btn btn--secundario', onclick: () => pasarSinDueno(x) }, avatar(x.nombre, x.id, true), `Pasar a ${x.nombre}`)),
        boton('fantasma', 'user-plus', 'Agregar socio', () => editarSocia()))),
    h('section', { class: 'tarjeta' }, cargando ? h('p', { class: 'tenue' }, 'Cargando las ventas del mes…') : h('div', { class: 'cifras' },
      cifra('Ganancia del mes', pesos(s.gananciaCent)), cifra('Vendido del mes', pesos(s.vendidoCent)),
      cifra('Vendido hoy', pesos(s.hoyCent)), cifra('Piezas vendidas', String(s.piezas))),
      s.sinCosto > 0 && h('p', { class: 'tenue' }, `Falta el costo de ${piezasTxt(s.sinCosto)}: no cuentan en la ganancia.`)),
    h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, `En tienda: ${piezasTxt(Inv.existenciasDe(s.id))}`),
      h('div', { class: 'grupo-btns' }, boton('secundario', 'package', 'Ver su inventario', () => { Inv.verDeSocia(s.id); ctx.ir('inventario'); }),
        ctx.esAdmin() && socia && boton('fantasma', 'pencil', 'Editar socio', () => editarSocia(socia)))),
    h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, 'Lo que vendió este mes'),
      cargando ? null : s.lineas.length ? [...s.lineas].reverse().map(l => h('div', { class: 'fila fila-socia' },
        h('div', { class: 'fila-texto' }, h('b', null, l.desc), h('span', null, `Talla ${l.talla} · ${l.dia.slice(8)}/${l.dia.slice(5, 7)}`)),
        h('span', { class: 'dinero' }, pesos(l.finalCent), h('small', null, l.gananciaCent == null ? 'sin costo' : `gana ${pesos(l.gananciaCent)}`))))
        : h('p', { class: 'tenue' }, 'Todavía no vende nada este mes.')),
  ];
}

// Comparativa: el total del mes y una barra por socia.
export function comparativa() {
  const r = resumen();
  if (r.mes !== 'listo') return [atras(), vacio('hourglass', 'Cargando las ventas del mes…', 'Un momento.')];
  const filas = personas(r).sort((a, b) => b.gananciaCent - a.gananciaCent), max = Math.max(1, ...filas.map(d => d.gananciaCent));
  const pctDe = c => r.gananciaCent > 0 ? ` · ${Math.round(100 * Math.max(0, c) / r.gananciaCent)}%` : '';
  const fila = d => { const barra = h('div', { class: 'barra-socia' }); barra.style.width = Math.max(2, Math.round(100 * Math.max(0, d.gananciaCent) / max)) + '%';
    return h('button', { type: 'button', class: 'fila fila-socia fila--caja', onclick: () => { sel = d.id; ctx.abrir('socia'); } },
      d.id === '-' ? icono('user-round') : avatar(d.nombre, d.id),
      h('div', { class: 'fila-texto' }, h('b', null, d.nombre), h('span', null, `${piezasTxt(d.piezas)} · vendido ${pesos(d.vendidoCent)}${pctDe(d.gananciaCent)}`), barra),
      h('span', { class: 'dinero' }, pesos(d.gananciaCent), h('small', null, 'ganancia'))); };
  return [atras(),
    h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, `Total de la tienda · ${mesTxt()}`),
      h('div', { class: 'cifras' }, h('div', null, h('span', { class: 'rotulo-chico' }, 'Ganancia'), h('span', { class: 'dinero ganancias-total' }, pesos(r.gananciaCent))),
        h('div', null, h('span', { class: 'rotulo-chico' }, 'Vendido'), h('span', { class: 'dinero' }, pesos(r.vendidoCent)))),
      h('p', { class: 'tenue' }, r.sinCosto ? `Falta capturar el costo de ${piezasTxt(r.sinCosto)}: esas no cuentan en la ganancia.` : 'Ganancia = lo cobrado menos lo que costó cada pieza.')),
    h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, 'Comparativa'), filas.length ? filas.map(fila) : h('p', { class: 'tenue' }, 'Todavía no hay socios.')),
  ];
}

// ===== Pestaña Ventas: como el stock. Lo vendido hoy y un mosaico por socia (abre sus ventas de hoy y las recientes) =====
let selV = null;
export function porSocia(abrirFolios) {
  const r = resumen(), lista = personas(r);
  return [
    h('section', { class: 'tarjeta ventas-hoy' },
      h('div', null, h('p', { class: 'rotulo' }, 'Vendido hoy'), h('div', { class: 'dinero ganancias-total' }, pesos(r.hoyCent)),
        h('p', { class: 'tenue' }, piezasTxt(r.hoyPiezas))),
      boton('secundario', 'receipt-text', 'Todas las ventas', abrirFolios)),
    h('div', { class: 'mosaicos' }, lista.map(s => h('button', { type: 'button', class: 'mosaico mosaico--socia' + tono(s.id),
        'aria-label': `${s.nombre}: vendido hoy ${pesos(s.hoyCent)}, ${piezasTxt(s.hoyPiezas)}`, onclick: () => { selV = s.id; ctx.abrir('ventasSocia'); } },
      h('div', { class: 'mosaico-cuerpo' }, cara(s), h('span', { class: 'mosaico-nombre' }, s.nombre),
        h('div', { class: 'mosaico-dato' }, h('span', { class: 'dinero' }, pesos(s.hoyCent)),
          h('span', { class: 'rotulo-chico' }, s.hoyPiezas ? `${piezasTxt(s.hoyPiezas)} hoy` : '0 ventas hoy')))))),
  ];
}
// Ventas de una socia: las de hoy y, abajo, las recientes (lo cargado: este mes y al menos 15 días). Cada fila abre su venta.
export function ventasDeSocia() {
  const r = resumen(), s = personas(r).find(x => x.id === selV), hoy = diaDe();
  const atrasV = h('button', { type: 'button', class: 'btn btn--fantasma volver', onclick: () => ctx.ir('ventas') }, icono('arrow-left'), 'Volver a Ventas');
  if (!s) return [atrasV, vacio('user-round', 'Ese socio ya no está', 'Vuelve a Ventas.')];
  const suyas = [];
  for (const v of S.ventas) if (vale(v)) for (const l of v.lineas) if ((l.socia || '-') === s.id) suyas.push({ l, v });
  suyas.sort((a, b) => milis(b.v.creado) - milis(a.v.creado));
  const deHoy = suyas.filter(x => x.v.dia === hoy), antes = suyas.filter(x => x.v.dia !== hoy).slice(0, 20);
  const fila = ({ l, v }) => h('button', { type: 'button', class: 'fila fila--caja fila-socia', onclick: () => detalle(v) },
    h('div', { class: 'fila-texto' }, h('b', null, l.desc), h('span', null, `Talla ${l.talla} · ${folioCorto(v.id)} · ${hora(v.creado)}`)),
    h('span', { class: 'dinero' }, pesos(l.finalCent)));
  return [atrasV,
    h('div', { class: 'ficha-persona' }, cara(s), h('b', null, s.nombre)),
    h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, `Hoy · ${pesos(s.hoyCent)} · ${piezasTxt(s.hoyPiezas)}`),
      deHoy.length ? deHoy.map(fila) : h('p', { class: 'tenue' }, '0 ventas hoy.')),
    h('section', { class: 'tarjeta' }, h('p', { class: 'rotulo' }, 'Ventas recientes'),
      S.mes !== 'listo' ? h('p', { class: 'tenue' }, 'Cargando…') : antes.length ? antes.map(fila) : h('p', { class: 'tenue' }, 'Nada más en los últimos días.')),
  ];
}

// Alta o cambio de nombre de una socia (solo admin). No se borran: así sus ventas viejas siguen a su nombre.
// "Sin asignar" → un socio: todas las prendas sin dueño pasan a él en un solo paso (con confirmación).
function pasarSinDueno(x) {
  const n = Inv.existenciasDe('-');
  hoja.abrir('Pasar prendas', [h('p', null, `¿Pasar a ${x.nombre} todas las prendas sin dueño (${piezasTxt(n)} en tienda)? Después se puede cambiar una por una con Editar.`)],
    [h('button', { type: 'button', class: 'btn btn--fantasma', onclick: () => hoja.cerrar() }, 'Cancelar'),
     h('button', { type: 'button', class: 'btn btn--primario', onclick: async () => {
       hoja.cerrar();
       try { const r = await Inv.asignarSinDueno(x);
         avisar(`Listo: ${r.productos} ${r.productos === 1 ? 'producto pasó' : 'productos pasaron'} a ${x.nombre}.` + (r.trabados ? ` ${r.trabados} no se movieron porque tienen piezas apartadas o publicadas.` : ''));
         ctx.abrir('ganancias');
       } catch (e) { console.warn(e); avisar('No se pudo pasar. Revisa el internet e intenta otra vez.', true); }
     } }, icono('check'), 'Sí, pasarlas')]);
}

// Con su color (pedido de la dueña, 2026-12-18): el que se elija pinta su círculo y las fichas de sus prendas.
function editarSocia(s = null) {
  const inp = h('input', { id: 's-nombre', class: 'entrada', maxlength: 60, autocomplete: 'off', value: s?.nombre || '', placeholder: 'Ej. Ana Torres' });
  const usados = new Set(ctx.socias().filter(x => x.id !== s?.id).map(x => tonoDe(x.id)));
  let tono = s ? tonoDe(s.id) : [...TONOS.keys()].find(k => !usados.has(k)) ?? 0;
  const colores = h('div', { class: 'colores', role: 'radiogroup', 'aria-label': 'Color' });
  const pintarColores = () => colores.replaceChildren(...TONOS.map((n, k) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === tono),
    class: 'color-op tono-' + k, 'aria-label': n + (usados.has(k) ? ' (ya lo usa otro socio)' : ''), title: n, onclick: () => { tono = k; pintarColores(); } },
    k === tono ? icono('check') : null)));
  pintarColores();
  const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); guardar(); } },
    h('div', { class: 'campo' }, h('label', { for: 's-nombre' }, 'Nombre'), inp),
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta' }, 'Color'), colores, h('p', { class: 'tenue' }, 'Con este color se pintan su círculo y las fichas de sus prendas.')));
  function guardar() {
    const nombre = inp.value.trim().replace(/\s+/g, ' ');
    const igual = ctx.socias().some(x => x.id !== s?.id && x.nombre.toLocaleLowerCase('es') === nombre.toLocaleLowerCase('es'));
    if (!revisarCampos(form, [[inp, !nombre ? 'Escribe su nombre.' : igual ? 'Ya hay un socio con ese nombre.' : '']])) return;
    const op = s ? { t: 'update', c: 'socias', id: s.id, data: { nombre, tono } } : { t: 'set', c: 'socias', id: ctx.store.newId('socias'), data: { nombre, tono, activa: true, uid: null } };
    ctx.store.commit([op]).catch(e => { console.warn(e); avisar('No se pudo guardar. Intenta otra vez.', true); });
    hoja.cerrar(); avisar(s ? 'Socio guardado. Las ventas de antes conservan el nombre con que se hicieron.' : `Socio agregado: ${nombre}`);
  }
  hoja.abrir(s ? 'Editar socio' : 'Agregar socio', [form],
    [h('button', { type: 'button', class: 'btn btn--fantasma', onclick: () => hoja.cerrar() }, 'Cancelar'),
     h('button', { type: 'button', class: 'btn btn--primario', onclick: guardar }, icono('check'), 'Guardar')]);
  setTimeout(() => inp.focus(), 50);
}

// Lo que se le acredita a cada dueña en una venta (para el aviso al cobrar).
const acreditado = lineas => { const m = new Map();
  for (const l of lineas) { const k = l.sociaNombre || 'Sin asignar'; m.set(k, (m.get(k) || 0) + l.finalCent); }
  return [...m]; };

export const piezasTxt = n => n === 1 ? '1 pieza' : `${n} piezas`;
const boton = (clase, ico, txt, onclick) => h('button', { type: 'button', class: 'btn btn--' + clase, onclick }, icono(ico), txt);
const vacio = (ico, tit, txt, ...mas) => h('div', { class: 'vacio vacio--ancho' }, h('div', { class: 'vacio-ilustracion' }, icono(ico)), h('h3', null, tit), h('p', null, txt), ...mas);
const milis = f => f?.toMillis ? f.toMillis() : f ? +f : Date.now();   // sin confirmar todavía = ahora
const hora = f => new Date(milis(f)).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ===== Carrito =====
const lineasCarro = () => carro.map(id => {
  const x = Inv.piezaViva(id), p = x?.estado === 'disponible' && Inv.producto(x.productoId);
  return p && p.activo !== false ? { piezaId: id, productoId: p.id, desc: [p.marca, p.modelo, p.color].filter(Boolean).join(' '), talla: String(x.talla),
    codigo: x.codigo || '', precioCent: p.precioCent, costoCent: x.costoCent || 0,
    socia: x.socia || p.socia || null, sociaNombre: x.sociaNombre || p.sociaNombre || null, p } : null;   // la socia sale de la PIEZA
}).filter(Boolean);
function limpiarCarro() {
  const l = lineasCarro();
  if (l.length < carro.length) { carro = l.map(x => x.piezaId); avisar('Una pieza de la venta ya no está disponible y se quitó.', true); }
  return l;
}
function agregar(p, talla) {
  if (carro.length >= MAX_LINEAS) return avisar(`Máximo ${MAX_LINEAS} piezas por venta.`, true);
  const x = Inv.tallasDe(p).get(talla)?.piezas.find(z => z.estado === 'disponible' && !carro.includes(z.id));
  if (!x) return avisar('Ya no hay más piezas de esa talla.', true);
  carro.push(x.id); hoja.cerrar(); ctx.pintar();
  // Con lector, el foco vuelve al buscador para la siguiente prenda; si no, a la barra (el lector de pantalla dice cuántas van).
  (matchMedia('(pointer: fine)').matches ? document.querySelector('#v-buscar') : document.querySelector('.barra-carrito'))?.focus({ preventScroll: true });
}
// Código de barras leído con la cámara, o con el lector / tecleado en el buscador.
function agregarCodigo(codigo) {
  const l = Inv.porCodigo(codigo), libres = l.filter(({ x }) => x.estado === 'disponible' && !carro.includes(x.id)), de = libres[0] || l[0];
  if (!de) return { ok: false, txt: `No encontré ese código · ${codigo}`, ico: 'search-x' };
  const txt = `${de.p.marca} ${de.p.modelo}, talla ${de.x.talla}`;
  if (!libres.length) return { ok: false, txt: l.some(({ x }) => carro.includes(x.id)) ? `Ya están en la venta todas las de ${txt}` : `Está apartada: ${txt}` };
  if (carro.length >= MAX_LINEAS) return { ok: false, txt: `Máximo ${MAX_LINEAS} piezas por venta.` };
  // El mismo código en productos o tallas distintos: se elige, nunca se toma la primera en silencio.
  const tipos = new Map(libres.map(z => [z.p.id + '|' + z.x.talla, z]));
  if (tipos.size > 1) {
    hoja.abrir('Ese código está en varios productos', [h('p', null, 'Elige cuál es la prenda:'),
      h('div', { class: 'lista-elegir' }, [...tipos.values()].map(z => h('button', { type: 'button', class: 'fila fila--caja', onclick: () => agregar(z.p, String(z.x.talla)) },
        Inv.vitrina(z.p), h('div', { class: 'fila-texto' }, h('b', null, `${z.p.marca} ${z.p.modelo}`), h('span', null, `Talla ${z.x.talla} · ${pesos(z.p.precioCent)}`)), icono('plus'))))]);
    return null;
  }
  carro.push(libres[0].x.id); ctx.pintar();
  return { ok: true, txt: `Agregada: ${txt} · ${pesos(libres[0].p.precioCent)}` };
}
function elegirTalla(p) {
  const libres = [...Inv.tallasDe(p)].map(([t, n]) => [t, n.piezas.filter(x => x.estado === 'disponible' && !carro.includes(x.id)).length]).filter(([, n]) => n);
  if (!libres.length) return avisar('Ya agregaste todas las piezas de este producto.', true);
  if (libres.length === 1) return agregar(p, libres[0][0]);
  hoja.abrir('Elige la talla', [
    h('div', { class: 'hoja-precio' }, h('div', null, h('div', { class: 'mosaico-marca' }, p.marca), h('div', null, [p.modelo, p.color].filter(Boolean).join(' · '))),
      h('span', { class: 'dinero dinero--medio' }, pesos(p.precioCent))),
    h('div', { class: 'tallas tallas--grandes' }, libres.map(([t, n]) => h('button', { type: 'button', class: 'talla talla--disp', 'aria-label': `Talla ${t}, ${piezasTxt(n)}`,
      onclick: () => agregar(p, t) }, n > 1 ? `${t} ×${n}` : t))),
  ]);
}

// ===== Pantalla Vender =====
export function vista() {
  const caja = Caja.miCaja();
  if (!caja) return [vacio('calculator', 'Primero asigna tu caja', 'Para dar folio a las ventas, este celular necesita su caja.', boton('primario', 'calculator', 'Ir a Caja', () => ctx.ir('caja')))];
  const lineas = limpiarCarro();
  const conPiezas = Inv.activos().filter(p => [...Inv.tallasDe(p).values()].some(t => t.disp));
  const grid = h('div', { class: 'mosaicos' });
  const llenar = () => {
    const l = conPiezas.filter(p => (!ver.tipo || p.tipo === ver.tipo) && Inv.coincide(p, ver.q));
    grid.replaceChildren(...l.map(p => Inv.mosaico(p, () => elegirTalla(p))));
    if (!l.length) grid.append(conPiezas.length ? vacio('package-open', 'No hay nada así', 'Prueba con otra palabra o quita el filtro.') : vacio('package-open', 'No hay piezas para vender', 'Agrégalas en Inventario.'));
  };
  const buscar = h('input', { class: 'entrada', type: 'search', placeholder: 'Escanea o busca', value: ver.q, oninput: e => { ver.q = e.target.value; llenar(); },
    onkeydown: e => {   // el lector escribe el código y da Enter; una palabra con Enter sigue siendo búsqueda
      if (e.key !== 'Enter') return;
      // Si quedó una palabra escrita, el lector pega el código al final: se toma solo el código.
      const todo = e.target.value.trim(), cola = todo.match(/\d{8,14}$/)?.[0], crudo = cola && cola !== todo && normalizar(cola).ok ? cola : todo, n = normalizar(crudo);
      const esCodigo = n.ok ? Inv.porCodigo(n.codigo).length || /^\d+$/.test(n.codigo) || /^AL-/.test(n.codigo) : /^\d{6,}$/.test(crudo);
      if (!esCodigo) return;
      e.preventDefault(); ver.q = '';
      const r = n.ok ? agregarCodigo(n.codigo) : { ok: false, txt: n.txt };
      ctx.pintar();
      if (r) { avisar(r.txt, !r.ok, null, r.ok ? null : r.ico); document.querySelector('#v-buscar')?.focus(); }   // listo para la siguiente prenda
    }, id: 'v-buscar' });
  const tipos = Object.entries(Inv.TIPOS).filter(([k]) => k === ver.tipo || conPiezas.some(p => p.tipo === k));
  const filtro = (k, txt) => h('button', { type: 'button', class: 'filtro', 'aria-pressed': String(ver.tipo === k), onclick: () => { ver.tipo = k; ctx.pintar(); } }, txt);
  llenar();
  const total = pesos(sumar(lineas).totalCent);
  return [
    !caja.turnoId && h('div', { class: 'aviso aviso--aviso aviso-red' }, icono('lock'), h('div', null, h('b', null, 'Abre la caja para vender'),
      h('p', null, 'Así cada venta queda en el corte del día.'),
      h('button', { type: 'button', class: 'btn btn--secundario boton-espacio', onclick: Caja.abrirMiTurno }, 'Abrir caja'))),
    rehacer && h('div', { class: 'aviso aviso--aviso aviso-red' }, icono('triangle-alert'), h('div', null, h('b', null, `Cobrando otra vez la venta ${folioCorto(rehacer.id)}`),
      h('p', null, 'Al cobrar se quita su aviso. Si esta venta es otra, toca “Dejar para después”.'),
      h('button', { type: 'button', class: 'btn btn--secundario boton-espacio', onclick: () => { rehacer = null; carro = []; ctx.pintar(); } }, 'Dejar para después'))),
    h('div', { class: 'barra-busqueda' },
      h('div', { class: 'en-linea' }, h('label', { class: 'buscador buscador--crece' }, h('span', { class: 'solo-lector' }, 'Escanea el código de barras o busca por marca, modelo o talla'), icono('scan-barcode'), buscar),
        h('button', { type: 'button', class: 'btn btn--secundario btn-escanear', 'aria-label': 'Escanear', onclick: () => escanear('Escanear para vender', agregarCodigo) }, icono('scan-barcode'), h('span', null, 'Escanear'))),
      tipos.length > 1 && h('div', { class: 'filtros', role: 'group', 'aria-label': 'Tipo' }, filtro('', 'Todo'), tipos.map(([k, t]) => filtro(k, t.n)))),
    grid,
    lineas.length > 0 && h('div', { class: 'hueco-carrito' }),
    lineas.length > 0 && h('button', { type: 'button', class: 'barra-carrito', 'aria-label': `Cobrar ${piezasTxt(lineas.length)}, ${total}`, onclick: caja.turnoId ? cobro : Caja.abrirMiTurno },
      h('span', { class: 'cuenta-piezas num' }, String(lineas.length)), 'Venta', h('span', { class: 'dinero' }, total), h('span', { class: 'ir' }, 'Cobrar', icono('chevron-right', { tam: 16 }))),
  ];
}

function renglon(l, quitar) {
  return h('div', { class: 'ticket-renglon' }, l.p ? Inv.vitrina(l.p) : h('div', { class: 'vitrina vitrina--sin-foto' }, icono('package')),
    h('div', { class: 'ticket-texto' }, h('b', null, l.desc), h('span', null, 'Talla ' + l.talla)),
    h('div', { class: 'ticket-precio' }, h('span', { class: 'dinero' }, pesos(l.precioCent)),
      quitar && h('button', { type: 'button', class: 'btn-icono', 'aria-label': `Quitar ${l.desc} talla ${l.talla}`, onclick: quitar }, icono('x'))));
}
const sumas = s => h('div', { class: 'ticket-sumas' },
  s.descuentoCent > 0 && h('div', { class: 'ticket-suma' }, h('span', null, 'Subtotal'), h('span', null, pesos(s.subtotalCent))),
  s.descuentoCent > 0 && h('div', { class: 'ticket-suma ticket-suma--descuento' }, h('span', null, 'Descuento'), h('span', null, '−' + pesos(s.descuentoCent))),
  h('div', { class: 'ticket-total' }, h('span', { class: 'rotulo' }, 'Total'), h('span', { class: 'dinero dinero--medio' }, pesos(s.totalCent))));

// ===== Hoja de cobro =====
const ICO_PAGO = { efectivo: 'banknote', transferencia: 'landmark', tarjeta: 'credit-card', dividido: 'arrow-left-right', cuenta: 'hand-coins' };
function cobro() {
  let enPct = false, metodo = 'efectivo', ocupado = false;
  const dinero = id => h('input', { id, inputmode: 'decimal', autocomplete: 'off', oninput: () => pintar() });
  const conPesos = i => h('div', { class: 'entrada-con-prefijo' }, h('span', null, '$'), i);
  const campo = (id, txt, input) => h('div', { class: 'campo' }, h('label', { for: id }, txt), input);
  const iDesc = dinero('x-desc'), iPaga = dinero('x-paga');
  const iDiv = Object.fromEntries(Object.keys(METODOS).map(k => [k, dinero('x-' + k)]));
  const cli = Clientas.selector('x-clienta', rehacer?.ops?.find(o => o.c === 'ventas')?.data.clienteId, () => pintar());
  const aFavor = h('input', { type: 'checkbox', id: 'x-afavor', onchange: () => pintar() });
  const canal = h('select', { id: 'x-canal' }, Object.entries(CANALES).map(([k, t]) => h('option', { value: k }, t)));
  const renglones = h('div', { class: 'ticket' });
  const gPct = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Descuento en' });
  const gMet = h('div', { class: 'opciones opciones--pago', role: 'group', 'aria-labelledby': 'x-met' });
  const extra = h('p', { class: 'cambio', 'aria-live': 'polite' });
  const cajaPaga = campo('x-paga', '¿Con cuánto paga? (opcional)', conPesos(iPaga));
  const cajaFavor = h('label', { class: 'marca', for: 'x-afavor' }, aFavor, 'Dejar el cambio a su favor');
  const cajaDiv = h('div', { class: 'dividido' }, Object.entries(METODOS).map(([k, t]) => campo('x-' + k, t, conPesos(iDiv[k]))));
  const btn = h('button', { type: 'submit', form: 'f-cobro', class: 'btn btn--primario' });

  function descuento(sub) {   // null = mal escrito
    const t = iDesc.value.trim(); if (!t) return 0;
    if (enPct) return /^\d{1,2}(\.\d)?$/.test(t) ? pct(sub, Number(t)) : null;
    return aCent(t);
  }
  const monto = i => i.value.trim() ? aCent(i.value) : 0;
  function cuenta() {
    const lineas = lineasCarro(), sub = sumar(lineas).subtotalCent, d = descuento(sub);
    return { lineas, d, sub, s: sumar(lineas, d != null && d < sub ? d : 0) };
  }
  function quitar(id) { carro = carro.filter(x => x !== id); ctx.pintar(); if (carro.length) pintar(); else hoja.cerrar(); }
  // Qué se paga hoy con cada método; lo que falte queda en la cuenta de la clienta y lo que sobre, a su favor.
  function pagosDe(s) {
    if (metodo === 'cuenta') return {};
    if (metodo === 'dividido') return Object.fromEntries(Object.entries(iDiv).map(([k, i]) => [k, monto(i) || 0]).filter(([, c]) => c));
    const paga = metodo === 'efectivo' ? monto(iPaga) || 0 : 0;
    return { [metodo]: cli.actual() && aFavor.checked && paga > s.totalCent ? paga : s.totalCent };
  }
  const rotulo = s => metodo === 'cuenta' ? `Dejar a cuenta ${pesos(s.totalCent)}` : `Cobrar ${pesos(s.totalCent)}`;
  const usa = (c, cent) => c.saldoCent < 0 ? `Usa ${pesos(Math.min(cent, -c.saldoCent))} de su saldo a favor. ` : '';
  function pintar() {
    const { lineas, s } = cuenta(), c = cli.actual();
    renglones.replaceChildren(...lineas.map(l => renglon(l, () => quitar(l.piezaId))), sumas(s));
    cajaPaga.hidden = metodo !== 'efectivo'; cajaDiv.hidden = metodo !== 'dividido';
    const paga = monto(iPaga), dif = s.totalCent - Object.values(iDiv).reduce((a, i) => a + (monto(i) || 0), 0);
    cajaFavor.hidden = !(c && metodo === 'efectivo' && paga > s.totalCent);
    const queda = c && s.totalCent - Object.values(pagosDe(s)).reduce((a, b) => a + b, 0);
    extra.textContent = metodo === 'cuenta' ? (c ? `${usa(c, queda)}Después de esta venta ${Clientas.textoSaldo(c.saldoCent + queda)}.` : 'Elige arriba a la clienta.')
      : metodo === 'efectivo' && paga > 0 ? (paga < s.totalCent ? `Faltan ${pesos(s.totalCent - paga)}` : queda < 0 ? `Sin cambio: ${pesos(-queda)} quedan a su favor` : `Cambio: ${pesos(paga - s.totalCent)}`)
      : metodo === 'dividido' ? (!dif ? 'Completo' : dif < 0 ? `Sobran ${pesos(-dif)}` : c ? `${usa(c, dif)}${pesos(dif)} a su cuenta: ${Clientas.textoSaldo(c.saldoCent + dif)}` : `Faltan ${pesos(dif)}. Para dejarlo a cuenta, elige a la clienta.`) : '';
    btn.replaceChildren(icono('check'), rotulo(s));
  }
  const pintarPct = () => gPct.replaceChildren(...[[false, '$', 'Pesos'], [true, '%', 'Porcentaje']].map(([v, t, n]) => h('button', { type: 'button', class: 'segmento',
    'aria-pressed': String(enPct === v), 'aria-label': n, onclick: () => { enPct = v; pintarPct(); pintar(); } }, t)));
  const pintarMet = () => gMet.replaceChildren(...Object.entries({ ...METODOS, dividido: 'Dividir', cuenta: 'A cuenta' }).map(([k, t]) => h('button', { type: 'button', class: 'opcion',
    'aria-pressed': String(metodo === k), onclick: () => { metodo = k; pintarMet(); pintar(); } }, icono(ICO_PAGO[k]), t)));

  const form = h('form', { id: 'f-cobro', class: 'form-producto', novalidate: true, onsubmit: e => { e.preventDefault(); guardar(); } },
    renglones, cli.campo,
    h('div', { class: 'campo' }, h('label', { for: 'x-desc' }, 'Descuento (opcional)'), h('div', { class: 'en-linea' }, iDesc, gPct)),
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta', id: 'x-met' }, 'Forma de pago'), gMet),
    cajaPaga, cajaFavor, cajaDiv, extra,
    campo('x-canal', '¿Por dónde se vendió?', canal));
  pintarPct(); pintarMet(); pintar();

  async function guardar() {
    if (ocupado) return;
    const { lineas, d, s, sub } = cuenta(), paga = monto(iPaga), c = cli.actual();
    const div = Object.fromEntries(Object.entries(iDiv).map(([k, i]) => [k, monto(i)]));
    const sumaDiv = Object.values(div).reduce((a, b) => a + (b || 0), 0);
    if (!lineas.length) return hoja.cerrar();
    // Si mientras tanto cambió el precio o se fue una pieza, se enseña la cuenta nueva antes de cobrar.
    if (btn.textContent !== rotulo(s)) { pintar(); return avisar('La cuenta cambió. Revísala y vuelve a cobrar.', true); }
    if (!revisarCampos(form, [
      [cli.input, metodo === 'cuenta' && !c ? 'Elige a la clienta o agrégala para dejarlo a cuenta.' : cli.input.value.trim() && !c ? 'Elígela de la lista o agrégala; o deja el campo vacío.' : ''],
      [iDesc, d == null ? (enPct ? 'Escribe un porcentaje del 1 al 99.' : 'Revisa el descuento: solo números.') : d >= sub ? 'El descuento debe ser menor que la venta.' : ''],
      ...(metodo === 'efectivo' ? [[iPaga, paga == null ? 'Revisa la cantidad: solo números.' : iPaga.value.trim() && paga < s.totalCent ? `No alcanza: son ${pesos(s.totalCent)}.` : '']] : []),
      ...(metodo === 'dividido' ? Object.keys(METODOS).map((k, n) => [iDiv[k], div[k] == null ? 'Revisa la cantidad: solo números.'
        : !n && (sumaDiv > s.totalCent || (!c && sumaDiv < s.totalCent)) ? `Los pagos deben sumar ${pesos(s.totalCent)}.` : '']) : []),
    ])) return;
    // Lo que se cobra queda fijo desde aquí: mientras contesta el servidor la hoja no se puede mover.
    const pagos = pagosDe(s), cambio = metodo === 'efectivo' && paga > s.totalCent && pagos.efectivo === s.totalCent ? paga - s.totalCent : 0, porDonde = canal.value;
    ocupado = btn.disabled = form.inert = true;
    try {
      const caja = await cajaLista(lineas);
      if (!caja) { if (lineasCarro().length) pintar(); else hoja.cerrar(); return; }
      if (!hoja.muestra(form)) return avisar('No se cobró: cerraste la hoja antes de terminar.', true);
      const numero = siguienteFolio(caja, P.lista());
      const { id, ops } = opsVenta({ caja, numero, lineas: lineas.map(({ p, ...l }) => l), descuentoCent: d, pagos,
        canal: porDonde, dia: diaDe(), ahora: ctx.store.ahora(), clienteId: c?.id || null, mas: ctx.store.mas });
      const v = { id, ...ops[0].data }, debe = v.totalCent - v.pagadoCent;
      carro = [];
      P.guardarConPendiente(ctx.store, ops, { tipo: 'Venta', texto: `Venta ${folioCorto(id)} · ${piezasTxt(lineas.length)} · ${pesos(s.totalCent)}` });
      if (rehacer) { P.confirmar(rehacer.clave); rehacer = null; }   // hasta aquí se quita el aviso: la venta nueva ya quedó anotada
      ctx.pintar();
      hoja.abrir('Venta guardada', [vacio('circle-check-big', `Folio ${folioCorto(id)}`, `${piezasTxt(lineas.length)} · ${pesos(s.totalCent)}`,
        cambio > 0 && h('p', { class: 'cambio' }, `Cambio: ${pesos(cambio)}`),
        acreditado(v.lineas).length > 1 && h('div', { 'aria-live': 'polite' }, h('p', { class: 'rotulo-chico' }, 'Se acreditó a cada socio:'),
          acreditado(v.lineas).map(([n, c]) => h('p', null, `${n}: ${pesos(c)}`))),
        debe !== 0 && h('p', null, `${c.nombre} ${Clientas.textoSaldo(c.saldoCent + debe)}.`),
        botonesTicket(v, c?.tel, debe ? c.saldoCent + debe : null),
        !navigator.onLine && h('p', null, 'Sin conexión: se sube sola cuando vuelva el internet.'))],
      [h('button', { type: 'button', class: 'btn btn--primario', onclick: hoja.cerrar }, 'Listo')]);
    } catch (e) { console.warn(e); avisar(e.message || 'No se pudo cobrar. Intenta otra vez.', true); }
    finally { ocupado = btn.disabled = form.inert = false; }
  }
  hoja.abrir('Cobrar', [form], [btn]);
}

// Con internet pregunta al servidor si las piezas siguen disponibles y si la caja sigue en este celular. Sin internet (o si tarda)
// usa lo que hay en el celular: si alguien ganó la pieza, las reglas rechazan el paquete completo y sale el aviso rojo. null = no cobrar.
async function cajaLista(lineas) {
  const local = Caja.miCaja();
  if (!local) { avisar('Este celular ya no tiene caja.', true); return null; }
  if (!local.turnoId) { avisar('Primero abre la caja.', true); return null; }
  if (!navigator.onLine) return local;
  const r = await Promise.race([
    Promise.all([ctx.store.getServidor('cajas', local.id), ...lineas.map(l => ctx.store.getServidor('piezas', l.piezaId))]),
    new Promise(ok => setTimeout(ok, 4000, null)),
  ]).catch(() => null);
  if (!r) return local;
  const [srv, ...piezas] = r;
  if (srv?.dispositivo !== local.dispositivo) { avisar('Esta caja ya está en otro celular.', true); return null; }
  if (srv.turnoId !== local.turnoId && !P.lista().length) { avisar('La caja se cerró o cambió de turno. Revisa y vuelve a cobrar.', true); return null; }
  const malas = lineas.filter((l, i) => piezas[i]?.estado !== 'disponible');
  if (malas.length) {
    carro = carro.filter(id => !malas.some(m => m.piezaId === id)); ctx.pintar();
    avisar(`${malas[0].desc} talla ${malas[0].talla} ya se vendió o se apartó.`, true); return null;
  }
  return { ...local, ultimo: Math.max(local.ultimo, srv.ultimo) };
}

// ===== Lista de ventas =====
const ESTADO = { pagada: ['chip--ok', 'Pagada'], credito: ['chip--info', 'A cuenta'], cancelada: ['chip--error', 'Cancelada'], anulada: ['chip--aviso', 'Anulada'] };
const chip = e => h('span', { class: 'chip ' + (ESTADO[e]?.[0] || '') }, ESTADO[e]?.[1] || e);
export function lista() {
  const l = [...(S?.ventas || [])].sort((a, b) => milis(b.creado) - milis(a.creado));
  if (S.mes !== 'listo') return [h('p', { class: 'tenue', role: 'status' }, 'Cargando ventas…')];
  if (!l.length) return [vacio('receipt-text', 'Aún no hay ventas', 'Aquí aparecen las ventas de este mes.')];
  const grupos = new Map();
  for (const v of l) { if (!grupos.has(v.dia)) grupos.set(v.dia, []); grupos.get(v.dia).push(v); }
  const faltan = huecos(l, P.lista());
  return [faltan.length > 0 && h('div', { class: 'aviso aviso--aviso aviso-red' }, icono('triangle-alert'), h('div', null, h('b', null, 'Folios sin venta'),
    h('p', null, `${faltan.map(folioCorto).join(', ')}. Son ventas que no se guardaron.`),
    ctx.esAdmin() && h('button', { type: 'button', class: 'btn btn--secundario boton-espacio', onclick: ev => anularHuecos(faltan, ev.currentTarget) }, 'Anular'))),
  ...[...grupos].flatMap(([dia, vs]) => [
    h('div', { class: 'dia-ventas' }, h('p', { class: 'rotulo' }, dia === diaDe() ? 'Hoy' : new Date(dia + 'T12:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })),
      h('span', { class: 'dinero' }, pesos(vs.reduce((a, v) => a + (vale(v) ? v.totalCent : 0), 0)))),
    h('section', { class: 'tarjeta tarjeta--lista' }, vs.map(v => h('button', { type: 'button', class: 'fila fila--caja', onclick: () => detalle(v) },
      h('div', { class: 'fila-texto' }, h('b', null, `${folioCorto(v.id)} · ${v.lineas.length ? v.lineas[0].desc + (v.lineas.length > 1 ? ` y ${v.lineas.length - 1} más` : '') : 'Folio sin venta'}`),
        h('span', null, `${hora(v.creado)} · ${v.clienteId ? Clientas.nombre(v.clienteId) : CANALES[v.canal] || v.canal}`)),
      h('div', { class: 'fila-dato' }, h('span', { class: 'dinero' }, pesos(v.totalCent)), v.estado !== 'pagada' && chip(v.estado))))),
  ])];
}
function anularHuecos(ids, btn) {
  if (ctx.necesitaRed() || !confirm(`¿Anular ${ids.map(folioCorto).join(', ')}?\nQuedan en cero. Antes revisa que ningún celular tenga ventas “sin subir”.`)) return;
  btn.disabled = true;
  ids.forEach(anular);
}
const anular = id => P.guardarConPendiente(ctx.store, opsAnulada({ id, uid: ctx.store.uid(), dia: diaDe(), ahora: ctx.store.ahora() }), { tipo: 'Folio anulado', texto: `Folio ${folioCorto(id)} anulado` });

// Renglones legibles de una venta que no se subió: qué piezas, cuánto y cómo pagaron.
export function datosPendiente(p) {
  const v = p.ops?.find(o => o.c === 'ventas')?.data;
  return [v?.clienteId && `Clienta: ${Clientas.nombre(v.clienteId)}`, ...(v?.lineas || []).map(l => `${l.desc} · Talla ${l.talla} · ${pesos(l.finalCent)}`),
    ...Object.entries(v?.pagos || {}).map(([k, c]) => `Pagó ${pesos(c)} en ${(METODOS[k] || k).toLowerCase()}`), v?.totalCent > v?.pagadoCent && `A cuenta: ${pesos(v.totalCent - v.pagadoCent)}`].filter(Boolean);
}
export function detalle(v) {
  const admin = ctx.esAdmin(), debe = v.totalCent - v.pagadoCent, conCosto = v.lineas.length > 0 && v.lineas.every(l => l.costoCent > 0);
  const dato = (k, x) => h('div', null, h('dt', null, k), h('dd', null, x));
  hoja.abrir(`Venta ${folioCorto(v.id)}`, [
    h('p', { class: 'estado-venta' }, chip(v.estado), h('span', { class: 'tenue' }, hora(v.creado))),
    v.cancelacion && h('div', { class: 'aviso aviso--error aviso-red' }, icono('ban'), h('p', null, 'Motivo: ' + v.cancelacion.motivo)),
    v.lineas.length > 0 && h('div', { class: 'ticket' }, v.lineas.map(l => renglon({ ...l, p: Inv.producto(l.productoId) })), sumas(v)),
    vale(v) && botonesTicket(v, v.clienteId && Clientas.clienta(v.clienteId)?.tel),
    h('p', { class: 'rotulo rotulo--espacio' }, 'Datos'),
    h('dl', { class: 'datos' }, v.clienteId && dato('Clienta', Clientas.nombre(v.clienteId)), Object.entries(v.pagos || {}).map(([k, c]) => dato(METODOS[k] || k, pesos(c))),
      debe !== 0 && dato(debe > 0 ? 'Quedó a cuenta' : 'Dejó a su favor', pesos(Math.abs(debe))), dato('Se vendió por', CANALES[v.canal] || v.canal),
      admin && vale(v) && dato('Ganancia', conCosto ? pesos(v.totalCent - v.costoCent) : 'Falta el costo')),
    admin && vale(v) && cancelar(v),
  ]);
}
function cancelar(v) {
  const i = h('input', { id: 'x-motivo', maxlength: 120, autocomplete: 'off', placeholder: 'Ej. No le quedó la talla' });
  const btn = h('button', { type: 'submit', class: 'btn btn--peligro btn--bloque boton-espacio' }, icono('ban'), v.pagadoCent ? 'Cancelar venta y devolver' : 'Cancelar venta');
  const form = h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    const motivo = i.value.trim();
    if (btn.disabled || !revisarCampos(form, [[i, motivo.length >= 3 ? '' : 'Escribe por qué se cancela.']]) || ctx.necesitaRed()) return;
    if (P.lista().some(p => p.c === 'ventas' && p.id === v.id)) return avisar('Esta venta todavía se está subiendo. Espera un momento.', true);
    const turnoId = Caja.miCaja()?.turnoId;
    if (!turnoId) return avisar('Primero abre tu caja: la devolución se anota en el turno de hoy.', true);
    const devuelve = Object.entries(v.pagos).map(([k, c]) => `${pesos(c)} (${METODOS[k]})`).join(' y '), debe = v.totalCent - v.pagadoCent;
    const cuenta = debe > 0 ? `\nSe quitan ${pesos(debe)} de la cuenta de ${Clientas.nombre(v.clienteId)}; si ya los abonó, quedan a su favor.` : debe < 0 ? `\nSe quitan los ${pesos(-debe)} que dejó a su favor.` : '';
    if (!confirm(`¿Cancelar la venta ${folioCorto(v.id)}?${devuelve && `\nDevuelve ${devuelve}.`}${cuenta}\nLas piezas regresan al inventario.\nEsto no se puede deshacer.`)) return;
    btn.disabled = true;
    try {
      await ctx.store.transaccion(async tx => {
        const actual = await tx.get('ventas', v.id), piezas = [];
        if (!actual || !vale(actual)) throw new Error('Esta venta ya estaba cancelada.');
        for (const l of actual.lineas) piezas.push(await tx.get('piezas', l.piezaId));
        if (piezas.some(x => x?.estado !== 'vendida' || x.ventaId !== v.id)) throw new Error('Una pieza de esta venta ya cambió. Avisa a la agencia.');
        opsCancelar({ venta: actual, motivo, uid: ctx.store.uid(), turnoId, dia: diaDe(), ahora: ctx.store.ahora(), mas: ctx.store.mas }).forEach(o => tx.escribir(o));
      });
      hoja.cerrar(); avisar('Venta cancelada. Las piezas ya están en el inventario.');
    } catch (er) { console.warn(er); avisar(er.message || 'No se pudo cancelar. Intenta otra vez.', true); btn.disabled = false; }
  } }, h('div', { class: 'campo' }, h('label', { for: 'x-motivo' }, '¿Por qué se cancela?'), i, h('span', { class: 'ayuda' }, 'No escribas nombres ni teléfonos.')), btn);
  return h('details', { class: 'tecnico' }, h('summary', null, 'Cancelar esta venta'), form);
}

// ===== Venta que el servidor no aceptó (pantalla Sin subir) =====
// El admin anula su folio si ya quedó saltado (si no, lo usa la siguiente venta). Con "Cobrar otra vez" las piezas disponibles pasan al carrito.
export async function resolver(p, otraVez, btn) {
  if (ctx.necesitaRed()) return;
  if (!otraVez && !confirm(`¿Anular el folio ${folioCorto(p.id)}?\nEsa venta NO quedó guardada: si ya te pagaron, devuelve el dinero.`)) return;
  btn.disabled = true;
  try {
    const [d, caja] = await Promise.all([ctx.store.getServidor('ventas', p.id), ctx.store.getServidor('cajas', p.id[0])]);
    if (d && d.opId === p.opId) { P.confirmar(p.clave); return avisar('Esa venta sí se había guardado.'); }
    const ids = (p.ops || []).filter(o => o.c === 'piezas').map(o => o.id);
    if (!otraVez) {
      if (!d && Number(p.id.slice(2)) <= caja.ultimo) anular(p.id);
      P.confirmar(p.clave);
      return avisar('Listo, el aviso se quitó.');
    }
    // El aviso sigue hasta cobrar de nuevo; el folio viejo queda a la vista en Ventas (“Folios sin venta”).
    rehacer = p; carro = ids.filter(id => Inv.piezaViva(id)?.estado === 'disponible');
    ctx.ir('vender');
    if (!carro.length) avisar('Esas piezas ya no están disponibles. Elige otra o devuelve el dinero.', true);
  } catch (e) { console.warn(e); avisar('No se pudo. Revisa tu internet e intenta otra vez.', true); }
  finally { btn.disabled = false; }
}
