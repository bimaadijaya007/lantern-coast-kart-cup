// items.js — floating lantern item boxes and the four pickups they grant:
// Ember Boost, Tide Shield, Kelp Slick and Firework Rocket. Position-aware
// roulette: trailing racers draw stronger items, leaders draw defensive ones.

import { roundRect, ellipse } from './karts.js';

export const ITEMS = {
  boost:  { label: 'EMBER BOOST', icon: '▲', color: '#ff8c1a', blurb: 'Flame burst of speed' },
  shield: { label: 'TIDE SHIELD', icon: '◉', color: '#38b6ff', blurb: 'Blocks one hit' },
  slick:  { label: 'KELP SLICK',  icon: '≈', color: '#2ed573', blurb: 'Drop a slippery trap' },
  rocket: { label: 'FIREWORK',    icon: '✦', color: '#ff4757', blurb: 'Homes on the kart ahead' },
};
export const ITEM_KEYS = Object.keys(ITEMS);

/** Weighted draw by race position (1 = leading … 8 = last). */
export function rollItem(position, rnd) {
  const table = position <= 2
    ? [['shield', 4], ['slick', 4], ['boost', 2], ['rocket', 1]]
    : position <= 5
      ? [['boost', 4], ['rocket', 3], ['shield', 2], ['slick', 2]]
      : [['boost', 5], ['rocket', 4], ['shield', 1], ['slick', 1]];
  const total = table.reduce((s, [, w]) => s + w, 0);
  let pick = rnd() * total;
  for (const [key, w] of table) { pick -= w; if (pick <= 0) return key; }
  return 'boost';
}

/**
 * Draw one floating item lantern-box: a glowing paper cube with a "?" glyph,
 * bobbing and slowly spinning, halo ring underneath. (x, y) is its centre,
 * `size` its width in pixels.
 */
export function drawItemBox(g, x, y, size, time, seed = 0) {
  const bob = Math.sin(time * 2.6 + seed * 1.3) * size * 0.10;
  const cy = y + bob;
  const squash = 0.86 + 0.14 * Math.cos(time * 2.2 + seed);
  g.save();
  // Halo on the road below.
  g.fillStyle = 'rgba(255,190,70,0.30)';
  ellipse(g, x, y + size * 0.85, size * 0.62, size * 0.17);
  // Glow.
  const glow = g.createRadialGradient(x, cy, size * 0.1, x, cy, size * 1.15);
  glow.addColorStop(0, 'rgba(255,205,90,0.55)');
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = glow;
  g.beginPath(); g.arc(x, cy, size * 1.15, 0, Math.PI * 2); g.fill();
  // Cube faces (front + top + side) in warm lantern paper tones.
  const w = size * squash, h = size;
  const top = size * 0.24;
  g.fillStyle = '#ffb347';
  g.beginPath();
  g.moveTo(x - w / 2, cy - h / 2);
  g.lineTo(x - w / 2 + top, cy - h / 2 - top);
  g.lineTo(x + w / 2 + top, cy - h / 2 - top);
  g.lineTo(x + w / 2, cy - h / 2);
  g.closePath(); g.fill();
  g.fillStyle = '#e07b24';
  g.beginPath();
  g.moveTo(x + w / 2, cy - h / 2);
  g.lineTo(x + w / 2 + top, cy - h / 2 - top);
  g.lineTo(x + w / 2 + top, cy + h / 2 - top);
  g.lineTo(x + w / 2, cy + h / 2);
  g.closePath(); g.fill();
  const face = g.createLinearGradient(x, cy - h / 2, x, cy + h / 2);
  face.addColorStop(0, '#ffe29a');
  face.addColorStop(0.55, '#ffc94d');
  face.addColorStop(1, '#ff9f2e');
  roundRect(g, x - w / 2, cy - h / 2, w, h, size * 0.10);
  g.fillStyle = face; g.fill();
  g.lineWidth = Math.max(1.5, size * 0.045);
  g.strokeStyle = '#b85c14'; g.stroke();
  // Paper ribs + glyph.
  g.strokeStyle = 'rgba(184,92,20,0.45)';
  g.lineWidth = Math.max(1, size * 0.03);
  for (const f of [-0.25, 0.25]) {
    g.beginPath(); g.moveTo(x + w * f, cy - h / 2 + 3); g.lineTo(x + w * f, cy + h / 2 - 3); g.stroke();
  }
  g.fillStyle = '#7a2d0e';
  g.font = `900 ${size * 0.62}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('?', x, cy + size * 0.03);
  g.restore();
}

/** Draw a dropped kelp slick: dark glossy puddle with green fronds. */
export function drawSlick(g, x, y, w) {
  g.save();
  g.fillStyle = 'rgba(18,60,44,0.88)';
  ellipse(g, x, y, w * 0.5, w * 0.16);
  g.fillStyle = 'rgba(46,213,115,0.75)';
  ellipse(g, x - w * 0.18, y - w * 0.02, w * 0.20, w * 0.055);
  ellipse(g, x + w * 0.16, y + w * 0.02, w * 0.16, w * 0.045);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  ellipse(g, x - w * 0.08, y - w * 0.045, w * 0.13, w * 0.03);
  g.restore();
}

/** Draw a homing firework rocket with a spark trail. Angle in radians. */
export function drawRocket(g, x, y, size, angle, time) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  for (let i = 1; i <= 5; i++) {
    g.fillStyle = `rgba(255,${170 - i * 22},60,${0.75 - i * 0.13})`;
    ellipse(g, -size * 0.55 - i * size * 0.30,
      Math.sin(time * 30 + i * 2) * size * 0.08, size * (0.20 - i * 0.025), size * (0.13 - i * 0.018));
  }
  g.fillStyle = '#ff4757';
  roundRect(g, -size * 0.55, -size * 0.20, size * 1.0, size * 0.40, size * 0.18); g.fill();
  g.fillStyle = '#ffd32a';
  g.beginPath();
  g.moveTo(size * 0.45, -size * 0.20);
  g.lineTo(size * 0.95, 0);
  g.lineTo(size * 0.45, size * 0.20);
  g.closePath(); g.fill();
  g.fillStyle = '#3742fa';
  g.beginPath();
  g.moveTo(-size * 0.55, -size * 0.20); g.lineTo(-size * 0.85, -size * 0.48); g.lineTo(-size * 0.35, -size * 0.20);
  g.moveTo(-size * 0.55, size * 0.20); g.lineTo(-size * 0.85, size * 0.48); g.lineTo(-size * 0.35, size * 0.20);
  g.fill();
  g.fillStyle = '#fff';
  ellipse(g, size * 0.05, 0, size * 0.13, size * 0.13);
  g.restore();
}
