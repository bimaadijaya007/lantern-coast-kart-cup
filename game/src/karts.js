// karts.js — the eight racers of the Lantern Coast Kart Cup: liveries, AI
// driving (racing line, rubber-banding, item use) and the vector kart sprite
// drawn for every racer, player included.

export const RACERS = [
  { name: 'YOU',    body: '#ff4757', dark: '#c0392b', accent: '#ffd32a', helmet: '#ff6b81', skin: '#f2c49b' },
  { name: 'MIO',    body: '#2ed573', dark: '#1e9e52', accent: '#ffffff', helmet: '#7bed9f', skin: '#e8b48c' },
  { name: 'KAI',    body: '#1e90ff', dark: '#1464b8', accent: '#ffeaa7', helmet: '#70a1ff', skin: '#c98a5e' },
  { name: 'SORA',   body: '#ffa502', dark: '#cc8400', accent: '#3742fa', helmet: '#ffbe76', skin: '#f2c49b' },
  { name: 'REN',    body: '#a55eea', dark: '#7d3fc4', accent: '#f8efba', helmet: '#d1a8ff', skin: '#a06a42' },
  { name: 'HANA',   body: '#ff6b9d', dark: '#d6457c', accent: '#dff9fb', helmet: '#ffb8d1', skin: '#f6cfa8' },
  { name: 'TAKU',   body: '#12cbc4', dark: '#0a8f8a', accent: '#fff200', helmet: '#67e6e0', skin: '#8a5a3b' },
  { name: 'YUKI',   body: '#f1f2f6', dark: '#a4b0be', accent: '#ff4757', helmet: '#dfe4ea', skin: '#f6cfa8' },
];

export const MAX_SPEED = 12000;      // world units / second, flat out
export const TOTAL_LAPS = 3;

/** Fresh race state for one kart. Grid slot 0 is pole; player starts 8th. */
export function makeKart(index, gridSlot) {
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2;
  return {
    index,
    name: RACERS[index].name,
    isPlayer: index === 0,
    // Total distance travelled is the single source of truth for position;
    // z (on-track) and lap are derived from it.
    distance: -row * 1500 - 500,
    offset: col === 0 ? -0.45 : 0.45,   // lateral, in road half-widths
    speed: 0,
    steer: 0,                            // -1..1 visual + drift direction
    drifting: 0,                         // seconds of current drift
    driftDir: 0,
    boostTime: 0,
    shieldTime: 0,
    spinTime: 0,
    item: null,
    itemTimer: 0,                        // AI: delay before using an item
    skill: index === 0 ? 1 : 0.90 + ((index * 37) % 10) * 0.012,
    lanePhase: index * 1.7,
    finished: false,
    finishTime: 0,
    wheelSpin: 0,
  };
}

export const kartZ = (kart, trackLength) =>
  ((kart.distance % trackLength) + trackLength) % trackLength;
export const kartLap = (kart, trackLength) =>
  Math.max(1, Math.min(TOTAL_LAPS, Math.floor(kart.distance / trackLength) + 1));

/**
 * Advance one AI rival. Rubber-banding keeps the pack honest but beatable:
 * rivals far behind gain a little top speed, runaway leaders lose a little.
 * Returns 'useItem' when the rival decides to fire its held item.
 */
export function driveAI(kart, dt, ctx) {
  const { playerDistance, curveAhead, time } = ctx;
  const gap = kart.distance - playerDistance;   // + ahead of player
  let top = MAX_SPEED * kart.skill;
  if (gap < -9000) top *= 1.06;
  else if (gap < -4000) top *= 1.03;
  else if (gap > 12000) top *= 0.94;
  else if (gap > 6000) top *= 0.97;
  if (kart.boostTime > 0) top *= 1.38;
  if (kart.spinTime > 0) top = Math.min(top, MAX_SPEED * 0.18);
  // Ease off for sharp bends so rivals visibly brake and drift wide.
  top *= 1 - Math.min(0.34, Math.abs(curveAhead) * 0.055);

  const accel = kart.speed < top ? MAX_SPEED * 0.42 : MAX_SPEED * 0.9;
  kart.speed += Math.sign(top - kart.speed) * Math.min(Math.abs(top - kart.speed), accel * dt);
  kart.distance += kart.speed * dt;
  kart.wheelSpin += kart.speed * dt * 0.004;

  // Racing line: drift toward the inside of the bend, plus a personal wander.
  const lineTarget = Math.max(-0.72, Math.min(0.72,
    -curveAhead * 0.11 + Math.sin(time * 0.35 + kart.lanePhase) * 0.34));
  const prev = kart.offset;
  kart.offset += (lineTarget - kart.offset) * Math.min(1, dt * 0.9);
  kart.steer = Math.max(-1, Math.min(1, (kart.offset - prev) * 14));
  kart.drifting = Math.abs(curveAhead) > 3.2 && kart.speed > MAX_SPEED * 0.55
    ? kart.drifting + dt : 0;
  kart.driftDir = Math.sign(curveAhead) || 1;

  if (kart.item) {
    kart.itemTimer -= dt;
    if (kart.itemTimer <= 0) { const it = kart.item; kart.item = null; return it; }
  }
  return null;
}

