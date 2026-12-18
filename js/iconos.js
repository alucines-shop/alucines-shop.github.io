// Iconos Lucide del sprite (icons/sprite.svg) e iniciales de personas. Sin innerHTML.
// Copiado de diseno-infra/iconos-agencia.md §4 (2026-12-10).
const SVGNS = 'http://www.w3.org/2000/svg';
const SPRITE = 'icons/sprite.svg';

/** icono('package') → <svg class="ico"><use href="icons/sprite.svg#i-package"></svg>
 *  opciones: tam 16|20|24 · etiqueta (solo si el icono va SIN texto y dice algo por sí mismo) · clase extra */
export function icono(nombre, { tam = 20, etiqueta = '', clase = '' } = {}) {
  if (!/^[a-z0-9-]+$/.test(nombre)) throw new Error('Nombre de icono no válido: ' + nombre);
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', ['ico', tam !== 20 ? 'ico-' + tam : '', clase].filter(Boolean).join(' '));
  svg.setAttribute('focusable', 'false');
  if (etiqueta) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', etiqueta); }
  else svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVGNS, 'use');
  use.setAttribute('href', `${SPRITE}#i-${nombre}`);
  svg.append(use);
  return svg;
}

/** Iniciales de una persona sin foto: "María López" → "ML" en un círculo con el color de la marca */
export function iniciales(nombre) {
  const t = String(nombre || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';
  const el = document.createElement('span');
  el.className = 'iniciales';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = t;
  return el;
}
/** Avatar de una socia: iniciales con un aro de color fijo por persona (el color nunca va solo: siempre con nombre o iniciales). */
// El color sale del lugar de la socia en la lista (hasta 6 socias = 6 colores distintos); si no está en la lista, de su id.
const tonos = new Map(), N_TONOS = 6;
// Cada socio usa el color que se le eligió (campo tono 0–5); quien no tiene, el siguiente libre según su lugar en la lista.
export const TONOS = ['Rosa', 'Azul', 'Lila', 'Durazno', 'Aqua', 'Gris'];
export const tonoValido = t => Number.isInteger(t) && t >= 0 && t < N_TONOS;
export function fijarTonos(socios) {
  tonos.clear();
  for (const s of socios) if (tonoValido(s.tono)) tonos.set(s.id, s.tono);
  const usados = new Set(tonos.values());
  socios.forEach((s, i) => { if (tonos.has(s.id)) return; let t = [...Array(N_TONOS).keys()].find(k => !usados.has(k)) ?? i % N_TONOS; usados.add(t); tonos.set(s.id, t); });
}
export const tonoDe = id => tonos.get(id) ?? [...String(id || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % N_TONOS;
export function avatar(nombre, uid, tam = false) {
  const el = iniciales(nombre);
  const n = tonoDe(uid);
  const chico = tam === true;
  el.classList.add('socia-av', 'aro-' + n);
  if (chico) el.classList.add('socia-av--chico');
  if (tam === 'grande') el.classList.add('socia-av--grande');
  return el;
}
