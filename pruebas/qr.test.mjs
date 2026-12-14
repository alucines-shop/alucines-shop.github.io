// El QR propio se lee con otro lector (jsQR): node pruebas/qr.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { qr } from '../js/qr.js';
const mod = { exports: {} }; new Function('module', 'exports', readFileSync(new URL('../js/vendor/jsqr-1.4.0/jsQR.js', import.meta.url), 'utf8'))(mod, mod.exports);
const jsQR = mod.exports.default || mod.exports;
function leer(m, k = 6) {
  const n = (21 + 8) * k, d = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[Math.floor(y / k) - 4]?.[Math.floor(x / k) - 4]) d.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3);
  return jsQR(d, n, n)?.data;
}
const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
for (let i = 0; i < 300; i++) { const t = 'AL-' + Array.from({ length: 6 }, () => L[Math.floor(Math.random() * 36)]).join(''); assert.equal(leer(qr(t)), t); }
for (const t of ['A', 'AB', 'AL-DEMO00', '1234567890ABCDEF']) assert.equal(leer(qr(t)), t);
const roto = qr('AL-9XK2PQ'); for (let i = 9; i < 13; i++) roto[i][15] = !roto[i][15];   // etiqueta maltratada: la corrección la salva
assert.equal(leer(roto), 'AL-9XK2PQ');
assert.throws(() => qr('al-minusc')); assert.throws(() => qr('12345678901234567')); assert.throws(() => qr(''));
console.log('qr: todo bien');
