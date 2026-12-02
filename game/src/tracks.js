// The three circuits. Each track is a closed loop of control points, resampled into a smooth
// centreline by Catmull-Rom, plus the furniture that sits on it: boost pads, oil slicks and
// risk rings (glowing gates off the racing line: thread one for points and nitro, at your peril).
// A track is data, not code: the world, the renderer and the minimap all read the same shape.

import { TRACK_SAMPLES } from './config.js';

/** Catmull-Rom through closed control points, resampled to TRACK_SAMPLES points. */
function resampleLoop(points, count) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * n;
    const segment = Math.floor(t) % n;
    const local = t - Math.floor(t);
    const p0 = points[(segment - 1 + n) % n];
    const p1 = points[segment];
    const p2 = points[(segment + 1) % n];
    const p3 = points[(segment + 2) % n];
    const t2 = local * local;
    const t3 = t2 * local;
    out.push({
      x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * local + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * local + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    });
  }
  return out;
}

/** Unit tangent at each sample, and the cumulative distance along the loop. */
function annotate(points) {
  const n = points.length;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    a.tx = dx / len;
    a.ty = dy / len;
    // Left normal (points to the inside of a clockwise loop).
    a.nx = -a.ty;
    a.ny = a.tx;
    a.dist = total;
    total += len;
  }
  return total;
}

/** A point on the centreline at sample `index`, pushed `lateral` px along the normal. */
function offsetPoint(points, index, lateral) {
  const p = points[((index % points.length) + points.length) % points.length];
  return { x: p.x + p.nx * lateral, y: p.y + p.ny * lateral };
}

function buildTrack(def) {
  const points = resampleLoop(def.controlPoints, TRACK_SAMPLES);
  const length = annotate(points);
  // Furniture is placed by sample index so it moves with the track, never by hand.
  const boostPads = def.boostPads.map(([index, lateral]) => ({ ...offsetPoint(points, index, lateral), index }));
  const oilSlicks = def.oilSlicks.map(([index, lateral]) => ({ ...offsetPoint(points, index, lateral), index, radius: 26 }));
  const riskRings = def.riskRings.map(([index, lateral]) => ({ ...offsetPoint(points, index, lateral), index, taken: false }));
  // Curvature at each sample, for the AI's braking and the renderer's corner chevrons.
  const curve = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 1) {
    const a = points[(i - 6 + points.length) % points.length];
    const b = points[(i + 6) % points.length];
    const turn = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
    curve[i] = Math.abs(((turn + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  }
  return { ...def, points, length, boostPads, oilSlicks, riskRings, curve };
}

export const TRACKS = [
  buildTrack({
    id: 'sunset',
    name: 'SUNSET OVAL',
    tagline: 'Wide, fast, forgiving — brake late, carry speed',
    laps: 3,
    halfWidth: 62,
    weather: 'clear',
    timeOfDay: 'dusk',
    difficulty: 1,
    decor: 'palms',
    controlPoints: [
      { x: 600, y: 300 }, { x: 1100, y: 260 }, { x: 1700, y: 300 }, { x: 2300, y: 280 },
      { x: 2900, y: 420 }, { x: 3100, y: 800 }, { x: 3000, y: 1300 }, { x: 3150, y: 1750 },
      { x: 2900, y: 2150 }, { x: 2300, y: 2280 }, { x: 1700, y: 2200 }, { x: 1100, y: 2300 },
      { x: 550, y: 2150 }, { x: 350, y: 1750 }, { x: 420, y: 1300 }, { x: 320, y: 800 },
    ],
    boostPads: [[90, 0], [300, 0], [470, 0]],
    oilSlicks: [[180, -30], [380, 28]],
    riskRings: [[150, 48], [350, -48], [520, 44]],
  }),
  buildTrack({
    id: 'harbor',
    name: 'NEON HARBOR',
    tagline: 'Tight street circuit — hairpins punish late braking',
    laps: 3,
    halfWidth: 48,
    weather: 'clear',
    timeOfDay: 'night',
    difficulty: 2,
    decor: 'city',
    controlPoints: [
      { x: 700, y: 500 }, { x: 1400, y: 420 }, { x: 1900, y: 700 }, { x: 1750, y: 1100 },
      { x: 2200, y: 1300 }, { x: 2800, y: 1150 }, { x: 3050, y: 1600 }, { x: 2600, y: 1950 },
      { x: 2700, y: 2250 }, { x: 2000, y: 2150 }, { x: 1500, y: 2350 }, { x: 1100, y: 2000 },
      { x: 600, y: 2100 }, { x: 900, y: 1650 }, { x: 450, y: 1300 }, { x: 500, y: 850 },
    ],
    boostPads: [[60, 0], [330, 0]],
    oilSlicks: [[140, 24], [260, -22], [430, 20], [540, -24]],
    riskRings: [[110, -34], [240, 34], [400, -34], [510, 34]],
  }),
  buildTrack({
    id: 'ridge',
    name: 'STORM RIDGE',
    tagline: 'Mountain pass in the rain — grip is a rumour here',
    laps: 4,
    halfWidth: 44,
    weather: 'rain',
    timeOfDay: 'storm',
    difficulty: 3,
    decor: 'pines',
    controlPoints: [
      { x: 800, y: 600 }, { x: 1500, y: 380 }, { x: 2100, y: 550 }, { x: 2400, y: 1000 },
      { x: 1900, y: 1250 }, { x: 2300, y: 1700 }, { x: 2900, y: 1550 }, { x: 3100, y: 2050 },
      { x: 2500, y: 2300 }, { x: 1800, y: 2100 }, { x: 1400, y: 2400 }, { x: 900, y: 2050 },
      { x: 1100, y: 1600 }, { x: 500, y: 1500 }, { x: 400, y: 1000 }, { x: 550, y: 750 },
    ],
    boostPads: [[120, 0], [360, 0]],
    oilSlicks: [[90, -20], [200, 22], [300, -20], [420, 22], [530, -18]],
    riskRings: [[160, 32], [280, -32], [460, 30], [560, -30]],
  }),
];

/** The track with this id, or the first one. */
export function trackById(id) {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}
