// Achica la foto en el celular antes de guardarla: JPEG de máximo 400 px por lado y unas 27 000 letras (~20 KB),
// para que quepa dentro del producto y abrir el inventario no gaste mucho (Firestore, plan gratis). Fondo blanco: las PNG transparentes no quedan negras.
export async function fotoMini(file, lado = 400, max = 27000) {
  if (!file || !/^image\//.test(file.type)) throw Object.assign(new Error('Eso no es una foto.'), { code: 'no-foto' });
  if (file.size > 15e6) throw Object.assign(new Error('La foto es demasiado grande (más de 15 MB). Prueba con otra.'), { code: 'muy-grande' });
  const img = await createImageBitmap(file);
  try {
    for (let l = lado; l >= 200; l -= 100) {   // si no cabe con buena calidad, se hace más chica
      const k = Math.min(1, l / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      for (let q = 0.82; q >= 0.5; q -= 0.08) { const d = c.toDataURL('image/jpeg', q); if (d.length <= max) return d; }
    }
  } finally { img.close?.(); }
  throw Object.assign(new Error('La foto quedó muy pesada. Prueba con otra.'), { code: 'muy-grande' });
}
// Solo se acepta lo que esta misma función produce (al leer de Firestore, por si alguien guardó otra cosa).
export const esFotoMini = s => typeof s === 'string' && s.length <= 70000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
