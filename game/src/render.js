// render.js — pseudo-3D sunset renderer for Lantern Coast: gradient sky and
// sea, segment-projected road with rumble strips and chequered start line,
// roadside festival dressing, item lanterns, karts, HUD (position, lap,
// minimap, speedometer, item slot, drift meter) and menu overlays.

import { SEG_LEN, ROAD_W, findSegment, wrapZ, segmentPercent } from './track.js';
import { RACERS, drawKart, roundRect, ellipse, TOTAL_LAPS, MAX_SPEED, kartZ } from './karts.js';
import { ITEMS, drawItemBox, drawSlick, drawRocket } from './items.js';

export const CAM_H = 1150;
export const CAM_DEPTH = 0.84;
export const PLAYER_Z = CAM_H * CAM_DEPTH;
const DRAW_DIST = 170;
const FOG_DENSITY = 5;

const PALETTE = {
  skyTop: '#2b2a6e', skyMid: '#8e4a9e', skyLow: '#ff7e5f', horizon: '#feb47b',
  sun: '#fff3b0', sea: '#2a7f9e', seaLight: '#57b8c9',
  mountain: '#4a3a7a', mountainFar: '#6b529e',
  grassA: '#2f9e63', grassB: '#35b06e', sand: '#e8c98a',
  rumbleA: '#e63946', rumbleB: '#f8f4ec',
  roadA: '#3d4457', roadB: '#434b61', lane: '#ffe9a8',
};
const LANTERN_COLORS = ['#ffb347', '#ff6b9d', '#4ecdc4'];
const FLAG_COLORS = ['#ff4757', '#ffa502', '#2ed573', '#1e90ff', '#ff6b9d'];

/** Buttons for each menu mode; main.js hit-tests the same rectangles. */
export function menuButtons(W, H, mode) {
  if (mode === 'title') return [
    { id: 'start', label: '▶  START RACE', x: W / 2 - 170, y: H * 0.66, w: 340, h: 62 },
    { id: 'howto', label: 'HOW TO PLAY', x: W / 2 - 170, y: H * 0.66 + 78, w: 340, h: 52 },
  ];
  if (mode === 'paused') return [
    { id: 'resume', label: '▶  RESUME', x: W / 2 - 160, y: H * 0.44, w: 320, h: 58 },
    { id: 'restart', label: '↻  RESTART RACE', x: W / 2 - 160, y: H * 0.44 + 74, w: 320, h: 58 },
    { id: 'title', label: 'TITLE SCREEN', x: W / 2 - 160, y: H * 0.44 + 148, w: 320, h: 58 },
  ];
  if (mode === 'results') return [
    { id: 'again', label: '↻  RACE AGAIN', x: W / 2 - 170, y: H * 0.80, w: 340, h: 60 },
    { id: 'title', label: 'TITLE SCREEN', x: W / 2 - 170, y: H * 0.80 + 74, w: 340, h: 50 },
  ];
  return [];
}

export function render(g, W, H, st) {
  drawSky(g, W, H, st);
  const cam = projectRoad(g, W, H, st);
  drawWorldObjects(g, W, H, st, cam);
  if (st.mode !== 'title' && st.mode !== 'results') drawPlayerKart(g, W, H, st);
  if (st.mode !== 'title' && st.mode !== 'results') drawHUD(g, W, H, st);
  drawOverlays(g, W, H, st);
}

// ---------------------------------------------------------------- sky/sea
function drawSky(g, W, H, st) {
  const horizonY = H * 0.46;
  const grad = g.createLinearGradient(0, 0, 0, horizonY * 1.25);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.45, PALETTE.skyMid);
  grad.addColorStop(0.78, PALETTE.skyLow);
  grad.addColorStop(1, PALETTE.horizon);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const shift = (st.skyOffset || 0) % W;
  // Stars fading in up top.
  g.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 173.3 - shift * 0.15) % W + W) % W;
    const sy = (i * 61.7) % (H * 0.26);
    g.globalAlpha = 0.25 + 0.55 * (1 - sy / (H * 0.26));
    g.fillRect(sx, sy, 2, 2);
  }
  g.globalAlpha = 1;
  // Low sun with halo, drifting slowly against the steering.
  const sunX = W * 0.60 - shift * 0.35, sunY = horizonY - H * 0.10, sunR = H * 0.078;
  const halo = g.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 3.4);
  halo.addColorStop(0, 'rgba(255,220,150,0.75)');
  halo.addColorStop(1, 'rgba(255,160,90,0)');
  g.fillStyle = halo;
  g.beginPath(); g.arc(sunX, sunY, sunR * 3.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = PALETTE.sun;
  g.beginPath(); g.arc(sunX, sunY, sunR, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,150,90,0.55)';
  g.fillRect(sunX - sunR, sunY + sunR * 0.25, sunR * 2, sunR * 0.16);
  g.fillRect(sunX - sunR, sunY + sunR * 0.58, sunR * 2, sunR * 0.12);

  // Clouds: warm-lit puffs.
  for (let i = 0; i < 9; i++) {
    const cx = (((i * 263.7 + 90 - shift * (0.25 + i * 0.03)) % (W + 320)) + W + 320) % (W + 320) - 160;
    const cy = H * (0.07 + (i % 4) * 0.065);
    const s = 0.7 + (i % 3) * 0.35;
    g.fillStyle = 'rgba(255,170,165,0.55)';
    ellipse(g, cx, cy + 7 * s, 86 * s, 13 * s);
    ellipse(g, cx - 52 * s, cy + 9 * s, 48 * s, 10 * s);
    ellipse(g, cx + 56 * s, cy + 8 * s, 54 * s, 11 * s);
    g.fillStyle = 'rgba(255,215,200,0.75)';
    ellipse(g, cx - 26 * s, cy, 40 * s, 15 * s);
    ellipse(g, cx + 14 * s, cy - 6 * s, 48 * s, 18 * s);
    ellipse(g, cx + 52 * s, cy + 1 * s, 34 * s, 13 * s);
  }
  // Mountain silhouettes, two parallax layers.
  mountains(g, W, horizonY, shift * 0.5, PALETTE.mountainFar, H * 0.13, 0.9);
  mountains(g, W, horizonY, shift * 0.85, PALETTE.mountain, H * 0.09, 2.1);
  // Sea strip at the horizon with sun glitter.
  g.fillStyle = PALETTE.sea;
  g.fillRect(0, horizonY, W, H * 0.045);
  g.fillStyle = PALETTE.seaLight;
  for (let i = 0; i < 46; i++) {
    const gx = sunX + Math.sin(i * 12.9) * W * 0.09;
    const gy = horizonY + 3 + (i % 7) * H * 0.006;
    g.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(st.time * 2 + i));
    g.fillRect(gx, gy, 14 + (i % 5) * 7, 2.2);
  }
  g.globalAlpha = 1;
  // Distant festival lanterns strung along the shore.
  for (let i = 0; i < 26; i++) {
    const lx = (((i * 97.3 - shift * 0.9) % (W + 80)) + W + 80) % (W + 80) - 40;
    const ly = horizonY - 6 - Math.sin(i * 1.7) * 7;
    g.fillStyle = LANTERN_COLORS[i % 3];
    ellipse(g, lx, ly, 4.5, 5.5);
  }
}

