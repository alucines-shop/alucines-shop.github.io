// Inventario (T4): productos con sus piezas por talla, alta manual, editar, papelera y quitar piezas (admin).
// Cada pieza física es un documento en piezas/ con su estado; las tallas del mosaico se cuentan de las piezas vivas.
// Todo lo que entra o sale deja su renglón en movimientos/ (kardex, solo se agrega).
import { h, avisar, revisarCampos, hoja } from './ui.js';
import { icono } from './iconos.js';
import { pesos, aCent } from './dinero.js';
import { diaDe } from './fechas.js';
import * as P from './pendientes.js';
import { fotoMini, esFotoMini } from './fotos.js';

export const TIPOS = {
  tenis: { n: 'Tenis', ico: 'footprints', tallas: ['22', '22.5', '23', '23.5', '24', '24.5', '25', '25.5', '26', '26.5', '27', '27.5', '28', '28.5', '29', '30'] },
  ropa: { n: 'Ropa', ico: 'shirt', tallas: ['XCH', 'CH', 'M', 'G', 'XL', 'XXL'] },
  pantalon: { n: 'Pantalón', ico: 'ruler', tallas: ['26', '28', '29', '30', '31', '32', '33', '34', '36', '38', '40'] },
  bolsa: { n: 'Bolsas', u: 'Bolsa', ico: 'handbag', tallas: ['Única'] },
  gorra: { n: 'Gorras', u: 'Gorra', ico: 'crown', tallas: ['Única'] },
  accesorio: { n: 'Accesorios', u: 'Accesorio', ico: 'glasses', tallas: ['Única'] },
  perfume: { n: 'Perfumes', u: 'Perfume', ico: 'spray-can', tallas: ['30 ml', '50 ml', '100 ml', '200 ml'] },
};
const VIVAS = ['disponible', 'apartada', 'publicada_ml', 'publicada_amazon', 'en_full', 'en_fba'];
const MAX_CENT = 99999999;   // $999,999.99: más es un error de dedo
const MAX_PIEZAS = 120;   // por guardada: pieza + movimiento = 2 operaciones; todo debe caber en UN paquete (400) para que sea todo o nada

let ctx;   // { store, esAdmin, pintar, necesitaRed }
const S = { productos: [], piezas: [] };
const ver = { seg: 'disp', tipo: '', q: '' };

export function escuchar(c) {
  ctx = c; S.productos = []; S.piezas = [];
  const err = e => console.warn(e);
  ctx.store.listen('productos', null, l => { S.productos = l; ctx.pintar(); }, err);
  ctx.store.listen('piezas', { donde: [['estado', 'in', VIVAS]] }, l => { S.piezas = l; ctx.pintar(); }, err);
}

const sinAcentos = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ordenTalla = (tipo, a, b) => {
  const l = TIPOS[tipo]?.tallas || [], i = l.indexOf(a), j = l.indexOf(b);
  return (i < 0) - (j < 0) || i - j || a.localeCompare(b, 'es', { numeric: true });
};
// Map talla → { disp, apart, publ, piezas[] } de un producto. Map y no {}: una talla escrita como "constructor" no rompe nada.
export function tallasDe(p) {
  const r = new Map();
  for (const x of S.piezas) if (x.productoId === p.id) {
    const k = String(x.talla);
    if (!r.has(k)) r.set(k, { disp: 0, apart: 0, publ: 0, piezas: [] });
    const t = r.get(k);
    t.piezas.push(x);
    if (x.estado === 'disponible') t.disp++; else if (x.estado === 'apartada') t.apart++; else t.publ++;
  }
  return new Map([...r].sort(([a], [b]) => ordenTalla(p.tipo, a, b)));
}
// Para Vender: productos activos, pieza o producto por id, y búsqueda por texto (también por código de pieza).
export const activos = () => S.productos.filter(p => p.activo !== false)
  .sort((a, b) => String(a.marca).localeCompare(String(b.marca), 'es') || String(a.modelo).localeCompare(String(b.modelo), 'es'));
