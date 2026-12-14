// Sacar cosas de la app: WhatsApp (enlace), compartir una imagen e imprimir. Nada se manda solo: siempre lo toca la persona.
import { h, avisar } from './ui.js';
import { icono } from './iconos.js';

// Va en los mensajes a clientas con cuenta.
export const PRIVACIDAD = 'Aviso de privacidad: https://alucines-shop.github.io/privacidad.html';
// Sin teléfono, WhatsApp pregunta a quién mandarlo.
export const enlaceWhatsApp = (tel, texto, txt = 'WhatsApp') => h('a', { class: 'btn btn--secundario', target: '_blank', rel: 'noopener noreferrer',
  href: `https://wa.me/${tel ? '52' + tel : ''}?text=${encodeURIComponent(texto)}` }, icono('message-circle'), txt);

export async function compartirImagen(lienzo, nombre) {
  const blob = await new Promise(ok => lienzo.toBlob(ok, 'image/png'));
  const archivo = new File([blob], nombre, { type: 'image/png' });
  if (navigator.canShare?.({ files: [archivo] })) return navigator.share({ files: [archivo] }).catch(e => { if (e.name !== 'AbortError') avisar('No se pudo compartir.', true); });
  const a = h('a', { href: URL.createObjectURL(blob), download: nombre });   // en computadora se descarga
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// clase: 'ticket' | 'rollo' (etiqueta 50×30 mm, una por hoja) | 'carta' (hoja con 32 etiquetas)
export async function imprimir(lienzos, clase) {
  const imgs = lienzos.map(l => h('img', { src: l.toDataURL('image/png'), alt: '' }));
  const zona = document.getElementById('impresion');
  zona.className = 'imprime-' + clase; zona.replaceChildren(...imgs);
  await Promise.all(imgs.map(i => i.decode().catch(() => {})));
  window.print();
}

let logo;   // se carga una vez
export const cargarLogo = () => logo ??= new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { logo = null; ok(null); }; i.src = 'img/logo.jpg'; });
// A un solo tono, para impresoras térmicas: el rosa saldría como mancha.
export function aUnTono(x, x0, y0, w, alto) {
  const d = x.getImageData(x0, y0, w, alto);
  for (let i = 0; i < d.data.length; i += 4) d.data.fill(d.data[i] * .3 + d.data[i + 1] * .59 + d.data[i + 2] * .11 < 175 ? 0 : 255, i, i + 3);
  x.putImageData(d, x0, y0);
}
export function lienzo(w, alto) {
  const c = h('canvas', { width: w, height: alto }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, alto); x.fillStyle = '#000'; x.textBaseline = 'top';
  return [c, x];
}
// Parte un texto en renglones que quepan; si no cupo todo, el último termina en "…".
export function renglones(x, texto, ancho, max = 99) {
  const cabe = t => x.measureText(t).width <= ancho, r = [];
  for (const p of String(texto).split(' ')) {
    if (r.length && cabe(r.at(-1) + ' ' + p)) r[r.length - 1] += ' ' + p; else r.push(p);
  }
  const corta = t => { if (cabe(t)) return t; while (t && !cabe(t + '…')) t = t.slice(0, -1); return t + '…'; };
  return r.slice(0, max).map((t, i) => corta(i === max - 1 ? r.slice(i).join(' ') : t));
}
