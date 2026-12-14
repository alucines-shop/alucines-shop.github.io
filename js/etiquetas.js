// Etiquetas de 50×30 mm: logo, marca, modelo, talla, precio y QR con el código de la pieza (solo el código: lo demás lo busca la app).
import { h, avisar } from './ui.js';
import { icono } from './iconos.js';
import { pesos } from './dinero.js';
import { diaDe } from './fechas.js';
import { qr, cabeEnQr } from './qr.js';
import * as Inv from './inventario.js';
import { imprimir, compartirImagen, cargarLogo, aUnTono, lienzo, renglones } from './compartir.js';

const POR_HOJA = 32, MAX = POR_HOJA * 5;   // más imágenes juntas traban celulares sencillos
const ver = { cuando: 'hoy', papel: 'carta', pid: null };
let ctx;
export const escuchar = c => { ctx = c; elegir(null); };
export const elegir = p => { ver.cuando = p ? 'producto' : 'hoy'; ver.pid = p?.id || null; };   // null = por fecha

async function dibujar({ x: pieza, p }) {
  const logo = await cargarLogo(), [lz, x] = lienzo(600, 360), L = 320;   // 12 puntos por milímetro
  if (logo) { x.save(); x.beginPath(); x.arc(58, 54, 38, 0, 7); x.clip(); x.drawImage(logo, 20, 16, 76, 76); x.restore(); aUnTono(x, 20, 16, 76, 76); }
  const t = (font, texto, y, max = 1) => { x.font = font; renglones(x, texto, L, max).forEach((r, i) => x.fillText(r, 20, y + i * 29)); };
  x.font = '700 26px Outfit, sans-serif'; x.fillText('ALUCINES', 108, 28); x.fillText('SHOP', 108, 56);
  t('700 30px Inter, sans-serif', p.marca, 108);
  t('500 24px Inter, sans-serif', [p.modelo, p.color].filter(Boolean).join(' · '), 146, 2);
  t('700 34px Inter, sans-serif', `Talla ${pieza.talla}`, 222);
  t('800 50px Inter, sans-serif', pesos(p.precioCent).replace(/\.00$/, ''), 282);
  const k = 9, x0 = 375, y0 = 50;   // cuadritos de 0.75 mm con su margen blanco
  qr(pieza.codigo).forEach((r, i) => r.forEach((negro, j) => negro && x.fillRect(x0 + j * k, y0 + i * k, k, k)));
  x.font = '600 24px Inter, sans-serif'; x.textAlign = 'center'; x.fillText(pieza.codigo, x0 + 21 * k / 2, y0 + 21 * k + 20);
  return lz;
}
function piezas() {
  const desde = ver.cuando === 'hoy' ? diaDe() : ver.cuando === 'semana' ? diaDe(new Date(Date.now() - 6 * 864e5)) : '';
  return Inv.piezasEnTienda().filter(({ x, p }) => cabeEnQr(x.codigo) && (ver.cuando === 'producto' ? p.id === ver.pid : (x.dia || '') >= desde));
}
export function vista() {
  const l = piezas(), prod = ver.pid && Inv.producto(ver.pid);
  const opcion = (k, v, txt) => h('button', { type: 'button', class: 'opcion', 'aria-pressed': String(ver[k] === v), onclick: () => { ver[k] = v; ctx.pintar(); } }, txt);
  const muestra = h('div', { class: 'etiqueta-muestra' });
  if (l.length) dibujar(l[0]).then(c => { c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Muestra de la etiqueta ${l[0].x.codigo}`); muestra.replaceChildren(c); }).catch(e => console.warn(e));
  const sacar = fn => async ev => {
    const btn = ev.currentTarget; btn.disabled = true;
    try { await fn(); } catch (e) { console.warn(e); avisar('No se pudieron preparar las etiquetas.', true); } finally { btn.disabled = false; }
  };
  const n = Math.min(l.length, MAX), hojas = Math.ceil(n / POR_HOJA);
  return [
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta', id: 'q-cuales' }, '¿De qué piezas?'), h('div', { class: 'opciones opciones--pago', role: 'group', 'aria-labelledby': 'q-cuales' },
      prod && opcion('cuando', 'producto', `${prod.marca} ${prod.modelo}`), opcion('cuando', 'hoy', 'Agregadas hoy'), opcion('cuando', 'semana', 'Últimos 7 días'), opcion('cuando', 'todas', 'Todas'))),
    h('div', { class: 'campo' }, h('span', { class: 'etiqueta', id: 'q-papel' }, '¿En qué papel?'), h('div', { class: 'opciones opciones--pago', role: 'group', 'aria-labelledby': 'q-papel' },
      opcion('papel', 'carta', 'Hoja carta para recortar'), opcion('papel', 'rollo', 'Etiquetadora 50 × 30 mm'))),
    l.length ? muestra : h('div', { class: 'vacio' }, h('div', { class: 'vacio-ilustracion' }, icono('tag')), h('h3', null, 'No hay piezas aquí'), h('p', null, 'Elige otra opción o agrega piezas en Inventario.')),
    l.length > 0 && h('p', { class: 'tenue', role: 'status' }, `${n === 1 ? '1 etiqueta' : `${n} etiquetas`}${ver.papel === 'carta' ? ` en ${hojas === 1 ? '1 hoja' : `${hojas} hojas`}` : ''}.${l.length > MAX ? ` Son ${l.length} piezas: salen las primeras ${MAX}; las demás se imprimen desde cada producto.` : ''}`),
    l.length > 0 && h('div', { class: 'grupo-btns boton-espacio' },
      h('button', { type: 'button', class: 'btn btn--primario', onclick: sacar(async () => imprimir(await Promise.all(l.slice(0, MAX).map(dibujar)), ver.papel)) }, icono('printer'), 'Imprimir'),
      l.length === 1 && h('button', { type: 'button', class: 'btn btn--secundario', onclick: sacar(async () => compartirImagen(await dibujar(l[0]), `etiqueta-${l[0].x.codigo}.png`)) }, icono('share-2'), 'Compartir')),
  ];
}