function mountains(g, W, baseY, shift, color, height, seed) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, baseY);
  for (let x = 0; x <= W; x += 16) {
    const t = (x + shift) / W;
    const y = baseY - height * (0.35
      + 0.4 * Math.abs(Math.sin(t * 9.4 + seed))
      + 0.25 * Math.abs(Math.sin(t * 23.7 + seed * 2)));
    g.lineTo(x, y);
  }
  g.lineTo(W, baseY);
  g.closePath(); g.fill();
}

// ------------------------------------------------------------------- road
function project(p, camX, camY, camZ, W, H) {
  const dz = p.world.z - camZ;
  p.camera.x = (p.world.x || 0) - camX;
  p.camera.y = p.world.y - camY;
  p.camera.z = dz;
  p.screen.scale = CAM_DEPTH / Math.max(1, dz);
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}

function polygon(g, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  const cx = (v) => Math.max(-2400, Math.min(3680, v));
  const cy = (v) => Math.max(-400, Math.min(1120, v));
  x1 = cx(x1); x2 = cx(x2); x3 = cx(x3); x4 = cx(x4);
  y1 = cy(y1); y2 = cy(y2); y3 = cy(y3); y4 = cy(y4);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4);
  g.closePath(); g.fill();
}

/** Project + paint the road; returns camera info for object placement. */
function projectRoad(g, W, H, st) {
  const { segments, length } = st.track;
  const player = st.player;
  const camZ = player.distance - PLAYER_Z;
  const base = findSegment(segments, wrapZ(camZ, length));
  const basePct = segmentPercent(wrapZ(camZ, length));
  const playerSeg = findSegment(segments, wrapZ(player.distance, length));
  const playerPct = segmentPercent(wrapZ(player.distance, length));
  const playerY = playerSeg.p1.world.y + (playerSeg.p2.world.y - playerSeg.p1.world.y) * playerPct;
  const camY = playerY + CAM_H;
  const camX = player.offset * ROAD_W;

  let maxY = H;
  let x = 0, dx = -(base.curve * basePct);
  const drawn = [];
  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(base.index + n) % segments.length];
    seg.looped = seg.index < base.index;
    seg.fog = Math.exp(-FOG_DENSITY * Math.pow(n / DRAW_DIST, 2)) ;
    seg.clip = maxY;
    // World z for this pass of the loop: the base segment starts at the
    // camera's segment boundary, each next segment one SEG_LEN further.
    const segZ = Math.floor(camZ / SEG_LEN) * SEG_LEN + n * SEG_LEN;
    seg.p1.world.z = segZ; seg.p2.world.z = segZ + SEG_LEN;
    seg.p1.world.x = x; seg.p2.world.x = x + dx;
    project(seg.p1, camX, camY, camZ, W, H);
    project(seg.p2, camX, camY, camZ, W, H);
    x += dx; dx += seg.curve;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) {
      seg.hidden = true;
      continue;
    }
    seg.hidden = false;
    drawn.push(seg);
    paintSegment(g, W, seg);
    maxY = seg.p1.screen.y;
  }
  return { camZ, baseIndex: base.index, drawn };
}

function paintSegment(g, W, seg) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const c = seg.color;
  // Ground band (festival grass with a sandy verge near the rumble).
  g.fillStyle = c ? PALETTE.grassA : PALETTE.grassB;
  g.fillRect(0, p2.y, W, p1.y - p2.y);
  const r1 = p1.w * 1.16, r2 = p2.w * 1.16;
  polygon(g, p1.x - r1 * 1.35, p1.y, p1.x + r1 * 1.35, p1.y,
             p2.x + r2 * 1.35, p2.y, p2.x - r2 * 1.35, p2.y, PALETTE.sand);
  // Rumble strips.
  const rumble = c ? PALETTE.rumbleA : PALETTE.rumbleB;
  polygon(g, p1.x - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - r2, p2.y, rumble);
  polygon(g, p1.x + p1.w, p1.y, p1.x + r1, p1.y, p2.x + r2, p2.y, p2.x + p2.w, p2.y, rumble);
  // Asphalt.
  polygon(g, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
          c ? PALETTE.roadA : PALETTE.roadB);
  if (seg.startLine) {
    // Chequered start/finish paint, 8 columns.
    const cols = 8;
    for (let i = 0; i < cols; i++) {
      const f1a = -1 + (2 * i) / cols, f1b = -1 + (2 * (i + 1)) / cols;
      polygon(g,
        p1.x + p1.w * f1a, p1.y, p1.x + p1.w * f1b, p1.y,
        p2.x + p2.w * f1b, p2.y, p2.x + p2.w * f1a, p2.y,
        (i + seg.index) % 2 ? '#f8f9fa' : '#212529');
    }
  } else if (c) {
    // Lane dashes.
    for (const f of [-1 / 3, 1 / 3]) {
      const lw1 = Math.max(1, p1.w * 0.018), lw2 = Math.max(1, p2.w * 0.018);
      polygon(g, p1.x + p1.w * f - lw1, p1.y, p1.x + p1.w * f + lw1, p1.y,
                 p2.x + p2.w * f + lw2, p2.y, p2.x + p2.w * f - lw2, p2.y, PALETTE.lane);
    }
  }
  // Warm sunset fog toward the horizon.
  if (seg.fog < 0.98) {
    g.fillStyle = `rgba(255,150,110,${(1 - seg.fog) * 0.55})`;
    g.fillRect(0, p2.y, W, p1.y - p2.y);
  }
}

