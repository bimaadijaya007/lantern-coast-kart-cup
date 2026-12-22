// track.js — Lantern Coast circuit: segment road, curves, hills, roadside dressing.
// The circuit is a closed loop of fixed-length segments. Each segment knows its
// curve, its world Y at both ends, which roadside sprites stand beside it, and
// whether an item row or a dropped slick sits on it.

export const SEG_LEN = 200;          // world units per segment
export const RUMBLE = 3;             // segments per rumble-strip colour band
export const ROAD_W = 2100;          // half-width of the asphalt in world units
export const LANES = 3;

const lastY = (segs) => (segs.length === 0 ? 0 : segs[segs.length - 1].p2.world.y);

function addSegment(segs, curve, y) {
  const n = segs.length;
  segs.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segs), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],       // {kind, offset, scale, hue} offset in road-half-widths
    itemRow: false,    // a row of floating item lanterns crosses here
    slicks: [],        // dropped oil slicks {offset, owner}
    fog: 0, clip: 0, looped: false,
    color: Math.floor(n / RUMBLE) % 2,
  });
}

function addRoad(segs, enter, hold, leave, curve, dy) {
  const startY = lastY(segs);
  const endY = startY + dy * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++)
    addSegment(segs, curve * (n / enter), startY + (endY - startY) * easeInOut(n / total));
  for (let n = 0; n < hold; n++)
    addSegment(segs, curve, startY + (endY - startY) * easeInOut((enter + n) / total));
  for (let n = 0; n < leave; n++)
    addSegment(segs, curve * (1 - n / leave), startY + (endY - startY) * easeInOut((enter + hold + n) / total));
}
const easeInOut = (t) => t * t * (3 - 2 * t);
const straight = (segs, n) => addRoad(segs, n, n, n, 0, 0);
const curveRoad = (segs, n, c, dy = 0) => addRoad(segs, n, n, n, c, dy);
const hill = (segs, n, dy) => addRoad(segs, n, n, n, 0, dy);

/** Deterministic PRNG so the circuit dressing is identical on every load. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build the Lantern Coast circuit: a sunset seaside loop — harbour straight,
 * lantern hairpin, cliff climb, festival esses, beach sweeper, home straight.
 * Returns {segments, length} where length is the full lap in world units.
 */
export function buildTrack() {
  const segs = [];
  straight(segs, 25);              // harbour straight (start/finish)
  curveRoad(segs, 30, 2, 6);       // rising right past the lighthouse
  curveRoad(segs, 30, -3, -4);     // lantern hairpin left
  hill(segs, 20, 14);              // cliff climb
  curveRoad(segs, 35, 4, -8);      // festival esses
  curveRoad(segs, 35, -4, -6);
  straight(segs, 20);              // market straight
  curveRoad(segs, 40, 3, 10);      // beach sweeper up
  curveRoad(segs, 30, -2, -12);    // drop to the shore
  hill(segs, 15, -6);
  curveRoad(segs, 30, 5, 4);       // final kink — drift country
  straight(segs, 20);              // home straight

  // Close the loop vertically: ease the last stretch back to y=0.
  const drift = lastY(segs);
  const tail = Math.min(90, segs.length - 1);
  for (let i = 0; i < tail; i++) {
    const s = segs[segs.length - tail + i];
    const t = (i + 1) / tail;
    s.p2.world.y -= drift * t;
    if (i + 1 < tail) segs[segs.length - tail + i + 1].p1.world.y = s.p2.world.y;
  }
  segs[segs.length - 1].p2.world.y = 0;

  dressTrack(segs);
  return { segments: segs, length: segs.length * SEG_LEN };
}

