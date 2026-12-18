// Piezas de pantalla que usan todos los módulos. Datos de personas SIEMPRE como texto (h), nunca innerHTML.
import { icono } from './iconos.js';

export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];

// Crea elementos sin interpretar HTML: h('div', { class: 'x', onclick: fn }, 'texto', otroElemento)
export function h(tag, attrs, ...kids) {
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

// Mensajito flotante (toast). deshacer = función: agrega el botón "Deshacer" y dura más.
export function avisar(txt, error = false, deshacer = null, ico = null) {
  const t = h('div', { class: 'toast ' + (error ? 'toast--error' : 'toast--ok') },
    icono(ico || (error ? 'circle-alert' : 'circle-check-big')), h('span', null, txt),
    deshacer && h('button', { type: 'button', class: 'btn btn--fantasma btn--chico toast-accion', onclick: () => { t.remove(); deshacer(); } }, 'Deshacer'));
  const caja = $('#toasts'); caja.append(t);
  while (caja.children.length > 2) caja.firstElementChild.remove();   // máximo 2 a la vez: no tapan la pantalla
  setTimeout(() => { t.classList.add('sale'); setTimeout(() => t.remove(), 260); }, deshacer ? 8000 : error ? 6000 : 4500);   // al menos 4 s: da tiempo de leerlo mientras se escanea
}

// Error debajo de su campo: borde rojo, aria-invalid y el texto ligado con aria-describedby.
export function errorCampo(input, txt) {
  const id = input.id + '-error';
  let p = document.getElementById(id);
  if (!p) {
    p = h('p', { class: 'campo-error', id });
    input.closest('.campo').append(p);
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
  }
  p.hidden = false; p.replaceChildren(icono('circle-alert'), txt);
  input.closest('.campo').classList.add('campo--error'); input.setAttribute('aria-invalid', 'true');
}
export function limpiarErrores(form) {
  form.querySelectorAll('.campo--error').forEach(c => c.classList.remove('campo--error'));
  form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
  form.querySelectorAll('.campo-error').forEach(p => { p.hidden = true; p.replaceChildren(); });
}
// [input, mensaje si está mal | ''] → marca todos y enfoca el primero. true = todo bien.
export function revisarCampos(form, pruebas) {
  limpiarErrores(form);
  const malos = pruebas.filter(([input, txt]) => txt && (errorCampo(input, txt), true));
  if (malos.length) malos[0][0].focus();
  return !malos.length;
}

// Hoja de detalle (abajo en el celular, al centro en la computadora). Al cerrar regresa el foco a quien la abrió.
// alCerrar: se llama una vez al cerrarla o al abrir otra encima (apagar la cámara, dejar de escuchar…).
let antesFoco = null, alSalir = null;
const terminar = () => { const f = alSalir; alSalir = null; f?.(); };
export const hoja = {
  abrir(titulo, cuerpo, pie = [], alCerrar = null) {
    terminar(); alSalir = alCerrar;
    if (!$('#hoja').classList.contains('abierta')) antesFoco = document.activeElement;
    $('#hoja-titulo').textContent = titulo;
    $('#hoja-cuerpo').replaceChildren(...cuerpo.filter(Boolean));
    const p = pie.filter(Boolean);
    $('#hoja-pie').replaceChildren(...p); $('#hoja-pie').hidden = !p.length;
    $('#hoja-cuerpo').scrollTop = 0;
    $('#hoja').classList.add('abierta'); $('#velo').classList.add('abierto');
    setTimeout(() => $('#hoja [data-cerrar]').focus(), 60);
  },
  muestra: el => $('#hoja').classList.contains('abierta') && $('#hoja').contains(el),
  cerrar() {
    if (!$('#hoja').classList.contains('abierta')) return;
    $('#hoja').classList.remove('abierta'); $('#velo').classList.remove('abierto');
    terminar();
    antesFoco?.isConnected && antesFoco.focus();
  },
};
$('#velo').addEventListener('click', hoja.cerrar);
$('#hoja [data-cerrar]').addEventListener('click', hoja.cerrar);
addEventListener('keydown', e => { if (e.key === 'Escape') hoja.cerrar(); });
