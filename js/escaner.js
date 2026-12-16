// Escanear códigos de barras de las prendas: con el lector (USB, escribe el código y da Enter en el campo)
// o, si se pide, con la cámara. La cámara usa el lector del navegador (Android); si no hay (iPhone), el de
// js/vendor/barcode-detector (se baja solo la primera vez que se usa). Lo leído es solo texto: nunca se abre como enlace.
import { h, hoja } from './ui.js';
import { icono } from './iconos.js';
import { normalizar } from './codigo.js';

const FORMATOS = ['ean_13', 'upc_a', 'ean_8', 'upc_e', 'code_128'];
const VENDOR = 'js/vendor/barcode-detector-3.2.6/';
let detector = null;

function cargarScript(src) {
  return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = mal; document.head.append(s); });
}
async function lector() {
  if (detector) return detector;
  let D = 'BarcodeDetector' in self && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes('ean_13') ? BarcodeDetector : null;
  if (!D) {
    await cargarScript(VENDOR + 'ponyfill.js');   // deja self.BarcodeDetectionAPI
    const api = self.BarcodeDetectionAPI;
    api.setZXingModuleOverrides({ locateFile: f => new URL(VENDOR + f, document.baseURI).href });   // el .wasm de la app, nunca de un CDN
    D = api.BarcodeDetector;
  }
  const d = new D({ formats: FORMATOS });
  detector = async v => (await d.detect(v))[0]?.rawValue;
  return detector;
}

// alLeer(código) → { ok, txt } (lo que se enseña) o nada si ya abrió otra hoja. Sigue leyendo hasta cerrar la hoja.
export function escanear(titulo, alLeer) {
  let flujo = null, abierta = true, ultimo = '', cuando = 0;
  const apagar = () => { flujo?.getTracks().forEach(t => t.stop()); flujo = null; };
  const i = h('input', { id: 'e-codigo', maxlength: 24, autocomplete: 'off', autocapitalize: 'characters', inputmode: 'text', placeholder: 'Código de barras' });
  const franja = h('button', { type: 'button', class: 'aviso aviso--info escaneando', onclick: () => i.focus() });
  let tocado = false;   // en el celular, antes del primer uso se invita a escribir o escanear
  const pintarFranja = listo => franja.replaceChildren(icono('scan-barcode'),
    h('span', null, listo ? 'Listo para escanear · apunta el lector al código' : tocado ? 'Toca aquí para seguir escaneando' : 'Toca aquí para escribir o escanear'));
  pintarFranja(true);
  i.addEventListener('focus', () => { tocado = true; pintarFranja(true); });
  i.addEventListener('blur', () => pintarFranja(false));
  const dice = h('p', { class: 'cambio', role: 'status', 'aria-live': 'polite', hidden: true });
  const decir = (ok, txt) => { dice.hidden = false; dice.className = 'cambio ' + (ok ? 'cambio--ok' : 'cambio--mal'); dice.textContent = txt; };
  const leer = texto => {
    const n = normalizar(texto);
    if (!n.ok) { if (n.txt) decir(false, n.txt); return; }
    const r = alLeer(n.codigo);
    if (!r || !hoja.muestra(i)) return;   // abrió otra hoja (producto nuevo, elegir…)
    decir(r.ok, r.txt);
    navigator.vibrate?.(r.ok ? 60 : [60, 60, 60]);
    if (conLector && !flujo) i.focus();
  };
  // En la computadora el campo queda listo para el lector; en el celular no se enfoca solo (abriría el teclado).
  const conLector = matchMedia('(pointer: fine)').matches;
  const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); leer(i.value); i.value = ''; } },   // el Enter del lector
    h('div', { class: 'campo' }, h('label', { for: 'e-codigo' }, 'Código'), h('div', { class: 'en-linea' }, i, h('button', { type: 'submit', class: 'btn btn--secundario' }, icono('check'), 'Usar'))));
  const video = h('video', { class: 'escaner-video', playsinline: true }); video.muted = true;
  const cuadro = h('div', { class: 'escaner', hidden: true }, video, h('div', { class: 'escaner-marco', 'aria-hidden': 'true' }));
  const hayCamara = !!navigator.mediaDevices?.getUserMedia;
  const btnCam = hayCamara && h('button', { type: 'button', class: 'btn btn--fantasma', onclick: () => { btnCam.hidden = true; camara(); } }, icono('camera'), 'Usar la cámara');
  const alOcultar = () => { if (document.hidden) hoja.cerrar(); };   // al cambiar de app se apaga la cámara
  document.addEventListener('visibilitychange', alOcultar);
  hoja.abrir(titulo, [franja, form, dice, btnCam, cuadro],
    [h('button', { type: 'button', class: 'btn btn--primario', onclick: hoja.cerrar }, 'Listo')],
    () => { abierta = false; apagar(); document.removeEventListener('visibilitychange', alOcultar); });
  if (conLector) setTimeout(() => abierta && i.focus(), 90); else pintarFranja(false);

  async function camara() {
    try {
      decir(true, 'Abriendo la cámara…');
      flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      if (!abierta) return apagar();
      const lee = await lector();
      cuadro.hidden = false; video.srcObject = flujo; await video.play();
      decir(true, 'Pon el código de barras dentro del cuadro.');
      while (abierta && flujo) {
        const t = video.videoWidth ? await lee(video).catch(() => null) : null;
        // El mismo código no se vuelve a leer hasta que pasen 1.5 segundos sin verlo.
        if (t && abierta) { if (t !== ultimo || Date.now() - cuando > 1500) leer(t); ultimo = t; cuando = Date.now(); }
        await new Promise(ok => setTimeout(ok, 150));   // ~6 lecturas por segundo: no cansa a los celulares lentos
      }
    } catch (e) {
      if (!abierta) return;
      console.warn(e); apagar(); cuadro.hidden = true;
      decir(false, e?.name === 'NotAllowedError' ? 'La cámara no tiene permiso. Actívalo en los ajustes del navegador o usa el lector.' : 'No se pudo usar la cámara. Usa el lector o escribe el código.');
    }
  }
}
