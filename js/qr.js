// QR pequeño (versión 1, corrección Q): hasta 16 letras mayúsculas, números y guiones. Alcanza para el código de la pieza (AL-XXXXXX).
// shortcut: máscara fija en vez de elegir la mejor de 8; para códigos así de cortos se lee bien (ver pruebas/qr.test.mjs).
const ALFA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:', N = 21, DATOS = 13, CORR = 13;
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
const por = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;

export const cabeEnQr = t => /^[0-9A-Z $%*+\-./:]{1,16}$/.test(t || '');
// Devuelve 21 renglones de 21 true/false (true = negro). Al dibujarlo hay que dejar 4 cuadritos blancos alrededor.
export function qr(texto) {
  if (!cabeEnQr(texto)) throw new Error('Código no válido para QR: ' + texto);
  const v = [...texto].map(c => ALFA.indexOf(c));
  // Datos: modo alfanumérico, largo, pares de letras, fin y relleno
  let bits = '0010' + v.length.toString(2).padStart(9, '0');
  for (let i = 0; i < v.length; i += 2) bits += i + 1 < v.length ? (v[i] * 45 + v[i + 1]).toString(2).padStart(11, '0') : v[i].toString(2).padStart(6, '0');
  bits += '0000'.slice(0, DATOS * 8 - bits.length); bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const d = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let r = 0xec; d.length < DATOS; r ^= 0xec ^ 0x11) d.push(r);
  // Corrección de errores (Reed-Solomon)
  let gen = [1];
  for (let i = 0; i < CORR; i++) gen = [...gen, 0].map((c, j) => c ^ por(gen[j - 1] || 0, EXP[i]));
  const resto = [...d, ...Array(CORR).fill(0)];
  for (let i = 0; i < DATOS; i++) { const f = resto[i]; gen.forEach((g, j) => { resto[i + j] ^= por(g, f); }); }
  bits = [...d, ...resto.slice(DATOS)].map(b => b.toString(2).padStart(8, '0')).join('');
  // Dibujo fijo: tres esquinas, líneas de ritmo, punto negro y formato
  const m = Array.from({ length: N }, () => Array(N).fill(null));
  for (const [f, c] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) {
    if (m[f + i]?.[c + j] === undefined) continue;
    const a = Math.max(Math.abs(i - 3), Math.abs(j - 3)); m[f + i][c + j] = a !== 2 && a < 4;
  }
  for (let i = 8; i < N - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
  let fmt = 0b11 << 3, r = fmt << 10;   // corrección Q, máscara 0
  for (let i = 4; i >= 0; i--) if (r >> (i + 10) & 1) r ^= 0x537 << i;
  fmt = (fmt << 10 | r) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const b = !!(fmt >> i & 1);
    m[i < 6 ? i : i < 8 ? i + 1 : N - 15 + i][8] = b;
    m[8][i < 8 ? N - 1 - i : i < 9 ? 7 : 14 - i] = b;
  }
  m[N - 8][8] = true;
  // Datos en zigzag, de abajo a la derecha hacia arriba, con la máscara 0
  let k = 0;
  for (let c = N - 1, sube = true; c > 0; c -= 2, sube = !sube) {
    if (c === 6) c--;
    for (let i = 0; i < N; i++) for (const x of [c, c - 1]) { const f = sube ? N - 1 - i : i; if (m[f][x] === null) m[f][x] = (bits[k++] === '1') !== ((f + x) % 2 === 0); }
  }
  return m;
}