export const piezaViva = id => S.piezas.find(x => x.id === id);
// [{ x: pieza, p: producto }] de lo que está en la tienda, en el orden del inventario (para etiquetas y conteo).
export const piezasEnTienda = (conApartadas = false) => activos().flatMap(p => [...tallasDe(p).values()].flatMap(t => t.piezas)
  .filter(x => x.estado === 'disponible' || (conApartadas && x.estado === 'apartada')).map(x => ({ x, p })));
export const porCodigo = codigo => piezasEnTienda(true).filter(({ x }) => x.codigo === codigo);
export const producto = id => S.productos.find(p => p.id === id);
export function coincide(p, texto) {
  const q = sinAcentos(texto).trim();
  return !q || sinAcentos([p.marca, p.modelo, p.color, TIPOS[p.tipo]?.n, ...[...tallasDe(p)].flatMap(([t, n]) => [t, ...n.piezas.map(x => x.codigo)])].join(' ')).includes(q);
}
const disponibles = p => S.piezas.filter(x => x.productoId === p.id && x.estado === 'disponible').length;
export const existencias = () => { const act = new Set(S.productos.filter(p => p.activo !== false).map(p => p.id));
  return S.piezas.filter(x => x.estado === 'disponible' && act.has(x.productoId)).length; };

function chipsTallas(p, grandes) {
  const c = h('div', { class: 'tallas' + (grandes ? ' tallas--grandes' : '') });
  for (const [t, n] of tallasDe(p)) {
    const [cl, que, k] = n.disp ? ['talla--disp', 'disponible', n.disp] : n.apart ? ['talla--apartada', 'apartada', n.apart] : ['talla--publicada', 'en Mercado Libre o Amazon', n.publ];
    c.append(h('span', { class: 'talla ' + cl, title: `Talla ${t}: ${k} ${que}` }, k > 1 ? `${t} ×${k}` : t));
  }
  return c;
}
export function vitrina(p, alt = '') {
  return h('div', { class: 'vitrina' + (esFotoMini(p.fotoMini) ? '' : ' vitrina--sin-foto') },
    esFotoMini(p.fotoMini) ? h('img', { src: p.fotoMini, alt, loading: 'lazy' }) : icono(TIPOS[p.tipo]?.ico || 'package'));
}
export function mosaico(p, alTocar = () => abrirProducto(p)) {
  return h('button', { type: 'button', class: 'mosaico', 'aria-label': `${p.marca} ${p.modelo}, ${pesos(p.precioCent)}`, onclick: alTocar },
    vitrina(p),
    h('div', { class: 'mosaico-cuerpo' },
      h('span', { class: 'mosaico-marca' }, p.marca),
      h('span', { class: 'mosaico-nombre' }, [p.modelo, p.color].filter(Boolean).join(' · ')),
      h('div', { class: 'mosaico-dato' }, h('span', { class: 'dinero' }, pesos(p.precioCent))),
      chipsTallas(p)));
}

