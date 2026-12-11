// Registro de errores sin datos personales (estándar de infraestructura §12): errores/{autoid}, solo admin lo lee.
// Máximo 5 por sesión y sin repetir. Nunca contenido de formularios, nombres, teléfonos ni montos.
import { VERSION } from './version.js';

const vistos = new Set();
let n = 0, enviar = null;
const ua = navigator.userAgent;
const nav = ((/(Android|iPhone|iPad|Windows|Mac)/.exec(ua)?.[1] || 'otro') + ' ' +
  (/(Edg|Chrome|Firefox|Safari)\/(\d+)/.exec(ua)?.slice(1).join(' ') || '')).slice(0, 60);
// Antes de cortar: fuera correos, números de 7+ cifras (teléfonos, montos) y lo que va después de ? o # en las direcciones.
const limpiar = s => String(s ?? '').replace(/(https?:\/\/[^\s?#]*)[?#]\S*/g, '$1').replace(/([^\s?#]+\.js)[?#][^\s:]*/g, '$1')
  .replace(/\S+@\S+/g, '[correo]').replace(/\d[\d\s.,-]{5,}\d/g, '[número]');

// siempre: los conflictos se anotan aunque ya se hayan mandado 5 errores.
export function reportar(msg, donde = '', siempre = false) {
  const m = limpiar(msg).slice(0, 300), d = limpiar(donde).slice(0, 200), k = m + d;
  if (!enviar || vistos.has(k) || (n >= 5 && !siempre)) return;
  vistos.add(k); if (!siempre) n++;
  try { Promise.resolve(enviar({ v: VERSION, msg: m, donde: d, nav })).catch(() => {}); } catch {}
}

// enviar(doc) lo pone la app: agrega pantalla, dia, fecha y uid y lo guarda (solo si la cuenta tiene acceso).
export function vigilarErrores(fn) {
  enviar = fn;
  addEventListener('error', e => reportar(e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', e => reportar(e.reason?.code || e.reason?.message || 'promesa', 'promesa'));
}
