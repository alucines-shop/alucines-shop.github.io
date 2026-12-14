// Ticket de una venta: imagen de 80 mm para compartir o imprimir, y texto para WhatsApp. Sin nombre de la clienta ni costos.
import { h, avisar } from './ui.js';
import { icono } from './iconos.js';
import { pesos } from './dinero.js';
import { METODOS, folioCorto } from './venta-paquete.js';
import { enlaceWhatsApp, PRIVACIDAD, compartirImagen, imprimir, cargarLogo, aUnTono, lienzo, renglones } from './compartir.js';

const fecha = v => new Date(v.creado?.toMillis ? v.creado.toMillis() : v.creado || Date.now()).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' });
// Lo mismo en la imagen y en el texto: [concepto, monto]
// saldo (solo al terminar la venta): lo que debe en total ese día; al volver a sacar el ticket ya no se sabe y no se pone.
function cuentas(v, saldo) {
  const debe = v.totalCent - v.pagadoCent;
  return [
    v.descuentoCent > 0 && ['Subtotal', pesos(v.subtotalCent)], v.descuentoCent > 0 && ['Descuento', '−' + pesos(v.descuentoCent)],
    ['TOTAL', pesos(v.totalCent)],
    ...Object.entries(v.pagos).map(([k, c]) => [`Pagado en ${METODOS[k].toLowerCase()}`, pesos(c)]),
    debe > 0 && ['Queda a cuenta', pesos(debe)], debe < 0 && ['Queda a tu favor', pesos(-debe)],
    saldo != null && [saldo < 0 ? 'Tu saldo a favor hoy' : 'Tu saldo hoy', pesos(Math.abs(saldo))],
  ].filter(Boolean);
}
export const textoTicket = (v, saldo) => ['*Alucines Shop*', `Ticket ${folioCorto(v.id)} · ${fecha(v)}`, '',
  ...v.lineas.map(l => `${l.desc} · talla ${l.talla}: ${pesos(l.precioCent)}`), '',
  ...cuentas(v, saldo).map(([k, c]) => k === 'TOTAL' ? `*Total: ${c}*` : `${k}: ${c}`), '', '¡Gracias por tu compra!', ...(v.clienteId ? [PRIVACIDAD] : [])].join('\n');

export async function dibujarTicket(v, saldo, unTono = false) {
  const logo = await cargarLogo(), W = 576, M = 24, ancho = W - 2 * M;
  const [, medir] = lienzo(W, 10); medir.font = '600 24px Inter, sans-serif';
  const lineas = v.lineas.map(l => ({ l, r: renglones(medir, l.desc, ancho - 170) })), c = cuentas(v, saldo);
  const alto = 324 + lineas.reduce((a, x) => a + x.r.length * 30 + 44, 0) + c.length * 38 + 100;
  const [lz, x] = lienzo(W, alto);
  let y = 24;
  const centro = (t, font, dy) => { x.font = font; x.textAlign = 'center'; x.fillText(t, W / 2, y); y += dy; };
  const dos = (a, b, font, dy) => { x.font = font; x.textAlign = 'left'; x.fillText(a, M, y); x.textAlign = 'right'; x.fillText(b, W - M, y); y += dy; };
  const raya = () => { x.fillRect(M, y, ancho, 2); y += 18; };
  if (logo) { x.save(); x.beginPath(); x.arc(W / 2, y + 60, 60, 0, 7); x.clip(); x.drawImage(logo, W / 2 - 60, y, 120, 120); x.restore(); if (unTono) aUnTono(x, W / 2 - 60, y, 120, 120); }
  y += 132;
  centro('ALUCINES SHOP', '700 34px Outfit, sans-serif', 42); centro('San Martín Texmelucan, Puebla', '400 22px Inter, sans-serif', 40);
  dos(`Ticket ${folioCorto(v.id)}`, fecha(v), '400 22px Inter, sans-serif', 36); raya();
  for (const { l, r } of lineas) {
    r.forEach((t, i) => dos(t, i ? '' : pesos(l.precioCent), '600 24px Inter, sans-serif', 30));
    dos(`Talla ${l.talla}`, '', '400 21px Inter, sans-serif', 44);
  }
  raya();
  for (const [k, m] of c) dos(k, m, k === 'TOTAL' ? '700 30px Inter, sans-serif' : '400 24px Inter, sans-serif', 38);
  y += 18; centro('¡Gracias por tu compra!', '600 24px Inter, sans-serif', 34); centro('No es comprobante fiscal', '400 20px Inter, sans-serif', 0);
  return lz;
}
export function botonesTicket(v, tel, saldo) {
  const b = (ico, txt, fn) => h('button', { type: 'button', class: 'btn btn--secundario', onclick: async () => {
    try { await fn(await dibujarTicket(v, saldo, ico === 'printer')); } catch (e) { console.warn(e); avisar('No se pudo preparar el ticket.', true); } } }, icono(ico), txt);
  return h('div', { class: 'grupo-btns botones-ticket' }, enlaceWhatsApp(tel, textoTicket(v, saldo)),
    b('share-2', 'Imagen', l => compartirImagen(l, `ticket-${folioCorto(v.id)}.png`)), b('printer', 'Imprimir', l => imprimir([l], 'ticket')));
}