// ===== Pantalla Inventario =====
export function vista() {
  const todos = activos();
  const conDisp = new Set(S.piezas.filter(x => x.estado === 'disponible').map(x => x.productoId));
  const disp = todos.filter(p => conDisp.has(p.id)), agot = todos.filter(p => !conDisp.has(p.id));
  const caja = h('div', { class: 'mosaicos mosaicos--anchos' });
  function llenar() {
    const l = (ver.seg === 'disp' ? disp : agot).filter(p => (!ver.tipo || p.tipo === ver.tipo) && coincide(p, ver.q));
    caja.replaceChildren(...l.map(p => mosaico(p)));
    if (!l.length) caja.append(h('div', { class: 'vacio vacio--ancho' }, h('div', { class: 'vacio-ilustracion' }, icono('package-open')),
      h('h3', null, !todos.length ? 'Aún no hay piezas' : ver.seg === 'agot' && !agot.length ? 'Nada agotado' : 'No hay nada así'),
      h('p', null, !todos.length ? 'Toca “Agregar” para dar de alta tu primer producto con sus tallas.'
        : ver.seg === 'agot' && !agot.length ? 'Todos tus productos tienen piezas disponibles.' : 'Prueba con otra palabra o quita el filtro.')));
  }
  const seg = (k, txt, n) => h('button', { type: 'button', class: 'segmento', 'aria-pressed': String(ver.seg === k), onclick: () => { ver.seg = k; ctx.pintar(); } },
    txt, h('span', { class: 'cuenta' }, String(n)));
  const filtro = (k, txt) => h('button', { type: 'button', class: 'filtro', 'aria-pressed': String(ver.tipo === k), onclick: () => { ver.tipo = k; ctx.pintar(); } }, txt);
  const buscar = h('input', { class: 'entrada', type: 'search', placeholder: 'Marca, modelo o talla', value: ver.q, oninput: e => { ver.q = e.target.value; llenar(); } });
  llenar();
  return [
    h('div', { class: 'encabezado' },
      h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Mostrar' }, seg('disp', 'Disponibles', disp.length), seg('agot', 'Agotados', agot.length)),
      h('button', { type: 'button', class: 'btn btn--primario', onclick: () => formulario(null) }, icono('plus'), 'Agregar')),
    h('div', { class: 'barra-busqueda' },
      h('label', { class: 'buscador' }, h('span', { class: 'solo-lector' }, 'Buscar en inventario'), icono('search'), buscar),
      h('div', { class: 'filtros', role: 'group', 'aria-label': 'Tipo' }, filtro('', 'Todo'), Object.entries(TIPOS).map(([k, t]) => filtro(k, t.n)))),
    h('div', { class: 'leyenda leyenda--inv', 'aria-label': 'Qué significa cada color' },
      h('span', null, h('i', { class: 'l-disp' }), 'Disponible'), h('span', null, h('i', { class: 'l-apar' }), 'Apartada'),
      h('span', null, h('i', { class: 'l-pub' }), 'En Mercado Libre / Amazon')),
    caja,
  ];
}

// ===== Hoja de un producto =====
function abrirProducto(p) {
  const tallas = tallasDe(p), piezas = [...tallas.values()].flatMap(t => t.piezas);
  const admin = ctx.esAdmin();
  const conCosto = piezas.filter(x => x.costoCent > 0);
  const costo = conCosto.length ? Math.round(conCosto.reduce((a, x) => a + x.costoCent, 0) / conCosto.length) : null;
  const dato = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v));
  hoja.abrir('Producto', [
    vitrina(p, `${p.marca} ${p.modelo}`),
    h('div', { class: 'hoja-precio' },
      h('div', null, h('div', { class: 'mosaico-marca' }, p.marca), h('div', null, [p.modelo, p.color].filter(Boolean).join(' · '))),
      h('span', { class: 'dinero dinero--medio' }, pesos(p.precioCent))),
    h('p', { class: 'rotulo' }, 'Tallas'),
    piezas.length ? chipsTallas(p, true) : h('p', { class: 'tenue' }, 'Sin piezas. Edítalo para agregar.'),
    h('p', { class: 'rotulo rotulo--espacio' }, 'Datos'),
    h('dl', { class: 'datos' },
      dato('Tipo', TIPOS[p.tipo]?.u || TIPOS[p.tipo]?.n || p.tipo),
      dato('Disponibles', String(disponibles(p))),
      admin && dato('Costo por pieza', costo == null ? 'Sin capturar' : (conCosto.length < piezas.length ? 'Promedio ' : '') + pesos(costo)),
      admin && dato('Ganancia por pieza', costo == null ? '—' : pesos(p.precioCent - costo))),
    admin && piezas.some(x => x.estado === 'disponible') && quitarPieza(p, tallas),
  ], [
    disponibles(p) > 0 && h('button', { type: 'button', class: 'btn btn--secundario', onclick: () => ctx.verEtiquetas(p) }, icono('tag'), 'Etiquetas'),
    admin && h('button', { type: 'button', class: 'btn btn--peligro', onclick: () => aPapelera(p) }, icono('trash-2'), 'Papelera'),
    h('button', { type: 'button', class: 'btn btn--secundario', onclick: () => formulario(p) }, icono('pencil'), 'Editar'),
  ]);
}