/** Rank all karts 1..8 by distance; finished karts keep their finish order. */
export function rankKarts(karts) {
  return [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.distance - a.distance;
  });
}

// ---------------------------------------------------------------------------
// Vector kart sprite (rear three-quarter view). Drawn at (x, y) = ground
// contact centre, `w` = kart width in pixels. Everything scales from w so
// distant rivals and the big player kart share one painter.
// ---------------------------------------------------------------------------
export function drawKart(g, x, y, w, livery, opts = {}) {
  const { steer = 0, drift = 0, boost = false, shield = false, spin = 0,
          name = '', isPlayer = false, time = 0, bobSeed = 0 } = opts;
  const h = w * 0.78;
  const bob = Math.sin(time * 18 + bobSeed) * w * 0.006;
  g.save();
  g.translate(x, y + bob);
  g.rotate(steer * 0.05 + drift * 0.16 + (spin > 0 ? Math.sin(time * 22) * 0.5 : 0));

  // Ground shadow.
  g.fillStyle = 'rgba(20,10,40,0.35)';
  ellipse(g, 0, -h * 0.02, w * 0.56, h * 0.13);

  // Boost flames from twin exhausts.
  if (boost) {
    for (const s of [-1, 1]) {
      const fl = w * (0.30 + 0.10 * Math.sin(time * 40 + s));
      const grad = g.createLinearGradient(s * w * 0.16, -h * 0.16, s * w * 0.16, -h * 0.16 + fl);
      grad.addColorStop(0, 'rgba(255,240,170,0.95)');
      grad.addColorStop(0.4, 'rgba(255,150,40,0.85)');
      grad.addColorStop(1, 'rgba(255,60,30,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(s * w * 0.16 - w * 0.055, -h * 0.18);
      g.lineTo(s * w * 0.16 + w * 0.055, -h * 0.18);
      g.lineTo(s * w * 0.16, -h * 0.18 + fl);
      g.closePath(); g.fill();
    }
  }
  // Drift sparks at the rear tyres.
  if (drift !== 0) {
    g.strokeStyle = 'rgba(255,210,80,0.9)';
    g.lineWidth = Math.max(1.5, w * 0.016);
    for (let i = 0; i < 7; i++) {
      const a = time * 13 + i * 2.4 + bobSeed;
      const sx = -drift * w * 0.42, sy = -h * 0.06;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx - drift * w * (0.10 + 0.08 * Math.abs(Math.sin(a))),
               sy + h * 0.05 * Math.cos(a * 1.3));
      g.stroke();
    }
  }

  const tyre = '#23232e', hub = '#dfe4ea';
  // Rear spoiler first, so the driver sits in front of it.
  g.fillStyle = '#2f3542';
  g.fillRect(-w * 0.27, -h * 0.62, w * 0.045, h * 0.18);
  g.fillRect(w * 0.225, -h * 0.62, w * 0.045, h * 0.18);
  roundRect(g, -w * 0.43, -h * 0.72, w * 0.86, h * 0.095, w * 0.04);
  g.fillStyle = livery.dark; g.fill();
  g.fillStyle = livery.accent;
  g.fillRect(-w * 0.43, -h * 0.72, w * 0.86, h * 0.032);
  g.fillStyle = livery.body;
  g.fillRect(-w * 0.465, -h * 0.755, w * 0.045, h * 0.16);
  g.fillRect(w * 0.42, -h * 0.755, w * 0.045, h * 0.16);
  // Front tyres peek out at the sides; rear tyres are drawn over the body.
  wheel(g, -w * 0.42, -h * 0.32, w * 0.13, h * 0.28, tyre, hub, steer);
  wheel(g, w * 0.42, -h * 0.32, w * 0.13, h * 0.28, tyre, hub, steer);

  // Chassis / body shell with a lighter top deck and racing stripe.
  roundRect(g, -w * 0.40, -h * 0.46, w * 0.80, h * 0.34, w * 0.10);
  g.fillStyle = livery.body; g.fill();
  g.lineWidth = Math.max(1, w * 0.012); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
  roundRect(g, -w * 0.40, -h * 0.46, w * 0.80, h * 0.13, w * 0.09);
  g.fillStyle = livery.dark; g.fill();
  g.fillStyle = livery.accent;
  g.fillRect(-w * 0.07, -h * 0.46, w * 0.14, h * 0.34);
  // Side pods.
  for (const s of [-1, 1]) {
    roundRect(g, s * w * 0.40 - (s > 0 ? 0 : w * 0.13), -h * 0.40, w * 0.13, h * 0.22, w * 0.05);
    g.fillStyle = livery.dark; g.fill();
  }
  // Exhaust pipes.
  g.fillStyle = '#57606f';
  for (const s of [-1, 1]) { ellipse(g, s * w * 0.16, -h * 0.17, w * 0.055, h * 0.045); }
  g.fillStyle = '#2f3542';
  for (const s of [-1, 1]) { ellipse(g, s * w * 0.16, -h * 0.17, w * 0.034, h * 0.028); }

  wheel(g, -w * 0.45, -h * 0.19, w * 0.19, h * 0.38, tyre, hub, steer);
  wheel(g, w * 0.45, -h * 0.19, w * 0.19, h * 0.38, tyre, hub, steer);
  // Seat back + driver torso, arms to the wheel.
  roundRect(g, -w * 0.20, -h * 0.78, w * 0.40, h * 0.42, w * 0.10);
  g.fillStyle = '#2f3542'; g.fill();
  roundRect(g, -w * 0.165, -h * 0.74, w * 0.33, h * 0.34, w * 0.09);
  g.fillStyle = livery.body; g.fill();
  g.fillStyle = livery.accent;
  g.fillRect(-w * 0.045, -h * 0.74, w * 0.09, h * 0.34);
  g.strokeStyle = livery.dark; g.lineWidth = w * 0.075; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * w * 0.15, -h * 0.66);
    g.lineTo(s * w * (0.24 + steer * 0.03), -h * 0.52);
    g.stroke();
  }
  // Steering wheel.
  g.save();
  g.translate(steer * w * 0.02, -h * 0.53);
  g.rotate(steer * 0.7);
  g.strokeStyle = '#1e272e'; g.lineWidth = w * 0.045;
  g.beginPath(); g.arc(0, 0, w * 0.095, 0, Math.PI * 2); g.stroke();
  g.lineWidth = w * 0.028;
  g.beginPath(); g.moveTo(-w * 0.095, 0); g.lineTo(w * 0.095, 0); g.stroke();
  g.restore();

  // Helmet with visor stripe and shine.
  const hy = -h * 0.86, hr = w * 0.185;
  g.beginPath(); g.arc(steer * w * 0.015, hy, hr, 0, Math.PI * 2);
  g.fillStyle = livery.helmet; g.fill();
  g.lineWidth = Math.max(1, w * 0.012); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.stroke();
  g.fillStyle = livery.accent;
  g.fillRect(steer * w * 0.015 - hr * 0.28, hy - hr, hr * 0.56, hr * 0.55);
  // Goggle strap around the back of the helmet.
  g.fillStyle = 'rgba(30,40,70,0.85)';
  roundRect(g, steer * w * 0.015 - hr * 0.98, hy - hr * 0.10, hr * 1.96, hr * 0.30, hr * 0.15);
  g.fill();
  g.fillStyle = livery.accent;
  ellipse(g, steer * w * 0.015, hy + hr * 0.05, hr * 0.20, hr * 0.13);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  ellipse(g, -hr * 0.42, hy - hr * 0.55, hr * 0.30, hr * 0.16);

  // Shield bubble.
  if (shield) {
    const pulse = 0.16 + 0.05 * Math.sin(time * 6);
    g.beginPath(); g.arc(0, -h * 0.48, w * 0.62, 0, Math.PI * 2);
    g.fillStyle = `rgba(90,200,255,${pulse})`; g.fill();
    g.lineWidth = Math.max(1.5, w * 0.02); g.strokeStyle = 'rgba(140,225,255,0.85)'; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    ellipse(g, -w * 0.30, -h * 0.85, w * 0.16, h * 0.07);
  }
  g.restore();

  // Name plate above rivals (never over the player — HUD covers that).
  if (name && !isPlayer && w > 46) {
    g.save();
    const fontPx = Math.min(19, Math.max(11, w * 0.15));
    g.font = `700 ${fontPx}px system-ui, sans-serif`;
    g.textAlign = 'center';
    const tw = g.measureText(name).width + 14;
    const ph = fontPx + 9;
    roundRect(g, x - tw / 2, y - h * 1.22 - ph, tw, ph, 7);
    g.fillStyle = 'rgba(16,14,38,0.72)'; g.fill();
    g.fillStyle = '#fff';
    g.fillText(name, x, y - h * 1.22 - ph + ph * 0.74);
    g.restore();
  }
}

function wheel(g, cx, cy, w, h, tyre, hub, steer) {
  roundRect(g, cx - w / 2, cy - h / 2, w, h, w * 0.32);
  g.fillStyle = tyre; g.fill();
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fillRect(cx - w / 2, cy - h / 2, w * 0.28, h);
  ellipse(g, cx, cy, w * 0.26, h * 0.20);
  g.fillStyle = hub; g.fill();
  g.fillStyle = '#57606f';
  ellipse(g, cx, cy, w * 0.11, h * 0.09);
}

export function ellipse(g, x, y, rx, ry) {
  g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); g.fill();
}
export function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}
