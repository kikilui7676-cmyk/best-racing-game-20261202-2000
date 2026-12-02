// The renderer: everything the player sees, painted on one canvas. The camera follows the
// player's car with a lookahead, the track is drawn as a ribbon with edge lines and a dashed
// centre, and the HUD never covers the road: lap, position and time top-left, speed and nitro
// top-right over a live minimap of the whole circuit. Menus are drawn the same way, so a
// screenshot of any screen is a screenshot of the game.

import { FIELD, PALETTE, FONT, TRACK_SAMPLES } from './config.js';
import { TRACKS } from './tracks.js';
import { CARS } from './cars.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_TRACK = 'track';
export const SCREEN_CAR = 'car';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const TAU = Math.PI * 2;

/** Format seconds as M:SS.cc, the way timing screens do. */
export function formatTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** km/h on the dial: the world runs in px/s, one px standing for a tenth of a metre. */
export function speedKmh(car) {
  return Math.round(car.speed * 0.36);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { x: 0, y: 0, zoom: 0.85 };
  let decorSeed = 0;

  function resize() {
    // The canvas fills the window at the device pixel ratio; draw() fits the 1280x720
    // logical field inside it, centred, so any viewport size works.
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
  }

  /** Deterministic decoration: trees, buildings and rocks seeded per track, off the road. */
  function decorPositions(track) {
    const positions = [];
    let s = track.id.charCodeAt(0) * 7919 + 13;
    const rnd = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    for (let i = 0; i < 260; i += 1) {
      const x = rnd() * 3400;
      const y = rnd() * 2600;
      let near = Infinity;
      for (let k = 0; k < TRACK_SAMPLES; k += 12) {
        const p = track.points[k];
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < near) near = d;
      }
      if (near > track.halfWidth + 70) positions.push({ x, y, kind: rnd(), size: 14 + rnd() * 26 });
    }
    return positions;
  }

  function drawBackground(track, cam) {
    const theme = PALETTE[track.id];
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mow stripes / city blocks / mountain shading, all in world space.
    ctx.save();
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(FIELD.width / 2 / cam.zoom - cam.x, FIELD.height / 2 / cam.zoom - cam.y);
    const decor = decorSeed === track.id ? decorCache : null;
    if (decor) {
      for (const d of decor) {
        if (track.decor === 'city') {
          ctx.fillStyle = d.kind < 0.5 ? '#1d2338' : '#232a44';
          ctx.fillRect(d.x - d.size / 2, d.y - d.size / 2, d.size, d.size);
          ctx.fillStyle = 'rgba(255, 210, 62, 0.25)';
          ctx.fillRect(d.x - d.size / 4, d.y - d.size / 4, d.size / 5, d.size / 5);
        } else if (track.decor === 'pines') {
          ctx.fillStyle = '#1e3a26';
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size * 0.6, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#2c5a37';
          ctx.beginPath();
          ctx.arc(d.x - 4, d.y - 4, d.size * 0.4, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillStyle = '#2c6e35';
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size * 0.55, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#8a6b3d';
          ctx.beginPath();
          ctx.arc(d.x, d.y, 4, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  let decorCache = null;

  /** The track ribbon: dark asphalt, bright edges, a dashed centre line, corner chevrons. */
  function drawTrack(track, cam) {
    const theme = PALETTE[track.id];
    ctx.save();
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(FIELD.width / 2 / cam.zoom - cam.x, FIELD.height / 2 / cam.zoom - cam.y);
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(track.points[0].x, track.points[0].y);
      for (let i = 1; i < TRACK_SAMPLES; i += 1) ctx.lineTo(track.points[i].x, track.points[i].y);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Outer edge, then asphalt, then the centre dashes.
    path();
    ctx.strokeStyle = theme.edge;
    ctx.lineWidth = track.halfWidth * 2 + 14;
    ctx.stroke();
    path();
    ctx.strokeStyle = theme.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();
    path();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    ctx.globalAlpha = 0.75;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // Corner chevrons where the road bends hard.
    for (let i = 0; i < TRACK_SAMPLES; i += 24) {
      if (track.curve[i] > 0.055) {
        const p = track.points[i];
        ctx.fillStyle = 'rgba(255, 210, 62, 0.9)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, TAU);
        ctx.fill();
      }
    }
    // Boost pads: glowing chevrons on the asphalt.
    for (const pad of track.boostPads) {
      const p = track.points[pad.index];
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillStyle = '#37e0ff';
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(16, -18); ctx.lineTo(30, 0); ctx.lineTo(16, 18); ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, -18); ctx.lineTo(8, 0); ctx.lineTo(-6, 18); ctx.lineTo(-18, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Oil slicks: dark glossy patches.
    for (const slick of track.oilSlicks) {
      ctx.fillStyle = 'rgba(8, 8, 14, 0.85)';
      ctx.beginPath();
      ctx.ellipse(slick.x, slick.y, slick.radius, slick.radius * 0.7, 0.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 80, 200, 0.5)';
      ctx.beginPath();
      ctx.ellipse(slick.x - 6, slick.y - 4, 10, 6, 0.4, 0, TAU);
      ctx.fill();
    }
    // Risk rings: golden gates standing off the racing line.
    for (const ring of track.riskRings) {
      if (ring.taken) continue;
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 26, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 16px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+250', ring.x, ring.y);
    }
    // The finish line: a checkered band across the road at sample 0.
    const start = track.points[0];
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(Math.atan2(start.ty, start.tx) + Math.PI / 2);
    for (let row = -2; row < 2; row += 1) {
      for (let col = 0; col < 10; col += 1) {
        const across = -track.halfWidth + (col + 0.5) * (track.halfWidth * 2 / 10);
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f2f5ff' : '#11141b';
        ctx.fillRect(across - track.halfWidth / 10, row * 7, track.halfWidth / 5, 7);
      }
    }
    ctx.restore();
    ctx.restore();
  }

  /** One car: body, cockpit, spoiler, headlights and a name tag above the rivals. */
  function drawCar(car, isPlayer, time) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const L = 24;
    const W = 12;
    // Nitro flame behind the car.
    if (car.nitroActive) {
      ctx.fillStyle = '#37e0ff';
      ctx.beginPath();
      ctx.moveTo(-L, -6);
      ctx.lineTo(-L - 14 - Math.random() * 10, 0);
      ctx.lineTo(-L, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(-L, -3);
      ctx.lineTo(-L - 8 - Math.random() * 6, 0);
      ctx.lineTo(-L, 3);
      ctx.closePath();
      ctx.fill();
    }
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    roundRect(-L + 2, -W + 3, L * 2, W * 2, 7);
    ctx.fill();
    // Body.
    ctx.fillStyle = car.color;
    roundRect(-L, -W, L * 2, W * 2, 7);
    ctx.fill();
    // Nose stripe and spoiler.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(L - 14, -3, 12, 6);
    ctx.fillStyle = '#11141b';
    ctx.fillRect(-L - 3, -W - 1, 5, W * 2 + 2);
    // Cockpit.
    ctx.fillStyle = '#101623';
    roundRect(-6, -7, 14, 14, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 200, 255, 0.7)';
    roundRect(-4, -5, 9, 10, 3);
    ctx.fill();
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.fillRect(L - 2, -W + 2, 3, 4);
    ctx.fillRect(L - 2, W - 6, 3, 4);
    // Spinning: tilt the whole car as it rotates.
    ctx.restore();
    if (!isPlayer) {
      ctx.save();
      ctx.font = 'bold 13px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(car.name, car.x + 1, car.y - 19);
      ctx.fillStyle = '#fff';
      ctx.fillText(car.name, car.x, car.y - 20);
      ctx.restore();
    }
    // Off-track dust and drift smoke are particles; the car itself shows a spin by its angle.
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawParticles(race) {
    ctx.save();
    ctx.scale(view.zoom, view.zoom);
    ctx.translate(FIELD.width / 2 / view.zoom - view.x, FIELD.height / 2 / view.zoom - view.y);
    for (const p of race.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawRain(race) {
    if (race.track.weather !== 'rain') return;
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 200, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const drop of race.rain) {
      ctx.moveTo(drop.x * 0.8, drop.y * 0.8);
      ctx.lineTo(drop.x * 0.8 - 8, drop.y * 0.8 + 22);
    }
    ctx.stroke();
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1.5;
    roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function text(str, x, y, size, color, weight, align) {
    ctx.font = `${weight ?? 'bold'} ${size}px ${FONT}`;
    ctx.textAlign = align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color ?? PALETTE.text;
    ctx.fillText(str, x, y);
  }

  /** The race HUD: lap, position, time, speed, nitro and the minimap. */
  function drawHud(race) {
    const player = race.player;
    const pos = race.positions.indexOf(player) + 1;
    const total = race.drivers.length;
    const lap = Math.min(player.lap, race.totalLaps);
    panel(16, 14, 300, 96);
    text(`LAP ${lap}/${race.totalLaps}`, 32, 48, 30, PALETTE.text, '800');
    text(`POS ${pos}/${total}`, 190, 48, 30, pos === 1 ? PALETTE.accent : PALETTE.text, '800');
    text(`TIME ${formatTime(race.time)}`, 32, 78, 17, PALETTE.muted);
    text(`BEST ${formatTime(player.bestLapTime)}`, 32, 100, 17, PALETTE.muted);
    text(`SCORE ${race.score.toLocaleString('en-US')}`, 190, 78, 17, PALETTE.accent);
    text(`DRIFT +${Math.round(player.driftChain)}`, 190, 100, 17, '#b388ff');

    // Speed and nitro, top-right, above the minimap.
    panel(FIELD.width - 236, 14, 220, 96);
    text(`${speedKmh(player)}`, FIELD.width - 100, 62, 44, PALETTE.speed, '800', 'right');
    text('km/h', FIELD.width - 92, 62, 16, PALETTE.muted, 'bold', 'left');
    text('NITRO [SHIFT]', FIELD.width - 220, 88, 13, PALETTE.muted);
    ctx.fillStyle = '#222a40';
    roundRect(FIELD.width - 220, 94, 188, 10, 5);
    ctx.fill();
    ctx.fillStyle = player.nitroActive ? '#37e0ff' : '#ffd23e';
    const nw = 188 * (player.nitro / player.def.nitro);
    if (nw > 2) {
      roundRect(FIELD.width - 220, 94, nw, 10, 5);
      ctx.fill();
    }

    drawMinimap(race, FIELD.width - 236, 122, 220, 150);

    // Messages: countdown, warnings and bonuses, bottom-centre.
    let my = FIELD.height - 96;
    for (const m of race.messages.slice(-3)) {
      ctx.font = '800 24px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(m.text, FIELD.width / 2 + 2, my + 2);
      ctx.fillStyle = m.color;
      ctx.fillText(m.text, FIELD.width / 2, my);
      my -= 32;
    }
    if (player.wrongWayTime > 0.6) {
      ctx.font = '800 30px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff4d6d';
      ctx.fillText('WRONG WAY!', FIELD.width / 2, 170);
    }
    if (player.offTrack && player.speed > 80) {
      ctx.font = '700 16px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('OFF TRACK — SLOWING DOWN', FIELD.width / 2, FIELD.height - 24);
    }
  }

  /** The whole circuit, shrunk into a box, with a dot per car. */
  function drawMinimap(race, x, y, w, h) {
    const track = race.track;
    panel(x, y, w, h);
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const p of track.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const scale = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxY - minY));
    const ox = x + 12 + ((w - 24) - (maxX - minX) * scale) / 2 - minX * scale;
    const oy = y + 12 + ((h - 24) - (maxY - minY) * scale) / 2 - minY * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(track.points[0].x * scale + ox, track.points[0].y * scale + oy);
    for (let i = 1; i < TRACK_SAMPLES; i += 4) ctx.lineTo(track.points[i].x * scale + ox, track.points[i].y * scale + oy);
    ctx.closePath();
    ctx.stroke();
    // Finish line marker on the minimap.
    const s = track.points[0];
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(s.x * scale + ox - 3, s.y * scale + oy - 3, 6, 6);
    for (const car of race.drivers) {
      ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
      ctx.beginPath();
      ctx.arc(car.x * scale + ox, car.y * scale + oy, car.isPlayer ? 5 : 3.5, 0, TAU);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#11141b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
    text(track.name, x + 10, y + h - 8, 12, PALETTE.muted, '700');
  }

  /** The countdown lights: three reds, then green, over the grid. */
  function drawCountdown(race) {
    const left = Math.max(0, race.countdown);
    const lit = left > 2.2 ? 0 : left > 1.2 ? 1 : left > 0.2 ? 2 : 3;
    const cx = FIELD.width / 2;
    for (let i = 0; i < 3; i += 1) {
      const on = i < lit;
      ctx.fillStyle = on ? '#ff4d6d' : '#3a0d18';
      ctx.beginPath();
      ctx.arc(cx - 56 + i * 56, 150, 26, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#f2f5ff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (lit === 3) {
      ctx.fillStyle = '#3ddc97';
      ctx.beginPath();
      ctx.arc(cx, 150, 26, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#f2f5ff';
      ctx.stroke();
    }
    text(lit === 3 ? 'GO!' : String(3 - lit), cx, 250, 64, lit === 3 ? '#3ddc97' : '#fff', '800', 'center');
  }

  /** The title screen: the game, the circuits, the garage and the promise. */
  function drawTitle(selectedTrack, selectedCar, best) {
    const theme = PALETTE[selectedTrack.id];
    ctx.fillStyle = theme.sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // The selected circuit, large and faint, behind the title.
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = theme.edge;
    ctx.lineWidth = 26;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const minX = Math.min(...selectedTrack.points.map((p) => p.x));
    const maxX = Math.max(...selectedTrack.points.map((p) => p.x));
    const minY = Math.min(...selectedTrack.points.map((p) => p.y));
    const maxY = Math.max(...selectedTrack.points.map((p) => p.y));
    const sc = Math.min(760 / (maxX - minX), 380 / (maxY - minY));
    const ox = 640 - ((minX + maxX) / 2) * sc;
    const oy = 330 - ((minY + maxY) / 2) * sc;
    ctx.moveTo(selectedTrack.points[0].x * sc + ox, selectedTrack.points[0].y * sc + oy);
    for (let i = 1; i < TRACK_SAMPLES; i += 4) ctx.lineTo(selectedTrack.points[i].x * sc + ox, selectedTrack.points[i].y * sc + oy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    text('NEON VELOCITY', 640, 130, 72, '#ffffff', '800', 'center');
    text('GRAND PRIX', 640, 196, 72, PALETTE.accent, '800', 'center');
    text('3 TRACKS  ·  6 CARS  ·  5 RIVALS  ·  NITRO  ·  DRIFT  ·  RISK RINGS', 640, 240, 18, PALETTE.muted, '700', 'center');
    panel(340, 300, 600, 150);
    text('RACE', 640, 352, 34, PALETTE.text, '800', 'center');
    text('3 laps against 5 rivals — first past the line wins', 640, 384, 16, PALETTE.muted, '600', 'center');
    text('TIME TRIAL', 640, 420, 26, PALETTE.text, '800', 'center');
    text('Alone against the clock — chase your best lap', 640, 444, 16, PALETTE.muted, '600', 'center');
    text('TRACK: ' + selectedTrack.name + '  —  ' + selectedTrack.tagline, 640, 500, 17, PALETTE.text, '700', 'center');
    text('CAR: ' + selectedCar.name + '  —  ' + selectedCar.blurb, 640, 528, 17, PALETTE.text, '700', 'center');
    if (best) {
      text(`BEST RESULT: ${best}`, 640, 566, 16, PALETTE.accent, '700', 'center');
    }
    text('ENTER / CLICK: race   ·   T: time trial   ·   ← →: track   ·   ↑ ↓: car', 640, 620, 16, PALETTE.muted, '600', 'center');
    text('Drive: W A S D / arrows  ·  SHIFT: nitro  ·  X: drift  ·  P: pause  ·  M: mute', 640, 648, 16, PALETTE.muted, '600', 'center');
  }

  /** The track select screen: three circuits, their shapes, their weather. */
  function drawTrackSelect(tracks, index) {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('CHOOSE YOUR CIRCUIT', 640, 90, 40, PALETTE.text, '800', 'center');
    tracks.forEach((track, i) => {
      const x = 90 + i * 400;
      const y = 140;
      const w = 360;
      const h = 400;
      const selected = i === index;
      ctx.fillStyle = selected ? 'rgba(255, 210, 62, 0.12)' : PALETTE.panel;
      ctx.strokeStyle = selected ? PALETTE.accent : PALETTE.panelBorder;
      ctx.lineWidth = selected ? 3 : 1.5;
      roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();
      const minX = Math.min(...track.points.map((p) => p.x));
      const maxX = Math.max(...track.points.map((p) => p.x));
      const minY = Math.min(...track.points.map((p) => p.y));
      const maxY = Math.max(...track.points.map((p) => p.y));
      const sc = Math.min((w - 60) / (maxX - minX), 200 / (maxY - minY));
      const ox = x + w / 2 - ((minX + maxX) / 2) * sc;
      const oy = y + 130 - ((minY + maxY) / 2) * sc;
      ctx.strokeStyle = PALETTE[track.id].edge;
      ctx.lineWidth = 12;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(track.points[0].x * sc + ox, track.points[0].y * sc + oy);
      for (let k = 1; k < TRACK_SAMPLES; k += 4) ctx.lineTo(track.points[k].x * sc + ox, track.points[k].y * sc + oy);
      ctx.closePath();
      ctx.stroke();
      text(track.name, x + w / 2, y + 270, 26, PALETTE.text, '800', 'center');
      text(track.tagline, x + w / 2, y + 300, 14, PALETTE.muted, '600', 'center');
      text(`${track.laps} LAPS  ·  ${track.weather.toUpperCase()}  ·  ${'★'.repeat(track.difficulty)}${'☆'.repeat(3 - track.difficulty)}`, x + w / 2, y + 330, 15, PALETTE.accent, '700', 'center');
      text(`${Math.round(track.length / 100) / 10} km  ·  ${track.boostPads.length} boost pads  ·  ${track.riskRings.length} risk rings`, x + w / 2, y + 358, 14, PALETTE.muted, '600', 'center');
      if (selected) text('◀  ENTER TO RACE  ▶', x + w / 2, y + 388, 15, PALETTE.accent, '800', 'center');
    });
    text('← → to choose  ·  ENTER to confirm  ·  ESC back', 640, 600, 16, PALETTE.muted, '600', 'center');
  }

  /** The car select screen: six cars, their stats as bars, their paint. */
  function drawCarSelect(cars, index) {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('CHOOSE YOUR CAR', 640, 90, 40, PALETTE.text, '800', 'center');
    cars.forEach((car, i) => {
      const x = 90 + (i % 3) * 400;
      const y = 140 + Math.floor(i / 3) * 250;
      const w = 360;
      const h = 220;
      const selected = i === index;
      ctx.fillStyle = selected ? 'rgba(255, 210, 62, 0.12)' : PALETTE.panel;
      ctx.strokeStyle = selected ? PALETTE.accent : PALETTE.panelBorder;
      ctx.lineWidth = selected ? 3 : 1.5;
      roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();
      // The car's silhouette, drawn large.
      ctx.save();
      ctx.translate(x + w / 2, y + 62);
      ctx.fillStyle = car.color;
      roundRect(-72, -20, 144, 40, 12);
      ctx.fill();
      ctx.fillStyle = '#101623';
      roundRect(-18, -13, 42, 26, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(52, -6, 18, 12);
      ctx.fillStyle = '#11141b';
      ctx.fillRect(-75, -22, 8, 44);
      ctx.restore();
      text(car.name, x + w / 2, y + 118, 24, PALETTE.text, '800', 'center');
      text(car.blurb, x + w / 2, y + 142, 13, PALETTE.muted, '600', 'center');
      const stats = [
        ['TOP SPEED', car.topSpeed / 700],
        ['ACCEL', car.accel / 580],
        ['GRIP', car.grip / 10],
        ['NITRO', car.nitro / 140],
      ];
      stats.forEach(([label, value], k) => {
        const by = y + 160 + k * 14;
        text(label, x + 24, by, 11, PALETTE.muted, '700');
        ctx.fillStyle = '#222a40';
        roundRect(x + 110, by - 9, 210, 8, 4);
        ctx.fill();
        ctx.fillStyle = car.color;
        roundRect(x + 110, by - 9, Math.max(4, 210 * value), 8, 4);
        ctx.fill();
      });
    });
    text('↑ ↓ ← → to choose  ·  ENTER to race  ·  ESC back', 640, 668, 16, PALETTE.muted, '600', 'center');
  }

  /** The results screen: the full table, the player's row lit, the score broken down. */
  function drawResults(race) {
    ctx.fillStyle = 'rgba(8, 10, 22, 0.88)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const pos = race.finishPosition;
    const medal = pos === 1 ? '🏆  VICTORY!' : pos === 2 ? '2ND PLACE' : pos === 3 ? '3RD PLACE' : `${pos}TH PLACE`;
    text(race.mode === 'time' ? 'TIME TRIAL COMPLETE' : medal, 640, 110, 44, pos === 1 ? PALETTE.accent : PALETTE.text, '800', 'center');
    text(`${race.track.name}  ·  ${race.mode === 'time' ? 'solo' : '6 cars'}  ·  ${race.totalLaps} laps`, 640, 148, 18, PALETTE.muted, '600', 'center');
    panel(320, 180, 640, 300);
    text('POS', 350, 216, 15, PALETTE.muted, '700');
    text('DRIVER', 430, 216, 15, PALETTE.muted, '700');
    text('BEST LAP', 680, 216, 15, PALETTE.muted, '700');
    text('TIME', 800, 216, 15, PALETTE.muted, '700');
    text('PTS', 880, 216, 15, PALETTE.muted, '700');
    race.results.forEach((r, i) => {
      const y = 248 + i * 38;
      if (r.isPlayer) {
        ctx.fillStyle = 'rgba(255, 210, 62, 0.14)';
        roundRect(332, y - 24, 616, 34, 8);
        ctx.fill();
      }
      text(`${r.position}`, 350, y, 19, r.isPlayer ? PALETTE.accent : PALETTE.text, '800');
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.arc(412, y - 6, 8, 0, TAU);
      ctx.fill();
      text(r.name, 432, y, 19, PALETTE.text, r.isPlayer ? '800' : '600');
      text(formatTime(r.bestLap), 680, y, 17, PALETTE.muted, '600');
      text(r.time === null ? 'DNF' : formatTime(r.time), 800, y, 17, PALETTE.muted, '600');
      text(String(r.points), 880, y, 17, PALETTE.accent, '700');
    });
    text(`FINAL SCORE  ${race.score.toLocaleString('en-US')}    ·    DRIFT BANKED ${Math.round(race.player.driftBanked)}    ·    BEST LAP ${formatTime(race.bestLapOverall)}`, 640, 520, 18, PALETTE.text, '700', 'center');
    text('ENTER: race again  ·  T: change track  ·  C: change car  ·  ESC: title', 640, 580, 16, PALETTE.muted, '600', 'center');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8, 10, 22, 0.75)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('PAUSED', 640, 320, 56, PALETTE.text, '800', 'center');
    text('P / ESC to resume  ·  R to restart  ·  Q to quit to title', 640, 380, 18, PALETTE.muted, '600', 'center');
  }

  /** The camera: follow the player, look a little way down the road, zoom by speed. */
  let cameraRace = null;
  function updateCamera(race) {
    const player = race.player;
    const lookAhead = 90 + player.speed * 0.12;
    const tx = player.x + Math.cos(player.angle) * lookAhead;
    const ty = player.y + Math.sin(player.angle) * lookAhead;
    // A fresh race (or a staged screenshot) snaps the camera onto the player at once;
    // during play it eases toward the car instead.
    if (cameraRace !== race) {
      cameraRace = race;
      view.x = tx;
      view.y = ty;
      view.zoom = 0.92 - Math.min(0.22, player.speed / 4200);
      return;
    }
    view.x += (tx - view.x) * 0.08;
    view.y += (ty - view.y) * 0.08;
    const targetZoom = 0.92 - Math.min(0.22, player.speed / 4200);
    view.zoom += (targetZoom - view.zoom) * 0.05;
  }

  /** Paint one frame of a race (countdown, racing, paused, results). */
  function drawRace(race, screen) {
    const theme = PALETTE[race.track.id];
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    if (screen === SCREEN_RESULTS) {
      drawResults(race);
      return;
    }
    if (decorSeed !== race.track.id) {
      decorCache = decorPositions(race.track);
      decorSeed = race.track.id;
    }
    updateCamera(race);
    drawBackground(race.track, view);
    drawTrack(race.track, view);
    ctx.save();
    ctx.scale(view.zoom, view.zoom);
    ctx.translate(FIELD.width / 2 / view.zoom - view.x, FIELD.height / 2 / view.zoom - view.y);
    for (const car of race.drivers) drawCar(car, car.isPlayer, race.time);
    ctx.restore();
    drawParticles(race);
    drawRain(race);
    drawHud(race);
    if (screen === SCREEN_COUNTDOWN || race.state === 'countdown') drawCountdown(race);
    if (screen === SCREEN_PAUSED) drawPaused();
  }

  /** Paint any screen: menus, countdown, racing, paused or results. */
  function draw(ui) {
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    const ox = (canvas.width - FIELD.width * scale) / 2;
    const oy = (canvas.height - FIELD.height * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    ctx.clearRect(-ox / scale, -oy / scale, canvas.width / scale, canvas.height / scale);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(-ox / scale, -oy / scale, canvas.width / scale, canvas.height / scale);
    if (ui.screen === SCREEN_TITLE) drawTitle(ui.track, ui.car, ui.best);
    else if (ui.screen === SCREEN_TRACK) drawTrackSelect(TRACKS, ui.trackIndex);
    else if (ui.screen === SCREEN_CAR) drawCarSelect(CARS, ui.carIndex);
    else if (ui.race) drawRace(ui.race, ui.screen);
  }

  return { draw, resize, drawRace, drawTitle, drawTrackSelect, drawCarSelect, drawResults };
}