// ------------------------------------------------------- sprites & racers
function drawWorldObjects(g, W, H, st, cam) {
  const { segments, length } = st.track;
  // Karts grouped by the segment they occupy, so painter's order is right.
  const kartsBySeg = new Map();
  for (const kart of st.karts) {
    if (kart.isPlayer) continue;
    const rel = kart.distance - st.player.distance;
    if (rel < -PLAYER_Z + 250 || rel > DRAW_DIST * SEG_LEN * 0.92) continue;
    const idx = findSegment(segments, kartZ(kart, length)).index;
    if (!kartsBySeg.has(idx)) kartsBySeg.set(idx, []);
    kartsBySeg.get(idx).push(kart);
  }
  const rocketsBySeg = new Map();
  for (const r of st.rockets || []) {
    const idx = findSegment(segments, wrapZ(r.distance, length)).index;
    if (!rocketsBySeg.has(idx)) rocketsBySeg.set(idx, []);
    rocketsBySeg.get(idx).push(r);
  }

  for (let n = cam.drawn.length - 1; n >= 0; n--) {
    const seg = cam.drawn[n];
    const p1 = seg.p1.screen;
    // Roadside sprites.
    for (const spr of seg.sprites) {
      const scale = seg.p1.screen.scale;
      // Roadside dressing right beside the camera would fill the frame.
      if (spr.kind !== 'arch' && seg.p1.camera.z < 1500) continue;
      if (['sign', 'stall', 'stand', 'crate'].includes(spr.kind) && seg.p1.camera.z < 4500) continue;
      const destX = p1.x + scale * spr.offset * ROAD_W * W / 2;
      drawSprite(g, spr, destX, p1.y, scale, W, H, seg.clip, st.time);
    }
    // Dropped slicks.
    for (const slick of seg.slicks) {
      const scale = seg.p1.screen.scale;
      const destX = p1.x + scale * slick.offset * ROAD_W * W / 2;
      drawSlick(g, destX, p1.y, scale * 1500 * W / 2);
    }
    // Item row: five floating lantern-boxes.
    if (seg.itemRow) {
      const scale = seg.p1.screen.scale;
      const size = scale * 520 * W / 2;
      if (size > 7) {
        for (let i = -2; i <= 2; i++) {
          const destX = p1.x + scale * (i * 0.42) * ROAD_W * W / 2;
          const destY = p1.y - scale * 1020 * H / 2;
          g.save();
          g.beginPath(); g.rect(0, 0, W, seg.clip); g.clip();
          drawItemBox(g, destX, destY, size, st.time, seg.index + i);
          g.restore();
        }
      }
    }
    // Rockets.
    for (const r of rocketsBySeg.get(seg.index) || []) {
      const scale = seg.p1.screen.scale;
      const destX = p1.x + scale * r.offset * ROAD_W * W / 2;
      const destY = p1.y - scale * 800 * H / 2;
      drawRocket(g, destX, destY, Math.max(10, scale * 760 * W / 2), -Math.PI / 3, st.time);
    }
    // Rival karts.
    for (const kart of kartsBySeg.get(seg.index) || []) {
      const rel = kart.distance - st.player.distance;
      const camRel = rel + PLAYER_Z;
      const scale = CAM_DEPTH / Math.max(60, camRel);
      const pct = segmentPercent(wrapZ(kart.distance, length));
      const cx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct;
      const cy = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
      const roadHalf = seg.p1.screen.w + (seg.p2.screen.w - seg.p1.screen.w) * pct;
      const destX = cx + kart.offset * roadHalf;
      const kartW = Math.max(8, scale * 980 * W / 2);
      g.save();
      g.beginPath(); g.rect(0, 0, W, seg.clip + kartW * 0.1); g.clip();
      drawKart(g, destX, cy, kartW, RACERS[kart.index], {
        steer: kart.steer,
        drift: kart.drifting > 0.15 ? kart.driftDir : 0,
        boost: kart.boostTime > 0,
        shield: kart.shieldTime > 0,
        spin: kart.spinTime,
        name: st.mode === 'title' ? '' : kart.name,
        time: st.time, bobSeed: kart.index * 2.3,
      });
      g.restore();
    }
  }
}

