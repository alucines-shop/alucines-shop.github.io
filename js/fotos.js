// Achica la foto en el celular antes de guardarla: JPEG de máximo 480 px por lado y menos de 70 000 letras,
// para que quepa dentro del producto (Firestore, plan gratis). Fondo blanco: las PNG transparentes no quedan negras.
export async function fotoMini(file, lado = 480, max = 70000) {
  if (!file || !/^image\//.test(file.type)) throw Object.assign(new Error('Eso no es una foto.'), { code: 'no-foto' });
  const img = await createImageBitmap(file);
  const k = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  img.close?.();
  for (let q = 0.82; q >= 0.3; q -= 0.08) { const d = c.toDataURL('image/jpeg', q); if (d.length <= max) return d; }
  throw Object.assign(new Error('La foto quedó muy pesada. Prueba con otra.'), { code: 'muy-grande' });
}
// Solo se acepta lo que esta misma función produce (al leer de Firestore, por si alguien guardó otra cosa).
export const esFotoMini = s => typeof s === 'string' && s.length <= 70000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
