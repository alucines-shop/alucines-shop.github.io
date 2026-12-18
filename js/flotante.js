// El muñeco de Alucines flotando en el fondo, "perdido en el espacio" (pedido de la dueña, 2026-12-18).
// Va detrás del contenido en todas las pantallas. Se mueve sin rumbo fijo: cada tanto elige otro punto y otro giro.
// Siempre en movimiento (con "reducir movimiento", a media velocidad) y se pausa cuando la pestaña no se ve (ahorra batería).
(() => {
  const el = document.getElementById('flotante'); if (!el) return;
  const lento = matchMedia('(prefers-reduced-motion: reduce)').matches ? .5 : 1;   // la dueña lo quiere siempre en movimiento (2026-12-18); con "reducir movimiento", más despacio
  const azar = (a, b) => a + Math.random() * (b - a);
  let x = innerWidth * .6, y = innerHeight * .4, vx = 0, vy = 0, giro = azar(-30, 30), vgiro = azar(-12, 12);
  let meta = null, cambio = 0, antes = 0, corre = false;
  const nuevaMeta = () => {
    const w = el.offsetWidth || 120, h = el.offsetHeight || 280;
    // Otro punto de la pantalla, otra velocidad y otro giro (de 12 a 40 grados por segundo, a la izquierda o a la derecha).
    meta = { x: azar(-w * .3, innerWidth - w * .7), y: azar(-h * .2, innerHeight - h * .8), vel: azar(25, 60) * lento, giro: azar(12, 40) * lento * (Math.random() < .5 ? -1 : 1) };
    cambio = azar(4, 9) * 1000;   // cada 4 a 9 segundos cambia de rumbo (o antes, si llega)
  };
  nuevaMeta();
  function paso(t) {
    const dt = Math.min(64, t - (antes || t)) / 1000; antes = t;
    cambio -= dt * 1000; if (cambio <= 0) nuevaMeta();
    // Va hacia la meta y da la vuelta con suavidad (como si flotara).
    const dx = meta.x - x, dy = meta.y - y, d = Math.hypot(dx, dy) || 1;
    if (d < 30) nuevaMeta();
    vx += (dx / d * meta.vel - vx) * Math.min(1, dt * .8);
    vy += (dy / d * meta.vel - vy) * Math.min(1, dt * .8);
    vgiro += (meta.giro - vgiro) * Math.min(1, dt * .7);
    x += vx * dt; y += vy * dt; giro += vgiro * dt;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${giro.toFixed(1)}deg)`;
    if (document.hidden) corre = false; else requestAnimationFrame(paso);
  }
  const arrancar = () => { if (corre || document.hidden) return; corre = true; antes = 0; requestAnimationFrame(paso); };
  document.addEventListener('visibilitychange', arrancar);
  arrancar();
})();
