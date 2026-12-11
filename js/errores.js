// Registro de errores sin datos personales (estándar de infraestructura §12): errores/{autoid}, solo admin lo lee.
// Máximo 5 por sesión y sin repetir. Nunca contenido de formularios, nombres, teléfonos ni montos.
import { VERSION } from './version.js';

const vistos = new Set();
let n = 0, enviar = null;
const ua = navigator.userAgent;
const nav = ((/(Android|iPhone|iPad|Windows|Mac)/.exec(ua)?.[1] || 'otro') + ' ' +
  (/(Edg|Chrome|Firefox|Safari)\/(\d+)/.exec(ua)?.slice(1).join(' ') || '')).slice(0, 60);
// Quita correos y números largos (teléfonos, montos) por si vinieran dentro del mensaje.
const limpiar = s => String(s).replace(/\S+@\S+/g, '[correo]').replace(/\d[\d\s.,-]{5,}\d/g, '[número]');

export function reportar(msg, donde = '') {
  const m = limpiar(msg).slice(0, 300), d = String(donde).slice(0, 200), k = m + d;
  if (!enviar || n >= 5 || vistos.has(k)) return;
  vistos.add(k); n++;
  try { Promise.resolve(enviar({ v: VERSION, msg: m, donde: d, nav })).catch(() => {}); } catch {}
}

// enviar(doc) lo pone la app: agrega pantalla, dia, fecha y uid y lo guarda (solo si la cuenta tiene acceso).
export function vigilarErrores(fn) {
  enviar = fn;
  addEventListener('error', e => reportar(e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', e => reportar(e.reason?.code || e.reason?.message || 'promesa', 'promesa'));
}
