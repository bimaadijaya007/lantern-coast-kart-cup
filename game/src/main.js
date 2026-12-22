// main.js — Lantern Coast Kart Cup: game state, player physics (acceleration,
// steering, centrifugal drift, off-road drag), item effects, collisions,
// lap/position tracking, menus, input, and deterministic ?shot= staging used
// for the entry screenshots. Rendering lives in render.js.

import { buildTrack, findSegment, wrapZ, trackOutline, mulberry32, SEG_LEN } from './track.js';
import { makeKart, driveAI, rankKarts, kartLap, MAX_SPEED, TOTAL_LAPS } from './karts.js';
import { rollItem } from './items.js';
import { render, menuButtons, ordinalSuffix } from './render.js';
import { GameAudio } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
canvas.width = W; canvas.height = H;
const g = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new GameAudio();

const track = buildTrack();
const outline = trackOutline(track.segments);
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const rng = mulberry32(Number(params.get('seed')) || 20261222);

const st = {
  track, outline,
  mode: 'title',            // title | countdown | race | paused | results
  karts: [], player: null,
  time: 0, raceTime: 0, countdown: 0, lastCount: 4,
  position: 8, lap: 1, standings: [],
  message: '', subMessage: '', messageTime: 0,
  driftCharge: 0, offRoad: false, skyOffset: 0,
  rockets: [], confetti: [], showHelp: false,
  mouse: { x: -1, y: -1 }, bestLap: 0, lapStart: 0, prevLapIndex: 0,
  pickupKey: '', bumpCooldown: 0, driftSoundAt: 0,
};
const keys = new Set();

function setMessage(text, sub = '', seconds = 2.2) {
  st.message = text; st.subMessage = sub; st.messageTime = seconds;
  if (statusEl) statusEl.textContent = sub ? `${text} ${sub}` : text;
}

/** Eight karts on the grid: rivals in slots 0–6, player last in slot 7. */
function resetRace() {
  st.karts = [];
  const rivalOrder = [1, 2, 3, 4, 5, 6, 7];
  rivalOrder.forEach((racer, slot) => st.karts.push(makeKart(racer, slot)));
  st.player = makeKart(0, 9);   // back row, alone behind the field
  st.karts.push(st.player);
  for (const seg of track.segments) seg.slicks.length = 0;
  st.rockets = []; st.confetti = [];
  st.raceTime = 0; st.lap = 1; st.bestLap = 0; st.lapStart = 0;
  st.prevLapIndex = 0; st.driftCharge = 0; st.pickupKey = '';
  refreshStandings();
}

function refreshStandings() {
  st.standings = rankKarts(st.karts);
  st.position = st.standings.indexOf(st.player) + 1;
  st.lap = kartLap(st.player, track.length);
}

function startCountdown() {
  resetRace();
  st.mode = 'countdown';
  st.countdown = 3.2;
  st.lastCount = 4;
  setMessage('', '', 0);
}

// ------------------------------------------------------------- item logic
function useItem(kart) {
  const item = kart.item;
  if (!item) return;
  kart.item = null;
  if (item === 'boost') {
    kart.boostTime = Math.max(kart.boostTime, 1.7);
    if (kart.isPlayer) { audio.boost(); setMessage('EMBER BOOST!', '', 1.1); }
  } else if (item === 'shield') {
    kart.shieldTime = 7;
    if (kart.isPlayer) { audio.shield(); setMessage('TIDE SHIELD UP!', '', 1.1); }
  } else if (item === 'slick') {
    const seg = findSegment(track.segments, wrapZ(kart.distance - SEG_LEN * 2, track.length));
    seg.slicks.push({ offset: kart.offset, owner: kart.index });
    if (kart.isPlayer) { audio.slick(); setMessage('KELP SLICK DROPPED!', '', 1.1); }
  } else if (item === 'rocket') {
    const ahead = st.karts
      .filter((k) => k !== kart && k.distance > kart.distance && k.distance - kart.distance < 26000)
      .sort((a, b) => a.distance - b.distance)[0];
    st.rockets.push({
      distance: kart.distance + 500, offset: kart.offset,
      owner: kart.index, target: ahead || null, life: 4,
    });
    if (kart.isPlayer) { audio.rocket(); setMessage('FIREWORK AWAY!', '', 1.1); }
  }
}