// Admin, con internet: quitar UNA pieza disponible de una talla. Se revisa en el servidor que siga disponible.
function quitarPieza(p, tallas) {
  const id = 'q-' + Math.random().toString(36).slice(2, 8);
  const talla = h('select', { id: id + '-t' }, [...tallas].filter(([, n]) => n.disp).map(([t, n]) => h('option', { value: t }, `${t} (${n.disp} disponible${n.disp > 1 ? 's' : ''})`)));
  const motivo = h('select', { id: id + '-m' },
    h('option', { value: 'error' }, 'Me equivoqué al capturarla (se borra)'),
    h('option', { value: 'danada' }, 'Está dañada'),
    h('option', { value: 'perdida' }, 'Se perdió'));
  return h('details', { class: 'tecnico' }, h('summary', null, 'Quitar una pieza'),
    h('div', { class: 'campo' }, h('label', { for: talla.id }, 'Talla'), talla),
    h('div', { class: 'campo' }, h('label', { for: motivo.id }, 'Por qué'), motivo),
    h('button', { type: 'button', class: 'btn btn--peligro btn--bloque boton-espacio', onclick: async ev => {
      const btn = ev.currentTarget;
      if (ctx.necesitaRed()) return;
      const pz = tallas.get(talla.value)?.piezas.find(x => x.estado === 'disponible');
      if (!pz) return;
      const m = motivo.value, texto = motivo.selectedOptions[0].textContent;
      if (!confirm(`¿Quitar 1 pieza talla ${pz.talla} de ${p.marca} ${p.modelo}?\nMotivo: ${texto}`)) return;
      btn.disabled = true;
      try {
        await ctx.store.transaccion(async tx => {
          const actual = await tx.get('piezas', pz.id);
          if (!actual || actual.estado !== 'disponible') throw Object.assign(new Error('Esa pieza ya no está disponible.'), { code: 'cambio' });
          tx.escribir(m === 'error' ? { t: 'del', c: 'piezas', id: pz.id }
            : { t: 'update', c: 'piezas', id: pz.id, data: { estado: m, fechaSalida: ctx.store.ahora() } });
          // El kardex no se cambia y la pieza puede dejar de existir: el movimiento guarda copia de sus datos.
          tx.escribir({ t: 'set', c: 'movimientos', id: null, data: { tipo: 'ajuste', cant: -1, piezaId: pz.id, productoId: p.id, talla: pz.talla,
            codigo: actual.codigo || '', costoCent: actual.costoCent || 0, motivo: texto, dia: diaDe() } });
          tx.escribir({ t: 'set', c: 'bitacora', id: null, data: { accion: 'quitar_pieza', detalle: `${p.marca} ${p.modelo} · talla ${pz.talla} · ${texto}`.slice(0, 200), fecha: ctx.store.ahora() } });
        });
        hoja.cerrar(); avisar('Pieza quitada del inventario.');
      } catch (e) { console.warn(e); avisar(e.message || 'No se pudo quitar. Intenta otra vez.', true); btn.disabled = false; }
    } }, icono('package-x'), 'Quitar 1 pieza'));
}

