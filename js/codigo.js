// Códigos de las prendas: los de barras de fábrica (UPC/EAN) y los AL-XXXXXX de las piezas viejas.
// Lo que manda el lector (o la cámara) es solo texto: se limpia y se revisa antes de buscarlo o guardarlo.

// Dígito de control GTIN (EAN-8, UPC-A, EAN-13, GTIN-14): pesos 3 y 1 desde la derecha.
export function digitoOk(d) {
  let s = 0;
  for (let i = d.length - 2, w = 3; i >= 0; i--, w = 4 - w) s += +d[i] * w;
  return (10 - s % 10) % 10 === +d[d.length - 1];
}

// → { ok: true, codigo } o { ok: false, txt }. Un EAN-13 que empieza con 0 es el mismo UPC-A de 12:
// así el lector y la cámara dan el mismo código para la misma prenda.
export function normalizar(texto) {
  let c = String(texto ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!c) return { ok: false, txt: '' };
  if (!/^[A-Z0-9-]{1,20}$/.test(c)) return { ok: false, txt: 'Ese código no parece de barras: solo letras sin acento, números y guion.' };
  if (/^\d+$/.test(c)) {
    if (![8, 12, 13, 14].includes(c.length) || !digitoOk(c)) return { ok: false, txt: 'Código incompleto: vuelve a escanearlo.' };
    if (c.length === 13 && c[0] === '0') c = c.slice(1);
  }
  return { ok: true, codigo: c };
}