function hitKart(kart, byWhat) {
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    if (kart.isPlayer) setMessage('SHIELD BLOCKED IT!', '', 1.4);
    return;
  }
  kart.spinTime = 1.5;
  kart.speed *= 0.22;
  kart.boostTime = 0;
  if (kart.isPlayer) { audio.hit(); setMessage(byWhat === 'slick' ? 'KELP SLICK! YOU SPIN!' : 'DIRECT HIT! YOU SPIN!', '', 1.6); }
}

function checkPickupsAndHazards(kart) {
  const seg = findSegment(track.segments, wrapZ(kart.distance, track.length));
  if (seg.itemRow && !kart.item && Math.abs(kart.offset) < 0.98 && kart.speed > 500) {
    const key = `${kart.index}:${Math.floor(kart.distance / track.length)}:${seg.index}`;
    if (kart.pickupKey !== key) {
      kart.pickupKey = key;
      const pos = rankKarts(st.karts).indexOf(kart) + 1;
      kart.item = rollItem(pos, rng);
      kart.itemTimer = 1.2 + rng() * 3.2;
      if (kart.isPlayer) {
        audio.pickup();
        setMessage('ITEM GET!', 'Press SPACE to use it', 1.3);
      }
    }
  }
  for (let i = seg.slicks.length - 1; i >= 0; i--) {
    const slick = seg.slicks[i];
    if (slick.owner !== kart.index && Math.abs(kart.offset - slick.offset) < 0.32
        && kart.speed > MAX_SPEED * 0.25 && kart.spinTime <= 0) {
      seg.slicks.splice(i, 1);
      hitKart(kart, 'slick');
    }
  }
}

function updateRockets(dt) {
  for (let i = st.rockets.length - 1; i >= 0; i--) {
    const r = st.rockets[i];
    r.life -= dt;
    r.distance += MAX_SPEED * 1.55 * dt;
    if (r.target && !r.target.finished) {
      r.offset += (r.target.offset - r.offset) * Math.min(1, dt * 3.2);
      if (r.distance >= r.target.distance - 200) {
        hitKart(r.target, 'rocket');
        if (r.owner === 0 && !r.target.isPlayer) setMessage(`HIT ${r.target.name}!`, '', 1.3);
        st.rockets.splice(i, 1);
        continue;
      }
    }
    if (r.life <= 0) st.rockets.splice(i, 1);
  }
}