function aPapelera(p) {
  const n = disponibles(p), ocupadas = S.piezas.filter(x => x.productoId === p.id && x.estado !== 'disponible').length;
  if (ocupadas) return alert(`No se puede: ${ocupadas === 1 ? 'tiene 1 pieza apartada o publicada' : `tiene ${ocupadas} piezas apartadas o publicadas`} en Mercado Libre o Amazon. Primero libéralas.`);
  if (!confirm(`¿Mandar ${p.marca} ${p.modelo} a la papelera?${n === 1 ? '\nSu única pieza disponible deja de verse en el inventario.' : n ? `\nSus ${n} piezas disponibles dejan de verse en el inventario.` : ''}\nSe puede recuperar desde Más → Papelera.`)) return;
  const cambiar = activo => ctx.store.commit([{ t: 'update', c: 'productos', id: p.id, data: { activo } }])
    .catch(e => { console.warn(e); avisar('No se pudo guardar el cambio. Intenta otra vez.', true); });
  cambiar(false); hoja.cerrar();
  avisar('Mandado a la papelera.', false, () => cambiar(true));
}

// ===== Papelera (admin) =====
export function papelera() {
  const l = S.productos.filter(p => p.activo === false);
  if (!l.length) return [h('div', { class: 'vacio' }, h('div', { class: 'vacio-ilustracion' }, icono('trash-2')), h('h3', null, 'La papelera está vacía'),
    h('p', null, 'Lo que mandes a la papelera desde el inventario aparece aquí y se puede recuperar.'))];
  return [h('section', { class: 'tarjeta' }, l.map(p => h('div', { class: 'fila' },
    h('div', { class: 'fila-texto' }, h('b', null, `${p.marca} ${p.modelo}`), h('span', null, `${TIPOS[p.tipo]?.n || ''} · ${pesos(p.precioCent)}`)),
    h('div', { class: 'fila-acciones' }, h('button', { type: 'button', class: 'btn btn--secundario btn--chico', onclick: () => {
      ctx.store.commit([{ t: 'update', c: 'productos', id: p.id, data: { activo: true } }]).catch(e => { console.warn(e); avisar('No se pudo recuperar.', true); });
      avisar('Recuperado: ya se ve en el inventario.');
    } }, icono('refresh-cw'), 'Recuperar')))))];
}

