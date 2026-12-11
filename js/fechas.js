// Día del negocio con la hora de México (no la del celular en UTC): "2026-12-10". Va en el campo `dia` de cada documento.
const F = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' });
export const diaDe = (d = new Date()) => F.format(d);
export const mesDe = (d = new Date()) => diaDe(d).slice(0, 7);   // "2026-12"