// ---------------------------------------------------------- player physics
function updatePlayer(dt) {
  const p = st.player;
  const seg = findSegment(track.segments, wrapZ(p.distance, track.length));
  const speedRatio = p.speed / MAX_SPEED;
  st.offRoad = Math.abs(p.offset) > 1;

  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const driftKey = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyX');

  let top = MAX_SPEED * (p.boostTime > 0 ? 1.38 : 1);
  if (st.offRoad) top = Math.min(top, MAX_SPEED * 0.42);
  if (p.spinTime > 0) top = Math.min(top, MAX_SPEED * 0.16);

  if (up) p.speed += MAX_SPEED * 0.46 * dt * (p.boostTime > 0 ? 1.5 : 1);
  else p.speed -= MAX_SPEED * 0.20 * dt;
  if (down) p.speed -= MAX_SPEED * (p.speed > 0 ? 0.85 : 0.30) * dt;
  p.speed = Math.max(-MAX_SPEED * 0.22, Math.min(top, p.speed));
  if (!up && p.speed < 0) p.speed = Math.min(0, p.speed + MAX_SPEED * 0.4 * dt);

  const steerInput = (right ? 1 : 0) - (left ? 1 : 0);
  p.steer += (steerInput - p.steer) * Math.min(1, dt * 10);

  // Drifting: hold SHIFT while steering at speed. Charge builds; releasing
  // SHIFT (or straightening) fires a boost scaled by the charge.
  const canDrift = driftKey && steerInput !== 0 && p.speed > MAX_SPEED * 0.42 && p.spinTime <= 0;
  if (canDrift) {
    if (p.drifting === 0) p.driftDir = steerInput;
    p.drifting += dt;
    st.driftCharge = Math.min(1, p.drifting / 1.15);
    if (st.time > st.driftSoundAt) { audio.drift(); st.driftSoundAt = st.time + 0.22; }
  } else {
    if (p.drifting > 0.35) {
      p.boostTime = Math.max(p.boostTime, 0.55 + st.driftCharge * 1.15);
      audio.boost();
      if (st.driftCharge >= 0.98) setMessage('MAX DRIFT BOOST!', '', 1.0);
    }
    p.drifting = 0;
    st.driftCharge = 0;
  }

  const steerRate = (p.drifting > 0 ? 2.55 : 2.05) * Math.min(1, Math.abs(speedRatio) * 1.6 + 0.12);
  p.offset += steerInput * steerRate * dt * (p.speed < 0 ? -1 : 1);
  // Centrifugal push flings you wide in bends; drifting counters it.
  const centrifugal = seg.curve * speedRatio * speedRatio * 0.30;
  p.offset -= centrifugal * dt * (p.drifting > 0 ? 0.35 : 1);
  p.offset = Math.max(-2.35, Math.min(2.35, p.offset));
  if (Math.abs(p.offset) >= 2.35) p.speed *= 1 - dt * 0.8;

  p.distance += p.speed * dt;
  p.wheelSpin += p.speed * dt * 0.004;
  st.skyOffset += seg.curve * speedRatio * dt * 26 + steerInput * speedRatio * dt * 14;
}

function updateRace(dt) {
  st.raceTime += dt;
  const p = st.player;
  for (const kart of st.karts) {
    kart.boostTime = Math.max(0, kart.boostTime - dt);
    kart.shieldTime = Math.max(0, kart.shieldTime - dt);
    kart.spinTime = Math.max(0, kart.spinTime - dt);
  }
  updatePlayer(dt);

  for (const kart of st.karts) {
    if (kart.isPlayer || kart.finished) continue;
    const aheadSeg = findSegment(track.segments,
      wrapZ(kart.distance + SEG_LEN * 14, track.length));
    const fired = driveAI(kart, dt, {
      playerDistance: p.distance, curveAhead: aheadSeg.curve, time: st.time,
    });
    if (fired) { kart.item = fired; useItem(kart); }
  }
  for (const kart of st.karts) checkPickupsAndHazards(kart);
  updateRockets(dt);
  collideKarts(dt);

  // Lap + finish bookkeeping.
  const lapIndex = Math.floor(p.distance / track.length);
  if (lapIndex > st.prevLapIndex && lapIndex < TOTAL_LAPS) {
    const lapTime = st.raceTime - st.lapStart;
    if (!st.bestLap || lapTime < st.bestLap) st.bestLap = lapTime;
    st.lapStart = st.raceTime;
    audio.lap();
    setMessage(lapIndex === TOTAL_LAPS - 1 ? 'FINAL LAP!' : `LAP ${lapIndex + 1}!`,
      `Lap time ${lapTime.toFixed(1)}s — ${st.position}${ordinalSuffix(st.position)} place`, 2.4);
  }
  st.prevLapIndex = Math.max(st.prevLapIndex, lapIndex);

  for (const kart of st.karts) {
    if (!kart.finished && kart.distance >= TOTAL_LAPS * track.length) {
      kart.finished = true;
      kart.finishTime = st.raceTime;
      if (kart.isPlayer) finishRace();
      else setMessage(`${kart.name} FINISHED!`, 'Keep pushing to the line!', 2.0);
    }
  }
  refreshStandings();
}