// ===== Agregar / editar =====
function formulario(p) {
  const nuevo = !p, admin = ctx.esAdmin();
  let tipo = p?.tipo || '', foto = esFotoMini(p?.fotoMini) ? p.fotoMini : null;
  const cant = Object.create(null);   // talla → cuántas piezas nuevas (sin prototipo: "constructor" es una talla más)
  const campo = (id, txt, input, ayuda) => h('div', { class: 'campo' }, h('label', { for: id }, txt), input, ayuda && h('span', { class: 'ayuda' }, ayuda));
  const marcas = [...new Set(S.productos.map(x => x.marca).filter(Boolean))].sort();
  const iMarca = h('input', { id: 'p-marca', maxlength: 40, autocomplete: 'off', list: 'p-marcas', value: p?.marca || '' });
  const iModelo = h('input', { id: 'p-modelo', maxlength: 80, autocomplete: 'off', value: p?.modelo || '', placeholder: 'Ej. Tenis Possession' });
  const iColor = h('input', { id: 'p-color', maxlength: 40, autocomplete: 'off', value: p?.color || '' });
  const iPrecio = h('input', { id: 'p-precio', inputmode: 'decimal', autocomplete: 'off', value: p ? String(p.precioCent / 100) : '' });
  const iCosto = h('input', { id: 'p-costo', inputmode: 'decimal', autocomplete: 'off' });
  const iOtra = h('input', { id: 'p-otra', maxlength: 12, autocomplete: 'off', placeholder: 'Ej. 31 o 75 ml' });

  // Tipo (botones de opción); al cambiarlo cambian las tallas sugeridas
  const gTipo = h('div', { class: 'opciones', role: 'group', 'aria-labelledby': 'p-tipo-et', id: 'p-tipo', tabindex: '-1' });
  const pintarTipos = () => gTipo.replaceChildren(...Object.entries(TIPOS).map(([k, t]) => h('button', { type: 'button', class: 'opcion', 'aria-pressed': String(tipo === k),
    onclick: () => { tipo = k; pintarTipos(); pintarTallas(); } }, icono(t.ico), t.u || t.n)));

  // Foto
  const prev = h('div', { class: 'foto-campo' });
  const iFoto = h('input', { type: 'file', accept: 'image/*', class: 'solo-lector', id: 'p-foto', tabindex: '-1', onchange: async () => {
    const f = iFoto.files[0]; iFoto.value = ''; if (!f) return;
    try { foto = await fotoMini(f); pintarFoto(); } catch (e) { avisar(e.code ? e.message : 'No se pudo leer la foto. Prueba con otra.', true); }
  } });
  const pintarFoto = () => prev.replaceChildren(
    foto ? h('div', { class: 'vitrina' }, h('img', { src: foto, alt: 'Foto elegida' })) : h('div', { class: 'vitrina vitrina--sin-foto' }, icono('camera')),
    h('div', { class: 'grupo-btns' },
      h('button', { type: 'button', class: 'btn btn--secundario', onclick: () => iFoto.click() }, icono('camera'), foto ? 'Cambiar foto' : 'Tomar o elegir foto'),
      foto && h('button', { type: 'button', class: 'btn btn--fantasma', onclick: () => { foto = null; pintarFoto(); } }, icono('x'), 'Quitar')));

  // Tallas: botones sugeridos + otra talla; cada talla elegida con − cantidad +
  const gSug = h('div', { class: 'tallas tallas--grandes' }), lista = h('div', { class: 'cantidades' });
  const total = () => Object.values(cant).reduce((a, b) => a + b, 0);
  const sumar = (t, d) => { cant[t] = Math.max(0, (cant[t] || 0) + d); if (!cant[t]) delete cant[t]; pintarTallas(); };
  function pintarTallas() {
    gSug.replaceChildren(...(TIPOS[tipo]?.tallas || []).map(t => h('button', { type: 'button', class: 'talla' + (cant[t] ? ' talla--disp' : ''), onclick: () => sumar(t, 1) }, t)));
    gSug.hidden = !tipo;
    iOtra.inputMode = ['tenis', 'pantalon'].includes(tipo) ? 'decimal' : 'text';
    lista.replaceChildren(...Object.keys(cant).sort((a, b) => ordenTalla(tipo, a, b)).map(t => h('div', { class: 'cantidad' },
      h('b', null, 'Talla ' + t),
      h('button', { type: 'button', class: 'btn-icono', 'aria-label': `Una menos de talla ${t}`, onclick: () => sumar(t, -1) }, icono('minus')),
      h('span', { class: 'cantidad-n', 'aria-live': 'polite' }, String(cant[t])),
      h('button', { type: 'button', class: 'btn-icono', 'aria-label': `Una más de talla ${t}`, onclick: () => sumar(t, 1) }, icono('plus')))));
    const n = total();
    lista.append(h('p', { class: 'tenue' }, n ? `${n} pieza${n > 1 ? 's' : ''} en total` : tipo ? 'Toca una talla para agregar una pieza.' : 'Primero elige el tipo.'));
  }
  const otra = () => { const t = iOtra.value.trim().replace(/\s+/g, ' '); if (t) { sumar(t, 1); iOtra.value = ''; } };
  iOtra.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); otra(); } });

  const form = h('form', { class: 'form-producto', novalidate: true, id: 'f-producto', onsubmit: e => { e.preventDefault(); guardar(); } },
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta', id: 'p-tipo-et' }, 'Tipo'), gTipo),
    campo('p-marca', 'Marca', iMarca), h('datalist', { id: 'p-marcas' }, marcas.map(m => h('option', { value: m }))),
    campo('p-modelo', 'Modelo o descripción', iModelo),
    campo('p-color', 'Color (si aplica)', iColor),
    campo('p-precio', 'Precio de venta', h('div', { class: 'entrada-con-prefijo' }, h('span', null, '$'), iPrecio)),
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta' }, 'Foto'), prev, iFoto),
    h('p', { class: 'rotulo rotulo--espacio' }, nuevo ? 'Piezas que tienes' : 'Agregar más piezas (opcional)'),
    gSug,
    h('div', { class: 'campo' }, h('label', { for: 'p-otra' }, 'Otra talla'), h('div', { class: 'en-linea' }, iOtra,
      h('button', { type: 'button', class: 'btn btn--secundario', onclick: otra }, icono('plus'), 'Agregar'))),
    lista,
    admin && campo('p-costo', 'Lo que te costó cada pieza (opcional)', h('div', { class: 'entrada-con-prefijo' }, h('span', null, '$'), iCosto),
      'Si viene de una compra en EE. UU., después se calcula solo.'));
  pintarTipos(); pintarFoto(); pintarTallas();

  function guardar() {
    const tope = c => c != null && c <= MAX_CENT ? c : null;   // centavos con tope; null = mal escrito o demasiado grande
    const precio = tope(aCent(iPrecio.value)), costo = iCosto.value.trim() ? tope(aCent(iCosto.value)) : 0, n = total();
    const ok = revisarCampos(form, [
      [gTipo, tipo ? '' : 'Elige el tipo.'],
      [iMarca, iMarca.value.trim() ? '' : 'Escribe la marca.'],
      [iModelo, iModelo.value.trim() ? '' : 'Escribe el modelo o una descripción corta.'],
      [iPrecio, !iPrecio.value.trim() ? 'Escribe el precio.' : !precio ? 'Revisa el precio: solo números (hasta $999,999.99), por ejemplo 1690 o 1690.50.' : ''],
      [iOtra, nuevo && !n ? 'Agrega al menos una pieza: toca su talla.' : n > MAX_PIEZAS ? `Máximo ${MAX_PIEZAS} piezas por vez.` : ''],
      ...(admin ? [[iCosto, costo == null ? 'Revisa el costo: solo números, hasta $999,999.99.' : '']] : []),
    ]);
    if (!ok) return;
    const { store } = ctx, dia = diaDe();
    const datos = { tipo, marca: iMarca.value.trim(), modelo: iModelo.value.trim(), color: iColor.value.trim(), precioCent: precio, fotoMini: esFotoMini(foto) ? foto : null };
    const pid = p?.id || store.newId('productos');
    const ops = [nuevo ? { t: 'set', c: 'productos', id: pid, data: { ...datos, activo: true, dia } } : { t: 'update', c: 'productos', id: pid, data: datos }];
    for (const [t, k] of Object.entries(cant)) for (let i = 0; i < k; i++) {
      const id = store.newId('piezas');
      // shortcut: código = últimas 6 letras del id (único y sirve sin internet), no consecutivo; T19 decide si las etiquetas lo piden consecutivo.
      ops.push({ t: 'set', c: 'piezas', id, data: { productoId: pid, codigo: 'AL-' + id.slice(-6).toUpperCase(), talla: t, color: datos.color,
        costoCent: costo || 0, estado: 'disponible', compraId: null, fechaEntrada: store.ahora(), dia } });
      ops.push({ t: 'set', c: 'movimientos', id: null, data: { tipo: 'entrada_compra', cant: 1, piezaId: id, productoId: pid, talla: t, compraId: null, motivo: 'Alta sin compra', dia } });
    }
    const texto = `${datos.marca} ${datos.modelo}`;
    if (n) P.guardarConPendiente(store, ops, { tipo: nuevo ? 'Alta de producto' : 'Más piezas', texto: `${texto} · ${n} pieza${n > 1 ? 's' : ''}` });
    else store.commit(ops).catch(e => { console.warn(e); avisar('No se pudo guardar el cambio. Intenta otra vez.', true); });
    hoja.cerrar();
    avisar(nuevo ? `Guardado: ${texto}` : n ? (n > 1 ? `Agregadas ${n} piezas` : 'Agregada 1 pieza') : 'Cambios guardados');
  }

  hoja.abrir(nuevo ? 'Agregar producto' : 'Editar producto', [form],
    [h('button', { type: 'submit', form: 'f-producto', class: 'btn btn--primario' }, icono('check'), nuevo ? 'Guardar' : 'Guardar cambios')]);
}
