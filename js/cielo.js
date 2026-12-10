// Cielo de la agencia (v1, 2026-12-10): estrellas que brillan y caen despacio + estrellas fugaces.
// Basado en js/sky.js de Terramar, pero los colores salen del tema del cliente (tema.css):
//   --cielo-estrellas: "255,255,255|247,182,207|..."   --cielo-fugaz: "247,182,207"   --cielo-densidad: 1
// Uso: <canvas class="cielo" id="cielo" aria-hidden="true"></canvas> + <script src="js/cielo.js" defer></script>
// Solo se anima cuando <body> tiene la clase "con-cielo" y la pestaña está visible (ahorra batería).
// Con "reducir movimiento" se dibuja quieto (sin caída ni fugaces).
(() => {
  const cv = document.getElementById('cielo'); if (!cv) return;
  const cx = cv.getContext('2d');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement);
  const leer = (n, d) => (css.getPropertyValue(n) || '').trim().replace(/^["']|["']$/g, '') || d;
  const COLS = leer('--cielo-estrellas', '255,255,255').split('|').map(s => s.trim()).filter(Boolean);
  const FUGAZ = leer('--cielo-fugaz', '255,255,255');
  const DENS = parseFloat(leer('--cielo-densidad', '1')) || 1;
  let W = 0, H = 0, dpr = 1, stars = [], fugaces = [], next = 0, raf = 0, last = 0;

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(260, Math.round(W * H / 6000 * DENS));
    stars = Array.from({ length: n }, () => star(Math.random() * H));
    if (quieto) draw(0);
  }
  function star(y) {
    const z = Math.random();
    return { x: Math.random() * W, y, r: 0.4 + z * 1.5, v: 5 + z * 18, a: 0.35 + z * 0.55, t: Math.random() * 6.3, s: 0.5 + Math.random() * 1.6, c: COLS[Math.random() * COLS.length | 0] };
  }
  function fugaz() {
    const ang = (Math.PI / 180) * (55 + Math.random() * 25), sp = 650 + Math.random() * 450;
    fugaces.push({ x: Math.random() * W * 0.9 + W * 0.05, y: -20, vx: Math.cos(ang) * sp * (Math.random() < .5 ? -1 : 1), vy: Math.sin(ang) * sp, life: 0, max: 0.9 + Math.random() * 0.8, len: 80 + Math.random() * 100 });
  }
  function draw(dt) {
    cx.clearRect(0, 0, W, H);
    for (const s of stars) {
      s.y += s.v * dt; s.t += s.s * dt;
      if (s.y > H + 2) Object.assign(s, star(-2));
      const a = s.a * (0.65 + 0.35 * Math.sin(s.t));
      cx.beginPath(); cx.fillStyle = `rgba(${s.c},${a})`; cx.arc(s.x, s.y, s.r, 0, 6.283); cx.fill();
      if (s.r > 1.4) { cx.fillStyle = `rgba(${s.c},${a * 0.18})`; cx.beginPath(); cx.arc(s.x, s.y, s.r * 3, 0, 6.283); cx.fill(); }
    }
    for (let i = fugaces.length - 1; i >= 0; i--) {
      const f = fugaces[i]; f.life += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      const k = Math.min(1, f.life / 0.15) * Math.max(0, 1 - f.life / f.max);
      const m = Math.hypot(f.vx, f.vy), tx = f.x - f.vx / m * f.len, ty = f.y - f.vy / m * f.len;
      const g = cx.createLinearGradient(f.x, f.y, tx, ty);
      g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(0.3, `rgba(${FUGAZ},${k * 0.6})`); g.addColorStop(1, `rgba(${FUGAZ},0)`);
      cx.strokeStyle = g; cx.lineWidth = 1.8; cx.lineCap = 'round';
      cx.beginPath(); cx.moveTo(f.x, f.y); cx.lineTo(tx, ty); cx.stroke();
      if (f.life > f.max || f.y > H + 200) fugaces.splice(i, 1);
    }
  }
  function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (t > next) { fugaz(); next = t + 2500 + Math.random() * 4500; } // discretas: una cada 2.5–7 s
    draw(dt); raf = requestAnimationFrame(loop);
  }
  const visible = () => !quieto && !document.hidden && document.body.classList.contains('con-cielo');
  function start() { if (raf || !visible()) return; last = performance.now(); raf = requestAnimationFrame(loop); }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  const revisar = () => visible() ? start() : stop();
  addEventListener('resize', size);
  document.addEventListener('visibilitychange', revisar);
  new MutationObserver(revisar).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  size(); draw(0); start();
})();