function collideKarts(dt) {
  const p = st.player;
  st.bumpCooldown = Math.max(0, st.bumpCooldown - dt);
  for (const kart of st.karts) {
    if (kart.isPlayer) continue;
    const rel = kart.distance - p.distance;
    if (Math.abs(rel) < 760 && Math.abs(kart.offset - p.offset) < 0.40) {
      const push = Math.sign(p.offset - kart.offset) || 1;
      p.offset += push * dt * 1.5;
      kart.offset -= push * dt * 1.1;
      if (rel > 0 && p.speed > kart.speed) {
        kart.speed = Math.min(MAX_SPEED, kart.speed + MAX_SPEED * 0.10);
        p.speed *= 0.94;
        if (st.bumpCooldown === 0) { audio.bump(); st.bumpCooldown = 0.35; }
      }
    }
  }
  // Rivals also jostle each other so the pack never stacks into one kart.
  for (let i = 0; i < st.karts.length; i++) {
    for (let j = i + 1; j < st.karts.length; j++) {
      const a = st.karts[i], b = st.karts[j];
      if (Math.abs(a.distance - b.distance) < 700 && Math.abs(a.offset - b.offset) < 0.38) {
        const push = Math.sign(a.offset - b.offset) || 1;
        a.offset += push * dt * 0.9;
        b.offset -= push * dt * 0.9;
      }
    }
  }
}

function finishRace() {
  refreshStandings();
  st.mode = 'results';
  audio.finish();
  spawnConfetti(150);
  setMessage('', '', 0);
}

function spawnConfetti(count) {
  const colors = ['#ff4757', '#ffa502', '#2ed573', '#1e90ff', '#ff6b9d', '#ffd32a'];
  for (let i = 0; i < count; i++) {
    st.confetti.push({
      x: rng() * W, y: -30 - rng() * H * 0.5,
      vx: (rng() - 0.5) * 60, vy: 90 + rng() * 170,
      rot: rng() * Math.PI * 2, vr: (rng() - 0.5) * 7,
      size: 8 + rng() * 9, color: colors[i % colors.length],
    });
  }
}
function updateConfetti(dt) {
  for (const c of st.confetti) {
    c.x += c.vx * dt + Math.sin(st.time * 3 + c.rot) * 24 * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    if (c.y > H + 30) { c.y = -30; c.x = rng() * W; }
  }
}

// ------------------------------------------------------------- demo / title
function updateDemo(dt) {
  // Title attract mode: the whole field cruises the coast behind the logo.
  const p = st.player;
  p.speed = MAX_SPEED * 0.78;
  p.distance += p.speed * dt;
  const seg = findSegment(track.segments, wrapZ(p.distance, track.length));
  p.offset += (-seg.curve * 0.10 - p.offset) * Math.min(1, dt * 0.8);
  p.steer = Math.sin(st.time * 0.7) * 0.5;
  st.skyOffset += seg.curve * dt * 20;
  for (const kart of st.karts) {
    if (kart.isPlayer) continue;
    driveAI(kart, dt, { playerDistance: p.distance, curveAhead: seg.curve, time: st.time });
    if (kart.demoGap !== undefined)
      kart.distance = p.distance + kart.demoGap + Math.sin(st.time * 0.5 + kart.index * 2) * 260;
  }
  refreshStandings();
}

// ------------------------------------------------------------------- input
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  audio.unlock();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'KeyE') {
    if (st.mode === 'race') useItem(st.player);
    else if (st.mode === 'title' && !st.showHelp) startCountdown();
  }
  if (e.code === 'Enter' && (st.mode === 'title' || st.mode === 'results')) startCountdown();
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (st.mode === 'race' || st.mode === 'countdown') st.mode = 'paused';
    else if (st.mode === 'paused') st.mode = 'race';
    else if (st.showHelp) st.showHelp = false;
  }
  if (e.code === 'KeyR' && st.mode !== 'title') startCountdown();
  if (e.code === 'KeyM') setMessage(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '', 1.0);
});
addEventListener('keyup', (e) => keys.delete(e.code));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H,
  };
}
canvas.addEventListener('mousemove', (e) => { st.mouse = canvasPos(e); });
canvas.addEventListener('click', (e) => {
  audio.unlock();
  const pos = canvasPos(e);
  if (st.showHelp) { st.showHelp = false; return; }
  for (const b of menuButtons(W, H, st.mode)) {
    if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
      audio.click();
      if (b.id === 'start' || b.id === 'again' || b.id === 'restart') startCountdown();
      else if (b.id === 'howto') st.showHelp = true;
      else if (b.id === 'resume') st.mode = 'race';
      else if (b.id === 'title') { resetRace(); stageDemo(); st.mode = 'title'; }
      return;
    }
  }
});

