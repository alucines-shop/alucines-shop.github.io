// Contar el inventario: se escanea (o se toca) cada pieza y al final queda a la vista la que no apareció. Solo se guarda en este
// celular y no cambia el inventario: la pieza perdida o dañada la quita el admin desde su producto, con motivo.
import { h } from './ui.js';
import { icono } from './iconos.js';
import * as Inv from './inventario.js';
import { escanear } from './escaner.js';

const K = 'alucines-conteo';
let ctx, contadas = new Set();
export function escuchar(c) { ctx = c; try { contadas = new Set(JSON.parse(localStorage.getItem(K)) || []); } catch { contadas = new Set(); } }
export const borrar = () => { contadas.clear(); localStorage.removeItem(K); };
function marcar(id, si = true) {
  if (si) contadas.add(id); else contadas.delete(id);
  try { localStorage.setItem(K, JSON.stringify([...contadas])); } catch {}   // sin memoria: dura hasta cerrar la app
  ctx.pintar();
}
// Piezas iguales comparten código de barras: cada escaneo cuenta una más de ese código.
let ultimo = '';   // último código escaneado: su tarjeta queda arriba con botón − para corregir
const deCodigo = c => Inv.porCodigo(c);
function alLeer(codigo) {
  const l = deCodigo(codigo), falta = l.filter(z => !contadas.has(z.x.id));
  if (!l.length) return { ok: false, txt: `No encontré ese código · ${codigo}` };
  // Si el código está en productos o tallas distintos no se adivina: se toca la pieza en la lista.
  if (new Set(falta.map(z => z.p.id + '|' + z.x.talla)).size > 1) return { ok: false, txt: 'Ese código está en varios productos: toca la pieza en la lista.' };
  const z = falta[0] || l[0], nom = `${z.p.marca} ${z.p.modelo}, talla ${z.x.talla}`;
  if (!falta.length) return { ok: false, txt: `Ya contaste las ${l.length} de ${nom}` };
  ultimo = codigo; marcar(z.x.id);
  return { ok: true, txt: `Contada: ${nom} · ${l.length - falta.length + 1} de ${l.length}` };
}
function tarjetaUltimo() {
  const l = ultimo && deCodigo(ultimo); if (!l?.length) return null;
  const si = l.filter(z => contadas.has(z.x.id)), z = l[0];
  return h('section', { class: 'tarjeta ultimo-escaneo', 'aria-live': 'polite' },
    h('div', { class: 'fila-texto' }, h('span', { class: 'rotulo' }, 'Último escaneado'), h('b', null, `${z.p.marca} ${z.p.modelo} · talla ${z.x.talla}`),
      h('span', { class: 'num' }, `${si.length} de ${l.length} contadas · ${ultimo}`)),
    si.length > 0 && h('button', { type: 'button', class: 'btn-icono', 'aria-label': `Una menos de ${z.p.marca} ${z.p.modelo}`, onclick: () => marcar(si[si.length - 1].x.id, false) }, icono('minus')));
}
export function vista() {
  const l = Inv.piezasEnTienda(true), si = l.filter(z => contadas.has(z.x.id)), no = l.filter(z => !contadas.has(z.x.id));
  const filas = (xs, marca) => xs.map(({ x, p }) => h('button', { type: 'button', class: 'fila fila--caja', 'aria-label': `${marca ? 'Marcar como contada' : 'Quitar de contadas'}: ${p.marca} ${p.modelo}, talla ${x.talla}`, onclick: () => marcar(x.id, marca) },
    h('div', { class: 'fila-texto' }, h('b', null, `${p.marca} ${p.modelo}`), h('span', null, `Talla ${x.talla} · ${x.codigo || 'sin código'}${x.estado === 'apartada' ? ' · apartada' : ''}`)),
    icono(marca ? 'plus' : 'circle-check', { clase: marca ? 'texto-error' : 'texto-ok' })));
  const lado = (clase, tit, n, cuerpo, nada) => h('section', { class: 'lado lado--' + clase }, h('div', { class: 'lado-cabeza' }, h('h3', null, tit), h('span', { class: 'lado-total' }, String(n))), n ? cuerpo : h('p', { class: 'tenue' }, nada));
  return [
    h('div', { class: 'encabezado' }, h('button', { type: 'button', class: 'btn btn--primario', onclick: () => escanear('Contar piezas', alLeer) }, icono('scan-barcode'), 'Escanear código'),
      contadas.size > 0 && h('button', { type: 'button', class: 'btn btn--fantasma', onclick: () => { if (confirm('¿Empezar de cero? Se borra lo que llevas contado.')) { borrar(); ultimo = ''; ctx.pintar(); } } }, icono('refresh-cw'), 'Empezar de cero')),
    tarjetaUltimo(),
    h('div', { class: 'dos-lados' },
      lado('pend', 'Faltan por contar', no.length, filas(no, true), l.length ? 'No falta ninguna: todo cuadra.' : 'No hay piezas en la tienda.'),
      lado('bien', 'Contadas', si.length, filas(si, false), 'Escanea o toca una pieza para contarla.')),
    h('p', { class: 'nota' }, 'Si una pieza no aparece, ábrela en Inventario y usa “Quitar una pieza”. Lo contado se queda en este celular hasta que empieces de cero o salgas.'),
  ];
}