/** Scatter lanterns, palms, stalls, rocks and item rows along the circuit. */
function dressTrack(segs) {
  const rnd = mulberry32(20261222);
  const n = segs.length;
  for (let i = 0; i < n; i++) {
    const s = segs[i];
    // Lantern poles hug both edges every few segments, alternating warm hues.
    if (i % 4 === 0) {
      s.sprites.push({ kind: 'lantern', offset: -1.28, scale: 1, hue: (i / 4) % 3 });
      s.sprites.push({ kind: 'lantern', offset: 1.28, scale: 1, hue: (i / 4 + 1) % 3 });
    }
    // Festival bunting poles a little further out.
    if (i % 16 === 8) {
      s.sprites.push({ kind: 'bunting', offset: -1.9, scale: 1.15, hue: i % 4 });
      s.sprites.push({ kind: 'bunting', offset: 1.9, scale: 1.15, hue: (i + 2) % 4 });
    }
    // Palms, rocks, stalls, crates at seeded random spots (kept off the road).
    const r = rnd();
    const side = rnd() < 0.5 ? -1 : 1;
    if (r < 0.16) s.sprites.push({ kind: 'palm', offset: side * (2.1 + rnd() * 2.4), scale: 1.1 + rnd() * 0.9, hue: 0 });
    else if (r < 0.24) s.sprites.push({ kind: 'rock', offset: side * (1.7 + rnd() * 2.2), scale: 0.7 + rnd() * 0.9, hue: 0 });
    else if (r < 0.30) s.sprites.push({ kind: 'stall', offset: side * (2.6 + rnd() * 1.2), scale: 1.15, hue: Math.floor(rnd() * 4) });
    else if (r < 0.35) s.sprites.push({ kind: 'crate', offset: side * (1.55 + rnd() * 0.7), scale: 0.8 + rnd() * 0.5, hue: 0 });
    if (i % 9 === 4) s.sprites.push({ kind: 'sign', offset: (i % 18 === 4 ? -1 : 1) * 1.62, scale: 0.95, hue: i % 3 });
  }
  // Landmarks: lighthouse on the first rise, start arch, grandstand at home.
  segs[70].sprites.push({ kind: 'lighthouse', offset: -4.6, scale: 3.4, hue: 0 });
  segs[210].sprites.push({ kind: 'lighthouse', offset: 5.2, scale: 2.6, hue: 0 });
  segs[11].sprites.push({ kind: 'arch', offset: 0, scale: 1, hue: 0 });
  for (let i = 0; i < 8; i++) {
    const idx = 24 + i * 3;
    segs[idx].sprites.push({ kind: 'stand', offset: -3.4, scale: 1.15, hue: i % 3 });
    segs[idx + 1].sprites.push({ kind: 'stand', offset: 3.4, scale: 1.15, hue: (i + 1) % 3 });
  }
  // Item rows: five floating lantern-boxes across the road, six rows a lap.
  for (const at of [48, 150, 260, 370, 480, 590, 700, 810, 920]) {
    if (at < n) segs[at].itemRow = true;
  }
  // Chequered start/finish paint on the first segments.
  for (let i = 0; i < 3; i++) segs[i].startLine = true;
}

export const findSegment = (segments, z) =>
  segments[Math.floor(z / SEG_LEN) % segments.length];

export const wrapZ = (z, length) => ((z % length) + length) % length;

/** Percent remaining inside the segment at z (for smooth camera height). */
export const segmentPercent = (z) => (z % SEG_LEN) / SEG_LEN;

/** 2D outline of the circuit for the minimap, normalised to a 0..1 box. */
export function trackOutline(segments) {
  // Scale curvature so the loop turns exactly once, then distribute the
  // closure error so the outline ends where it starts.
  const totalCurve = segments.reduce((a, s) => a + s.curve, 0) || 1;
  const turn = (Math.PI * 2) / totalCurve;
  let x = 0, y = 0, heading = -Math.PI / 2;
  const raw = [];
  for (const s of segments) {
    heading += s.curve * turn;
    x += Math.cos(heading); y += Math.sin(heading);
    raw.push({ x, y });
  }
  const pts = raw.map((p, i) => ({
    x: p.x - (x * (i + 1)) / raw.length,
    y: p.y - (y * (i + 1)) / raw.length,
  }));
  // Moving-average smoothing so the minimap reads as a circuit, not a scribble.
  const smooth = pts.map((p, i) => {
    let sx = 0, sy = 0;
    for (let k = -18; k <= 18; k++) {
      const q = pts[(i + k + pts.length) % pts.length];
      sx += q.x; sy += q.y;
    }
    return { x: sx / 37, y: sy / 37 };
  });
  pts.length = 0; pts.push(...smooth);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  return pts.map((p) => ({
    x: 0.5 + (p.x - (minX + maxX) / 2) / span,
    y: 0.5 + (p.y - (minY + maxY) / 2) / span,
  }));
}