function stageDemo() {
  // Field spread along the festival esses for the title backdrop.
  const base = track.length * 0.42;
  st.player.distance = base;
  st.player.offset = -0.25;
  const gaps = [2600, 5000, 3800, 7200, 6100, 9200, 1500];
  st.karts.filter((k) => !k.isPlayer).forEach((kart, i) => {
    kart.distance = base + gaps[i];
    kart.offset = [-0.55, 0.45, 0.72, -0.3, 0.6, 0.1, -0.75][i];
    kart.speed = MAX_SPEED * 0.8;
    kart.demoGap = gaps[i];
  });
  refreshStandings();
}

// ------------------------------------------------- deterministic shot staging
// ?shot=grid|race|items|finish renders one frozen, seeded gameplay frame so
// the entry screenshots are reproducible. Physics does not advance.
function stageShot(name) {
  resetRace();
  st.time = 12.34;
  const L = track.length;
  const place = (kart, distance, offset, extra = {}) => {
    kart.distance = distance; kart.offset = offset;
    kart.speed = MAX_SPEED * 0.86;
    Object.assign(kart, extra);
  };
  const rivals = st.karts.filter((k) => !k.isPlayer);
  if (name === 'grid') {
    st.mode = 'countdown';
    st.countdown = 2.25;
    st.raceTime = 0;
    // resetRace already put everyone on the grid; just wake the engines.
    for (const kart of st.karts) kart.speed = 0;
  } else if (name === 'race') {
    st.mode = 'race';
    const at = L + 455 * SEG_LEN;         // lap 2, festival esses, item row ahead
    place(st.player, at, -0.18, { steer: -0.85, drifting: 0.95, driftDir: -1, boostTime: 0.9, item: 'shield' });
    st.driftCharge = 0.83;
    st.raceTime = 47.6; st.bestLap = 44.9;
    place(rivals[0], at + 1850, 0.52, { drifting: 0.6, driftDir: -1, steer: -0.6 });
    place(rivals[1], at + 4300, -0.42, { boostTime: 0.7 });
    place(rivals[2], at + 950, -0.78, { steer: -0.7, drifting: 0.4, driftDir: -1 });
    place(rivals[3], at - 6800, 0.25);
    place(rivals[4], at - 2600, 0.55);
    place(rivals[5], at - 4300, -0.5);
    place(rivals[6], at - 9000, -0.15);
    setMessage('DRIFT BOOST!', 'Lap 2 — chasing MIO and KAI', 99);
  } else if (name === 'items') {
    st.mode = 'race';
    const at = L + 465 * SEG_LEN;         // fifteen segments before the item row
    place(st.player, at, 0.05, { steer: 0.25, item: 'rocket' });
    st.raceTime = 52.3; st.bestLap = 45.7;
    place(rivals[0], at + 2700, -0.45, { shieldTime: 4 });
    place(rivals[1], at + 1650, 0.68, { steer: 0.5 });
    place(rivals[2], at - 6100, 0.2);
    place(rivals[3], at - 2800, -0.6);
    place(rivals[4], at - 9200, -0.3);
    place(rivals[5], at - 4600, 0.4);
    place(rivals[6], at - 12500, 0.55);
    // A kelp slick waiting on the racing line and a rocket already flying.
    const slickSeg = findSegment(track.segments, wrapZ(at + SEG_LEN * 16, L));
    slickSeg.slicks.push({ offset: -0.35, owner: 3 });
    st.rockets.push({ distance: at + 3600, offset: 0.35, owner: 0, target: rivals[0], life: 3 });
    setMessage('ITEM ROW AHEAD!', 'Firework ready — press SPACE', 99);
  } else if (name === 'finish') {
    st.mode = 'race';
    const at = TOTAL_LAPS * L - 950;      // crossing the chequered line first
    place(st.player, at, -0.05, { steer: 0.1, boostTime: 1.0 });
    st.raceTime = 138.4; st.bestLap = 44.9;
    place(rivals[0], at + 1950, 0.72, { steer: -0.4 });
    place(rivals[1], at + 3100, -0.68, { boostTime: 0.6 });
    place(rivals[2], at + 5200, 0.3);
    place(rivals[3], at - 2400, -0.55);
    place(rivals[4], at - 4100, 0.5);
    place(rivals[5], at - 8400, -0.2);
    place(rivals[6], at - 6200, 0.15);
    spawnConfetti(170);
    // Freeze confetti mid-air across the whole frame for the still.
    for (const c of st.confetti) { c.y = rng() * H * 0.85; }
    setMessage('🏁 FINISH — 1st PLACE!', 'You cross the line first at Lantern Coast!', 99);
  }
  if (name === 'results') {
    st.mode = 'results';
    st.raceTime = 138.4; st.bestLap = 44.9;
    const at = TOTAL_LAPS * L - 950;
    place(st.player, at, -0.05, { boostTime: 0.6 });
    place(rivals[0], at + 1950, 0.72); place(rivals[1], at + 3100, -0.68);
    place(rivals[2], at + 5200, 0.3); place(rivals[3], at - 2400, -0.55);
    place(rivals[4], at - 4100, 0.5); place(rivals[5], at - 8400, -0.2);
    place(rivals[6], at - 6200, 0.15);
    st.player.finished = true; st.player.finishTime = 138.4;
    rivals.forEach((k, i) => { k.finished = true; k.finishTime = 141.1 + i * 2.7; });
    spawnConfetti(120);
    for (const c of st.confetti) c.y = rng() * H * 0.8;
  }
  refreshStandings();
  if (name === 'results') {
    st.standings = [st.player, ...rivals];
    st.position = 1; st.lap = TOTAL_LAPS;
  }
  if (name === 'finish') {
    // The staged frame is the winning crossing: player heads the standings.
    st.standings = [st.player, ...rivals];
    st.position = 1; st.lap = TOTAL_LAPS;
  }
  if (name === 'race') { st.lap = 2; }
  if (name === 'items') { st.lap = 2; }
}

// --------------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shot) { render(g, W, H, st); return; }
  st.time += dt;
  st.messageTime = Math.max(0, st.messageTime - dt);
  if (st.mode === 'title') updateDemo(dt);
  else if (st.mode === 'countdown') {
    st.countdown -= dt;
    const n = Math.ceil(st.countdown);
    if (n !== st.lastCount && n >= 1 && n <= 3) { audio.count(false); st.lastCount = n; }
    if (st.countdown <= 0) {
      st.mode = 'race';
      audio.count(true);
      setMessage('GO!', '', 0.9);
    }
    refreshStandings();
  } else if (st.mode === 'race') updateRace(dt);
  else if (st.mode === 'results') {
    updateConfetti(dt);
    // Winner keeps cruising past the line behind the podium.
    st.player.distance += MAX_SPEED * 0.35 * dt;
    st.player.speed = MAX_SPEED * 0.35;
  }
  audio.setEngine(Math.abs(st.player.speed) / MAX_SPEED,
    st.mode === 'race' || st.mode === 'countdown');
  render(g, W, H, st);
}

if (shot) stageShot(shot);
else { resetRace(); stageDemo(); st.mode = 'title'; }
render(g, W, H, st);
requestAnimationFrame(frame);