function drawSprite(g, spr, x, groundY, scale, W, H, clipY, time) {
  const u = scale * W / 2;               // pixels per world unit (x)
  const v = scale * H / 2;               // pixels per world unit (y)
  if (u * 1000 < 3) return;
  g.save();
  g.beginPath(); g.rect(0, 0, W, clipY); g.clip();
  const s = spr.scale;
  switch (spr.kind) {
    case 'lantern': {
      const hgt = 1500 * v * s, wid = 520 * u * s;
      g.strokeStyle = '#4a2c3a'; g.lineWidth = Math.max(1.5, 46 * u);
      g.beginPath(); g.moveTo(x, groundY); g.lineTo(x, groundY - hgt); g.stroke();
      const dir = spr.offset < 0 ? 1 : -1;
      g.beginPath(); g.moveTo(x, groundY - hgt);
      g.lineTo(x + dir * wid * 0.75, groundY - hgt * 0.97); g.stroke();
      const lx = x + dir * wid * 0.75, ly = groundY - hgt * 0.86;
      const col = LANTERN_COLORS[spr.hue % 3];
      const glow = g.createRadialGradient(lx, ly, 2, lx, ly, wid * 0.85);
      glow.addColorStop(0, 'rgba(255,205,110,0.65)');
      glow.addColorStop(1, 'rgba(255,160,60,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(lx, ly, wid * 0.85, 0, Math.PI * 2); g.fill();
      g.fillStyle = col;
      ellipse(g, lx, ly, wid * 0.30, hgt * 0.105);
      g.strokeStyle = 'rgba(90,30,10,0.55)'; g.lineWidth = Math.max(1, 18 * u);
      for (const f of [-0.16, 0, 0.16]) {
        g.beginPath();
        g.ellipse(lx + wid * f, ly, wid * 0.30 * Math.sqrt(1 - (f / 0.3) ** 2) * 0.55, hgt * 0.105, 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = '#5a2d16';
      g.fillRect(lx - wid * 0.12, ly - hgt * 0.125, wid * 0.24, hgt * 0.03);
      g.fillRect(lx - wid * 0.12, ly + hgt * 0.095, wid * 0.24, hgt * 0.03);
      break;
    }
    case 'palm': {
      const hgt = 2500 * v * s;
      const lean = (spr.offset < 0 ? 1 : -1) * 320 * u * s;
      g.strokeStyle = '#7a4a2b'; g.lineWidth = Math.max(2, 130 * u * s); g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, groundY);
      g.quadraticCurveTo(x + lean * 0.3, groundY - hgt * 0.6, x + lean, groundY - hgt);
      g.stroke();
      g.strokeStyle = '#1e9e62'; g.lineWidth = Math.max(2, 90 * u * s);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 1.5 + 0.4;
        const ex = x + lean + Math.cos(a) * 950 * u * s;
        const ey = groundY - hgt - Math.sin(a) * 420 * v * s + 260 * v * s;
        g.beginPath();
        g.moveTo(x + lean, groundY - hgt);
        g.quadraticCurveTo(x + lean + Math.cos(a) * 600 * u * s, groundY - hgt - Math.sin(a) * 520 * v * s, ex, ey);
        g.stroke();
      }
      g.fillStyle = '#8a5a2b';
      ellipse(g, x + lean - 90 * u * s, groundY - hgt + 60 * v, 110 * u * s, 100 * v * s);
      ellipse(g, x + lean + 100 * u * s, groundY - hgt + 70 * v, 110 * u * s, 100 * v * s);
      break;
    }
    case 'rock': {
      const w = 1300 * u * s, h = 750 * v * s;
      g.fillStyle = '#8d7d9e';
      g.beginPath();
      g.moveTo(x - w / 2, groundY);
      g.lineTo(x - w * 0.28, groundY - h * 0.75);
      g.lineTo(x + w * 0.05, groundY - h);
      g.lineTo(x + w * 0.38, groundY - h * 0.6);
      g.lineTo(x + w / 2, groundY);
      g.closePath(); g.fill();
      g.fillStyle = '#a793bd';
      g.beginPath();
      g.moveTo(x - w * 0.28, groundY - h * 0.75);
      g.lineTo(x + w * 0.05, groundY - h);
      g.lineTo(x + w * 0.12, groundY);
      g.lineTo(x - w * 0.2, groundY);
      g.closePath(); g.fill();
      break;
    }
    case 'stall': {
      const w = 2300 * u * s, h = 1650 * v * s;
      const col = FLAG_COLORS[spr.hue % 4];
      g.fillStyle = '#6e4525';
      g.fillRect(x - w / 2, groundY - h * 0.55, w, h * 0.55);
      g.fillStyle = '#8a5a33';
      g.fillRect(x - w / 2, groundY - h * 0.55, w, h * 0.10);
      // Striped awning.
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#f8f4ec' : col;
        const ax = x - w * 0.58 + (i * w * 1.16) / 6;
        g.beginPath();
        g.moveTo(ax, groundY - h * 0.62);
        g.lineTo(ax + w * 0.10, groundY - h);
        g.lineTo(ax + w * 0.10 + (w * 1.16) / 6, groundY - h);
        g.lineTo(ax + (w * 1.16) / 6, groundY - h * 0.62);
        g.closePath(); g.fill();
      }
      // Goods + hanging lanterns.
      for (let i = 0; i < 5; i++) {
        g.fillStyle = FLAG_COLORS[(i + spr.hue) % 5];
        ellipse(g, x - w * 0.36 + i * w * 0.18, groundY - h * 0.47, w * 0.07, h * 0.07);
      }
      g.fillStyle = '#ffb347';
      ellipse(g, x - w * 0.5, groundY - h * 0.72, w * 0.05, h * 0.07);
      ellipse(g, x + w * 0.5, groundY - h * 0.72, w * 0.05, h * 0.07);
      break;
    }
    case 'crate': {
      const w = 800 * u * s, h = 700 * v * s;
      g.fillStyle = '#a9743f';
      g.fillRect(x - w / 2, groundY - h, w, h);
      g.strokeStyle = '#7a4f27'; g.lineWidth = Math.max(1.5, 40 * u);
      g.strokeRect(x - w / 2, groundY - h, w, h);
      g.beginPath();
      g.moveTo(x - w / 2, groundY - h); g.lineTo(x + w / 2, groundY);
      g.moveTo(x + w / 2, groundY - h); g.lineTo(x - w / 2, groundY);
      g.stroke();
      break;
    }
    case 'sign': {
      const h = 1250 * v * s, w = 950 * u * s;
      g.strokeStyle = '#4a2c3a'; g.lineWidth = Math.max(2, 70 * u);
      g.beginPath(); g.moveTo(x, groundY); g.lineTo(x, groundY - h); g.stroke();
      roundRect(g, x - w / 2, groundY - h, w, h * 0.42, 60 * u);
      g.fillStyle = FLAG_COLORS[spr.hue % 5]; g.fill();
      g.lineWidth = Math.max(1.5, 36 * u); g.strokeStyle = '#fff3d6'; g.stroke();
      g.fillStyle = '#fff';
      g.font = `900 ${h * 0.30}px system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(['★', '♪', '❀'][spr.hue % 3], x, groundY - h * 0.78);
      break;
    }
    case 'bunting': {
      const h = 2100 * v * s, w = 1500 * u * s;
      g.strokeStyle = '#4a2c3a'; g.lineWidth = Math.max(2, 60 * u);
      g.beginPath(); g.moveTo(x, groundY); g.lineTo(x, groundY - h); g.stroke();
      const dir = spr.offset < 0 ? 1 : -1;
      for (let i = 0; i < 6; i++) {
        const t = i / 6;
        const fx = x + dir * w * t;
        const fy = groundY - h + Math.sin(t * Math.PI) * h * 0.16;
        g.fillStyle = FLAG_COLORS[(i + spr.hue) % 5];
        g.beginPath();
        g.moveTo(fx, fy);
        g.lineTo(fx + dir * w / 6, fy + Math.sin((t + 1 / 6) * Math.PI) * h * 0.02);
        g.lineTo(fx + dir * w / 12, fy + h * 0.17);
        g.closePath(); g.fill();
      }
      break;
    }
    case 'lighthouse': {
      const h = 8200 * v * s, w = 1900 * u * s;
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i % 2 ? '#e63946' : '#f8f4ec';
        const yTop = groundY - h * (0.14 + i * 0.15);
        const wTop = w * (0.52 - i * 0.045), wBot = w * (0.52 - (i - 1) * 0.045);
        g.beginPath();
        g.moveTo(x - wBot / 2, yTop + h * 0.15);
        g.lineTo(x - wTop / 2, yTop);
        g.lineTo(x + wTop / 2, yTop);
        g.lineTo(x + wBot / 2, yTop + h * 0.15);
        g.closePath(); g.fill();
      }
      g.fillStyle = '#2f3542';
      g.fillRect(x - w * 0.20, groundY - h * 0.97, w * 0.40, h * 0.09);
      const beam = 0.5 + 0.5 * Math.sin(time * 0.9);
      const glow = g.createRadialGradient(x, groundY - h * 0.92, 2, x, groundY - h * 0.92, w * 1.5);
      glow.addColorStop(0, `rgba(255,240,180,${0.55 + beam * 0.3})`);
      glow.addColorStop(1, 'rgba(255,220,140,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(x, groundY - h * 0.92, w * 1.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffe9a8';
      ellipse(g, x, groundY - h * 0.92, w * 0.13, h * 0.035);
      g.fillStyle = '#3742fa';
      g.beginPath();
      g.moveTo(x - w * 0.24, groundY - h * 0.97);
      g.lineTo(x, groundY - h * 1.06);
      g.lineTo(x + w * 0.24, groundY - h * 0.97);
      g.closePath(); g.fill();
      break;
    }
    case 'stand': {
      const w = 3100 * u * s, h = 1850 * v * s;
      g.fillStyle = '#5a4a8a';
      g.fillRect(x - w / 2, groundY - h * 0.72, w, h * 0.72);
      // Crowd dots in tiered rows.
      for (let row = 0; row < 4; row++) {
        for (let i = 0; i < 16; i++) {
          const cx = x - w * 0.46 + (i / 15) * w * 0.92;
          const cy = groundY - h * (0.16 + row * 0.15) + Math.sin(time * 5 + i * 1.3 + row) * h * 0.012;
          g.fillStyle = FLAG_COLORS[(i * 3 + row * 7 + spr.hue) % 5];
          ellipse(g, cx, cy, w * 0.020, h * 0.045);
        }
      }
      // Roof + banner.
      g.fillStyle = FLAG_COLORS[spr.hue % 5];
      g.beginPath();
      g.moveTo(x - w * 0.56, groundY - h * 0.72);
      g.lineTo(x - w * 0.44, groundY - h);
      g.lineTo(x + w * 0.44, groundY - h);
      g.lineTo(x + w * 0.56, groundY - h * 0.72);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.font = `900 ${h * 0.17}px system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (w > 130) g.fillText('LANTERN CUP', x, groundY - h * 0.85);
      break;
    }
    case 'arch': {
      // Start/finish gantry spanning the road (x is road centre here).
      const roadHalf = ROAD_W * u;
      const h = 2650 * v;
      const postW = Math.max(3, 240 * u);
      for (const side of [-1, 1]) {
        const px = x + side * roadHalf * 1.22;
        g.fillStyle = '#3742fa';
        g.fillRect(px - postW / 2, groundY - h, postW, h);
        g.fillStyle = '#ffd32a';
        for (let i = 0; i < 5; i++) g.fillRect(px - postW / 2, groundY - h + i * h * 0.2, postW, h * 0.09);
        g.fillStyle = '#ffb347';
        ellipse(g, px, groundY - h - 130 * v, 200 * u, 240 * v);
      }
      const bannerY = groundY - h;
      const bannerH = 620 * v;
      roundRect(g, x - roadHalf * 1.28, bannerY, roadHalf * 2.56, bannerH, 90 * u);
      g.fillStyle = '#1d1b4b'; g.fill();
      g.lineWidth = Math.max(2, 55 * u); g.strokeStyle = '#ffd32a'; g.stroke();
      // Chequer trim.
      const sq = bannerH * 0.20;
      for (let i = 0; i < Math.floor(roadHalf * 2.56 / sq); i++) {
        g.fillStyle = i % 2 ? '#f8f9fa' : '#212529';
        g.fillRect(x - roadHalf * 1.28 + i * sq, bannerY + bannerH - sq, sq, sq);
      }
      g.fillStyle = '#fff3d6';
      g.font = `900 ${bannerH * 0.52}px system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🏮 LANTERN COAST KART CUP 🏮', x, bannerY + bannerH * 0.40);
      break;
    }
  }
  g.restore();
}

function drawPlayerKart(g, W, H, st) {
  const p = st.player;
  const kartW = W * 0.205;
  const lean = p.steer * W * 0.012 + (p.drifting > 0 ? p.driftDir * W * 0.008 : 0);
  const shake = st.offRoad && p.speed > MAX_SPEED * 0.2
    ? Math.sin(st.time * 47) * 3.2 : 0;
  // Boost speed lines.
  if (p.boostTime > 0) {
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + st.time * 3;
      const r0 = H * 0.34, r1 = H * (0.44 + 0.08 * Math.sin(st.time * 20 + i));
      g.beginPath();
      g.moveTo(W / 2 + Math.cos(a) * r0 * 1.5, H * 0.52 + Math.sin(a) * r0);
      g.lineTo(W / 2 + Math.cos(a) * r1 * 1.5, H * 0.52 + Math.sin(a) * r1);
      g.stroke();
    }
  }
  drawKart(g, W / 2 + lean, H * 0.968 + shake, kartW, RACERS[0], {
    steer: p.steer,
    drift: p.drifting > 0.05 ? p.driftDir : 0,
    boost: p.boostTime > 0,
    shield: p.shieldTime > 0,
    spin: p.spinTime,
    isPlayer: true,
    time: st.time,
  });
}

// -------------------------------------------------------------------- HUD
function panel(g, x, y, w, h, r = 14) {
  roundRect(g, x, y, w, h, r);
  g.fillStyle = 'rgba(18,16,48,0.72)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,211,106,0.75)'; g.stroke();
}

function drawHUD(g, W, H, st) {
  const p = st.player;
  g.textBaseline = 'alphabetic';
  // Position — big, top-left.
  panel(g, 18, 16, 168, 96);
  g.fillStyle = '#ffd32a';
  g.font = '900 62px system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText(`${st.position}`, 36, 82);
  g.font = '800 26px system-ui, sans-serif';
  g.fillStyle = '#fff';
  g.fillText(ordinalSuffix(st.position), 36 + (st.position > 9 ? 72 : 40), 82);
  g.font = '700 17px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillText('/ 8 RACERS', 36, 104);
  // Live standings mini-list under position.
  panel(g, 18, 122, 168, 8 * 21 + 14, 12);
  st.standings.forEach((kart, i) => {
    const y = 146 + i * 21;
    g.fillStyle = RACERS[kart.index].body;
    ellipse(g, 38, y - 5, 6, 6);
    g.font = `${kart.isPlayer ? '900' : '700'} 15px system-ui, sans-serif`;
    g.fillStyle = kart.isPlayer ? '#ffd32a' : '#fff';
    g.fillText(`${i + 1}. ${kart.name}`, 52, y);
  });

  // Lap + race time, top-right.
  panel(g, W - 216, 16, 198, 96);
  g.textAlign = 'right';
  g.fillStyle = '#fff';
  g.font = '800 20px system-ui, sans-serif';
  g.fillText('LAP', W - 118, 46);
  g.fillStyle = '#ffd32a';
  g.font = '900 44px system-ui, sans-serif';
  g.fillText(`${st.lap}/${TOTAL_LAPS}`, W - 36, 52);
  g.font = '700 21px ui-monospace, monospace';
  g.fillStyle = '#fff';
  g.fillText(formatTime(st.raceTime), W - 36, 88);
  g.font = '600 14px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText(st.bestLap ? `BEST ${formatTime(st.bestLap)}` : 'BEST --:--.-', W - 36, 106);

  // Minimap, right side under lap panel.
  const mapS = 168, mapX = W - 216, mapY = 122;
  panel(g, mapX, mapY, 198, mapS + 12, 12);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 5; g.lineJoin = 'round';
  g.beginPath();
  st.outline.forEach((pt, i) => {
    const px = mapX + 18 + pt.x * 162, py = mapY + 8 + pt.y * mapS;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  });
  g.closePath(); g.stroke();
  g.strokeStyle = '#3d4457'; g.lineWidth = 2.4; g.stroke();
  // Start tick.
  const s0 = st.outline[0];
  g.fillStyle = '#fff';
  g.fillRect(mapX + 14 + s0.x * 162, mapY + 4 + s0.y * mapS, 9, 9);
  for (const kart of [...st.karts].sort((a, b) => a.isPlayer - b.isPlayer)) {
    const idx = Math.floor(((kart.distance % st.track.length) + st.track.length)
      / st.track.length * st.outline.length) % st.outline.length;
    const pt = st.outline[idx];
    const px = mapX + 18 + pt.x * 162, py = mapY + 8 + pt.y * mapS;
    g.fillStyle = RACERS[kart.index].body;
    ellipse(g, px, py, kart.isPlayer ? 7 : 5, kart.isPlayer ? 7 : 5);
    g.lineWidth = 2; g.strokeStyle = kart.isPlayer ? '#ffd32a' : '#141230';
    g.beginPath(); g.arc(px, py, kart.isPlayer ? 7 : 5, 0, Math.PI * 2); g.stroke();
  }

  // Item slot, bottom-left.
  const slot = 104;
  panel(g, 18, H - slot - 18, slot + 66, slot + 8, 16);
  roundRect(g, 30, H - slot - 6, slot - 16, slot - 16, 12);
  g.fillStyle = p.item ? 'rgba(255,190,70,0.25)' : 'rgba(255,255,255,0.08)';
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = p.item ? '#ffd32a' : 'rgba(255,255,255,0.35)';
  g.stroke();
  g.textAlign = 'center';
  if (p.item) {
    const item = ITEMS[p.item];
    const pulse = 1 + 0.06 * Math.sin(st.time * 6);
    g.fillStyle = item.color;
    g.font = `900 ${52 * pulse}px system-ui, sans-serif`;
    g.fillText(item.icon, 30 + (slot - 16) / 2, H - slot + 52);
    g.font = '800 14px system-ui, sans-serif';
    g.fillStyle = '#fff';
    wrapLabel(g, item.label, 30 + (slot - 16) / 2, H - 34, slot - 8);
  } else {
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.font = '900 40px system-ui, sans-serif';
    g.fillText('?', 30 + (slot - 16) / 2, H - slot + 50);
    g.font = '700 13px system-ui, sans-serif';
    g.fillText('NO ITEM', 30 + (slot - 16) / 2, H - 34);
  }
  g.font = '700 14px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.textAlign = 'left';
  g.fillText('SPACE', 128, H - 66);
  g.fillText('to use', 128, H - 46);

  // Drift-boost meter above the item slot.
  if (p.drifting > 0.05 || st.driftCharge > 0.02) {
    const mw = 196;
    panel(g, 18, H - slot - 70, mw, 42, 10);
    const charge = Math.min(1, st.driftCharge);
    g.font = '800 13px system-ui, sans-serif';
    g.fillStyle = '#fff'; g.textAlign = 'left';
    g.fillText(charge >= 1 ? 'DRIFT BOOST READY!' : 'DRIFT CHARGE', 28, H - slot - 52);
    roundRect(g, 26, H - slot - 46, mw - 16, 11, 6);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fill();
    roundRect(g, 26, H - slot - 46, (mw - 16) * charge, 11, 6);
    g.fillStyle = charge >= 1 ? '#ff4757' : charge > 0.55 ? '#ffa502' : '#38b6ff';
    g.fill();
  }

  // Speedometer, bottom-right.
  const cx = W - 112, cy = H - 96, rad = 78;
  panel(g, W - 212, H - 196, 194, 178, 16);
  const kmh = Math.round((p.speed / MAX_SPEED) * 148);
  const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22;
  g.lineWidth = 13; g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.beginPath(); g.arc(cx, cy, rad - 12, a0, a1); g.stroke();
  const frac = Math.min(1.12, p.speed / MAX_SPEED);
  const grad = g.createLinearGradient(cx - rad, cy, cx + rad, cy);
  grad.addColorStop(0, '#2ed573'); grad.addColorStop(0.6, '#ffa502'); grad.addColorStop(1, '#ff4757');
  g.strokeStyle = grad;
  g.beginPath(); g.arc(cx, cy, rad - 12, a0, a0 + (a1 - a0) * Math.min(1, frac)); g.stroke();
  const na = a0 + (a1 - a0) * Math.min(1, frac);
  g.strokeStyle = '#fff'; g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx - Math.cos(na) * 12, cy - Math.sin(na) * 12);
  g.lineTo(cx + Math.cos(na) * (rad - 26), cy + Math.sin(na) * (rad - 26));
  g.stroke();
  g.fillStyle = '#ffd32a'; ellipse(g, cx, cy, 8, 8);
  g.textAlign = 'center';
  g.fillStyle = '#fff';
  g.font = '900 40px system-ui, sans-serif';
  g.fillText(`${kmh}`, cx, cy + 48);
  g.font = '700 14px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillText('km/h', cx, cy + 68);
  if (p.boostTime > 0) {
    g.fillStyle = '#ff8c1a';
    g.font = '900 17px system-ui, sans-serif';
    g.fillText('🔥 BOOST!', cx, cy - rad - 2);
  }

  // Centre message (lap calls, item names, warnings).
  if (st.message && st.messageTime > 0) {
    const alpha = Math.min(1, st.messageTime / 0.35);
    g.save();
    g.globalAlpha = alpha;
    g.textAlign = 'center';
    g.font = '900 46px system-ui, sans-serif';
    g.lineWidth = 8; g.strokeStyle = 'rgba(18,14,48,0.85)';
    g.strokeText(st.message, W / 2, H * 0.30);
    g.fillStyle = '#ffd32a';
    g.fillText(st.message, W / 2, H * 0.30);
    if (st.subMessage) {
      g.font = '700 21px system-ui, sans-serif';
      g.lineWidth = 5;
      g.strokeText(st.subMessage, W / 2, H * 0.30 + 34);
      g.fillStyle = '#fff';
      g.fillText(st.subMessage, W / 2, H * 0.30 + 34);
    }
    g.restore();
  }
}

function wrapLabel(g, text, x, y, maxW) {
  const words = text.split(' ');
  if (words.length < 2 || g.measureText(text).width <= maxW) { g.fillText(text, x, y); return; }
  g.fillText(words[0], x, y - 8);
  g.fillText(words.slice(1).join(' '), x, y + 9);
}

export const ordinalSuffix = (n) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
export function formatTime(t) {
  if (!isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// --------------------------------------------------------------- overlays
function drawOverlays(g, W, H, st) {
  if (st.confetti && st.confetti.length) {
    for (const c of st.confetti) {
      g.save();
      g.translate(c.x, c.y); g.rotate(c.rot);
      g.fillStyle = c.color;
      g.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      g.restore();
    }
  }
  if (st.mode === 'title') drawTitle(g, W, H, st);
  else if (st.mode === 'countdown') drawCountdown(g, W, H, st);
  else if (st.mode === 'paused') drawPaused(g, W, H, st);
  else if (st.mode === 'results') drawResults(g, W, H, st);
  if (st.showHelp && st.mode === 'title') drawHelp(g, W, H);
}

function drawButtons(g, W, H, st, mode) {
  for (const b of menuButtons(W, H, mode)) {
    const hover = st.mouse && st.mouse.x >= b.x && st.mouse.x <= b.x + b.w
      && st.mouse.y >= b.y && st.mouse.y <= b.y + b.h;
    roundRect(g, b.x, b.y, b.w, b.h, 16);
    const grad = g.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (b.id === 'start' || b.id === 'resume' || b.id === 'again') {
      grad.addColorStop(0, hover ? '#ff7b54' : '#ff5e3a');
      grad.addColorStop(1, hover ? '#ff4757' : '#e63946');
    } else {
      grad.addColorStop(0, hover ? 'rgba(70,64,140,0.95)' : 'rgba(42,38,96,0.92)');
      grad.addColorStop(1, hover ? 'rgba(50,44,110,0.95)' : 'rgba(30,27,75,0.92)');
    }
    g.fillStyle = grad; g.fill();
    g.lineWidth = 3; g.strokeStyle = '#ffd32a'; g.stroke();
    g.fillStyle = '#fff';
    g.font = '900 25px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    g.textBaseline = 'alphabetic';
  }
}

function drawTitle(g, W, H, st) {
  // Dim the edges, keep the sunset circuit visible behind the title.
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(20,16,60,0.45)');
  grad.addColorStop(0.55, 'rgba(20,16,60,0.05)');
  grad.addColorStop(1, 'rgba(20,16,60,0.55)');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);

  g.textAlign = 'center';
  g.font = '900 30px system-ui, sans-serif';
  g.fillStyle = '#ffd32a';
  g.fillText('🏮  THE SUNSET FESTIVAL GRAND PRIX  🏮', W / 2, H * 0.13);
  g.font = '900 92px system-ui, sans-serif';
  g.lineWidth = 14; g.strokeStyle = 'rgba(29,27,75,0.9)';
  g.strokeText('LANTERN COAST', W / 2, H * 0.13 + 88);
  const titleGrad = g.createLinearGradient(0, H * 0.13, 0, H * 0.13 + 92);
  titleGrad.addColorStop(0, '#fff3b0');
  titleGrad.addColorStop(0.55, '#ffb347');
  titleGrad.addColorStop(1, '#ff6b4a');
  g.fillStyle = titleGrad;
  g.fillText('LANTERN COAST', W / 2, H * 0.13 + 88);
  g.font = '900 64px system-ui, sans-serif';
  g.lineWidth = 11;
  g.strokeText('KART CUP', W / 2, H * 0.13 + 158);
  g.fillStyle = '#7bedff';
  g.fillText('KART CUP', W / 2, H * 0.13 + 158);
  g.font = '700 22px system-ui, sans-serif';
  g.fillStyle = '#fff';
  g.lineWidth = 5; g.strokeStyle = 'rgba(29,27,75,0.8)';
  const tag = '8 racers · 3 laps · drift boosts · firework rockets — first across the line wins!';
  g.strokeText(tag, W / 2, H * 0.13 + 198);
  g.fillText(tag, W / 2, H * 0.13 + 198);

  drawButtons(g, W, H, st, 'title');
  g.font = '600 17px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.fillText('↑ / W drive · ← → steer · SHIFT drift · SPACE item · P pause · M mute', W / 2, H - 26);
}

function drawHelp(g, W, H) {
  panel(g, W / 2 - 330, H * 0.20, 660, 400, 20);
  g.textAlign = 'center';
  g.fillStyle = '#ffd32a';
  g.font = '900 34px system-ui, sans-serif';
  g.fillText('HOW TO PLAY', W / 2, H * 0.20 + 52);
  const lines = [
    ['↑ / W', 'Accelerate        ↓ / S  Brake & reverse'],
    ['← → / A D', 'Steer — hold SHIFT in a bend to drift'],
    ['SHIFT', 'Drift: charge the meter, release for a boost'],
    ['SPACE / E', 'Use your item (boost · shield · slick · firework)'],
    ['?', 'Drive through glowing lantern-boxes for items'],
    ['P / Esc', 'Pause        R  Restart        M  Mute'],
    ['', 'Grass and sand slow you down. Bump rivals to'],
    ['', 'slow them — but watch out for kelp slicks!'],
  ];
  g.font = '600 20px system-ui, sans-serif';
  lines.forEach(([key, text], i) => {
    const y = H * 0.20 + 104 + i * 38;
    g.textAlign = 'right'; g.fillStyle = '#7bedff';
    g.fillText(key, W / 2 - 24, y);
    g.textAlign = 'left'; g.fillStyle = '#fff';
    g.fillText(text, W / 2 + 6, y);
  });
  g.textAlign = 'center';
  g.font = '700 17px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.fillText('Click anywhere to close', W / 2, H * 0.20 + 382);
}

function drawCountdown(g, W, H, st) {
  const n = Math.ceil(st.countdown);
  const label = st.countdown <= 0 ? 'GO!' : `${n}`;
  const frac = st.countdown - Math.floor(st.countdown);
  const scale = st.countdown <= 0 ? 1.15 : 1 + (1 - frac) * 0.25;
  g.textAlign = 'center';
  // Start lights.
  const lx = W / 2, ly = H * 0.20;
  panel(g, lx - 118, ly - 40, 236, 76, 18);
  for (let i = 0; i < 3; i++) {
    const lit = st.countdown <= 0 || n <= 3 - i;
    g.fillStyle = st.countdown <= 0 ? '#2ed573' : lit ? '#ff4757' : 'rgba(255,255,255,0.18)';
    ellipse(g, lx - 70 + i * 70, ly - 2, 24, 24);
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.beginPath(); g.arc(lx - 70 + i * 70, ly - 2, 24, 0, Math.PI * 2); g.stroke();
  }
  g.save();
  g.translate(W / 2, H * 0.42);
  g.scale(scale, scale);
  g.font = '900 150px system-ui, sans-serif';
  g.lineWidth = 18; g.strokeStyle = 'rgba(29,27,75,0.9)';
  g.strokeText(label, 0, 50);
  g.fillStyle = st.countdown <= 0 ? '#2ed573' : '#ffd32a';
  g.fillText(label, 0, 50);
  g.restore();
  g.font = '800 24px system-ui, sans-serif';
  g.fillStyle = '#fff';
  g.lineWidth = 5; g.strokeStyle = 'rgba(29,27,75,0.85)';
  const hint = 'Hold ↑ to launch — drift the bends, grab the lantern-boxes!';
  g.strokeText(hint, W / 2, H * 0.60);
  g.fillText(hint, W / 2, H * 0.60);
}

function drawPaused(g, W, H, st) {
  g.fillStyle = 'rgba(16,13,44,0.62)';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.font = '900 64px system-ui, sans-serif';
  g.lineWidth = 10; g.strokeStyle = 'rgba(29,27,75,0.9)';
  g.strokeText('⏸ PAUSED', W / 2, H * 0.34);
  g.fillStyle = '#ffd32a';
  g.fillText('⏸ PAUSED', W / 2, H * 0.34);
  drawButtons(g, W, H, st, 'paused');
}

function drawResults(g, W, H, st) {
  g.fillStyle = 'rgba(16,13,44,0.45)';
  g.fillRect(0, 0, W, H);
  const pos = st.position;
  g.textAlign = 'center';
  g.font = '900 76px system-ui, sans-serif';
  g.lineWidth = 13; g.strokeStyle = 'rgba(29,27,75,0.92)';
  const headline = pos === 1 ? '🏆 YOU WIN!' : `FINISHED ${pos}${ordinalSuffix(pos)}`;
  g.strokeText(headline, W / 2, H * 0.115);
  g.fillStyle = pos === 1 ? '#ffd32a' : '#7bedff';
  g.fillText(headline, W / 2, H * 0.115);
  g.font = '700 22px system-ui, sans-serif';
  g.fillStyle = '#fff';
  g.fillText(`Race time ${formatTime(st.raceTime)}${st.bestLap ? ` · best lap ${formatTime(st.bestLap)}` : ''}`,
    W / 2, H * 0.115 + 36);

  // Podium blocks for the top three, full table beneath.
  const top3 = st.standings.slice(0, 3);
  const heights = [128, 94, 70];
  const order = [1, 0, 2];   // draw 2nd, 1st, 3rd left-to-right
  const baseY = H * 0.16 + 232;
  order.forEach((rank, slot) => {
    const kart = top3[rank];
    if (!kart) return;
    const bx = W / 2 + (slot - 1) * 196;
    const bh = heights[rank];
    roundRect(g, bx - 86, baseY - bh, 172, bh, 10);
    g.fillStyle = ['#f5b301', '#c0c8d4', '#cd7f32'][rank]; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(29,27,75,0.8)'; g.stroke();
    g.fillStyle = '#1d1b4b';
    g.font = '900 54px system-ui, sans-serif';
    g.fillText(`${rank + 1}`, bx, baseY - bh + 62);
    drawKart(g, bx, baseY - bh - 4, 98, RACERS[kart.index], { time: st.time, bobSeed: kart.index, isPlayer: kart.isPlayer });
    g.font = '900 22px system-ui, sans-serif';
    g.fillStyle = kart.isPlayer ? '#ffd32a' : '#fff';
    g.lineWidth = 5; g.strokeStyle = 'rgba(29,27,75,0.9)';
    g.strokeText(kart.name, bx, baseY - bh - 86);
    g.fillText(kart.name, bx, baseY - bh - 86);
  });

  panel(g, W / 2 - 250, baseY + 14, 500, 8 * 24 + 14, 14);
  st.standings.forEach((kart, i) => {
    const y = baseY + 42 + i * 24;
    g.fillStyle = RACERS[kart.index].body;
    ellipse(g, W / 2 - 212, y - 6, 8, 8);
    g.textAlign = 'left';
    g.font = `${kart.isPlayer ? '900' : '700'} 20px system-ui, sans-serif`;
    g.fillStyle = kart.isPlayer ? '#ffd32a' : '#fff';
    g.fillText(`${i + 1}${ordinalSuffix(i + 1)}  ${kart.name}`, W / 2 - 190, y);
    g.textAlign = 'right';
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillText(kart.finished ? formatTime(kart.finishTime) : '—', W / 2 + 212, y);
  });
  g.textAlign = 'center';
  drawButtons(g, W, H, st, 'results');
}
