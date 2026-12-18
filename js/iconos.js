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
export function avatar(nombre, uid, chico = false) {
  const el = iniciales(nombre);
  const n = [...String(uid || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 4;
  el.classList.add('socia-av', 'aro-' + n);
  if (chico) el.classList.add('socia-av--chico');
  return el;
}
