// Escanear etiquetas con la cámara. Usa el lector del navegador (Android); si no hay (iPhone), jsQR guardado en la app.
// Lo leído es solo texto que se compara con los códigos del inventario: nunca se abre como enlace.
import { h, hoja } from './ui.js';
import { icono } from './iconos.js';

async function lector() {
  if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes('qr_code')) {
    const d = new BarcodeDetector({ formats: ['qr_code'] });
    return async v => (await d.detect(v))[0]?.rawValue;
  }
  await import('./vendor/jsqr-1.4.0/jsQR.js');   // deja la función en self.jsQR
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  return async v => {
    const k = Math.min(1, 640 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k;
    x.drawImage(v, 0, 0, c.width, c.height);
    return self.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' })?.data;
  };
}

// alLeer(código) → { ok, txt }: lo que se enseña bajo la cámara. Sigue leyendo hasta cerrar la hoja (la cámara se apaga al cerrar).
export function escanear(titulo, alLeer) {
  let flujo = null, abierta = true, ultimo = '', cuando = 0;
  const apagar = () => flujo?.getTracks().forEach(t => t.stop());
  const video = h('video', { class: 'escaner-video', playsinline: true }); video.muted = true;
  const dice = h('p', { class: 'cambio', role: 'status' }, 'Abriendo la cámara…');
  const leer = texto => {
    const codigo = String(texto).trim().toUpperCase(); if (!codigo) return;
    const r = /^AL-[A-Z0-9]{6}$/.test(codigo) ? alLeer(codigo) : { ok: false, txt: 'Ese código no es de una etiqueta de la tienda.' };
    dice.className = 'cambio ' + (r.ok ? 'cambio--ok' : 'cambio--mal'); dice.textContent = r.txt;
    navigator.vibrate?.(r.ok ? 60 : [60, 60, 60]);
  };
  const i = h('input', { id: 'e-codigo', maxlength: 20, autocomplete: 'off', autocapitalize: 'characters', placeholder: 'AL-XXXXXX' });
  const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); leer(i.value); i.value = ''; } },
    h('div', { class: 'campo boton-espacio' }, h('label', { for: 'e-codigo' }, '¿No lo lee? Escribe el código'), h('div', { class: 'en-linea' }, i, h('button', { type: 'submit', class: 'btn btn--secundario' }, icono('check'), 'Usar'))));
  const alOcultar = () => { if (document.hidden) hoja.cerrar(); };   // al cambiar de app se apaga la cámara
  document.addEventListener('visibilitychange', alOcultar);
  hoja.abrir(titulo, [h('div', { class: 'escaner' }, video, h('div', { class: 'escaner-marco', 'aria-hidden': 'true' })), dice, form],
    [h('button', { type: 'button', class: 'btn btn--primario', onclick: hoja.cerrar }, 'Listo')], () => { abierta = false; apagar(); document.removeEventListener('visibilitychange', alOcultar); });
  (async () => {
    flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    if (!abierta) return apagar();
    const lee = await lector();
    video.srcObject = flujo; await video.play();
    dice.textContent = 'Pon el código QR de la etiqueta dentro del cuadro.';
    while (abierta) {
      const t = video.videoWidth ? await lee(video).catch(() => null) : null;
      // La misma etiqueta no se vuelve a leer hasta que pasen 3 segundos sin verla.
      if (t && abierta) { if (t !== ultimo || Date.now() - cuando > 3000) leer(t); ultimo = t; cuando = Date.now(); }
      await new Promise(ok => setTimeout(ok, 150));
    }
  })().catch(e => {
    if (!abierta) return;
    console.warn(e); apagar(); video.parentElement.hidden = true; dice.className = 'cambio cambio--mal';
    dice.textContent = e?.name === 'NotAllowedError' ? 'La cámara no tiene permiso. Actívalo en los ajustes del navegador o escribe el código.' : 'No se pudo usar la cámara. Escribe el código.';
  });
}
