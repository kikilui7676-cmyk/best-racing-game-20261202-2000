// Car physics and the track queries it stands on. A car is a velocity vector split into a
// forward and a lateral part: grip bleeds the lateral part away, the handbrake keeps it, and
// the road decides how much grip there is. Laps are counted off the centreline: the nearest
// sample index is the car's progress, and crossing the start sample after a full loop is a lap.

import { TRACK_SAMPLES, NITRO, DRIFT, PLAYER } from './config.js';

/** A fresh car on the grid: placed behind the start line, facing along the track. */
export function createCar(track, carDef, gridSlot, totalCars) {
  const row = Math.floor(gridSlot / 2);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const startIndex = TRACK_SAMPLES - 8 - row * 6;
  const p = track.points[startIndex];
  const lateral = side * (track.halfWidth * 0.45);
  return {
    def: carDef,
    x: p.x + p.nx * lateral,
    y: p.y + p.ny * lateral,
    angle: Math.atan2(p.ty, p.tx),
    vx: 0, vy: 0,
    speed: 0,
    sample: startIndex,
    progress: startIndex - TRACK_SAMPLES,
    // The first line to cross is one whole loop on: the grid sits behind the line, so the
    // run-up to it is not a lap — lap 1 is timed from the green light to the next crossing.
    nextLapAt: TRACK_SAMPLES,
    lap: 1,
    finished: false,
    finishTime: 0,
    offTrack: false,
    drifting: false,
    driftChain: 0,
    driftBanked: 0,
    driftTimer: 0,
    nitro: carDef.nitro,
    nitroActive: false,
    onBoostPad: false,
    spin: 0,
    spinVelocity: 0,
    lapStartTime: 0,
    lapTimes: [],
    lastLapTime: 0,
    bestLapTime: 0,
    wrongWay: false,
    wrongWayTime: 0,
    nearMissAt: -99,
  };
}

/**
 * The nearest centreline sample to (x, y), searched around the car's last sample so a car
 * never teleports across the map when two parts of the track run close together.
 */
export function nearestSample(track, x, y, lastSample) {
  const n = TRACK_SAMPLES;
  const window = 90;
  let best = lastSample;
  let bestDist = Infinity;
  for (let offset = -window; offset <= window; offset += 1) {
    const i = (((lastSample + offset) % n) + n) % n;
    const p = track.points[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestDist) };
}

/** True when the car is on asphalt, false when it is on the grass or gravel outside. */
export function isOnTrack(track, sampleDist) {
  return sampleDist <= track.halfWidth;
}

/**
 * One fixed step of driving. `control` is { steer, throttle, brake, nitro, drift } in
 * -1..1 / 0..1; `dt` is the fixed step. Returns a small event bag for particles and sound.
 */
export function stepCar(car, control, track, dt, time) {
  const events = { scraped: false, boosted: false, spun: false, ring: false, driftTick: false };
  const sample = nearestSample(track, car.x, car.y, car.sample);
  car.sample = sample.index;
  car.offTrack = !isOnTrack(track, sample.dist);

  // Progress along the loop, in samples, signed so reversing counts backwards.
  let delta = sample.index - (car.lastSample ?? sample.index);
  if (delta > TRACK_SAMPLES / 2) delta -= TRACK_SAMPLES;
  if (delta < -TRACK_SAMPLES / 2) delta += TRACK_SAMPLES;
  car.lastSample = sample.index;
  const before = car.progress;
  car.progress += delta;
  car.wrongWay = delta < 0 && car.speed > 60;
  if (car.wrongWay) car.wrongWayTime += dt; else car.wrongWayTime = 0;

  // Lap crossing: the start sample is index 0; a lap counts once the car has run a full loop
  // past the line, and the next line is one whole loop further on.
  if (!car.finished && car.progress >= car.nextLapAt) {
    const lapTime = time - car.lapStartTime;
    car.lapTimes.push(lapTime);
    car.lastLapTime = lapTime;
    if (car.bestLapTime === 0 || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
    car.lap += 1;
    car.lapStartTime = time;
    car.nextLapAt += TRACK_SAMPLES;
  }

  // Spinning (oil slick): the driver has no steering until the spin decays.
  if (car.spin > 0) {
    car.spin -= dt;
    car.angle += car.spinVelocity * dt;
    car.spinVelocity *= Math.exp(-2.2 * dt);
    control = { steer: 0, throttle: 0, brake: 0, nitro: false, drift: false };
  }

  const def = car.def;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * rx + car.vy * ry;

  const wantNitro = control.nitro && car.nitro > 0 && forward > 120 && !car.offTrack;
  car.nitroActive = wantNitro;
  if (wantNitro) car.nitro = Math.max(0, car.nitro - NITRO.drainPerSecond * dt);

  let topSpeed = def.topSpeed * (wantNitro ? NITRO.speedMultiplier : 1);
  if (car.boostUntil !== undefined && time < car.boostUntil) topSpeed *= 1.25;
  if (car.offTrack) topSpeed *= 0.55;

  const accelRate = def.accel * (wantNitro ? NITRO.accelMultiplier : 1);
  if (control.throttle > 0) forward += accelRate * control.throttle * dt * Math.max(0, 1 - forward / topSpeed);
  if (control.brake > 0) {
    if (forward > 20) forward -= 900 * dt;
    else forward -= 260 * dt; // reverse, capped below
  }
  // Rolling drag and the grass's extra drag.
  forward -= forward * (0.22 + (car.offTrack ? 0.9 : 0)) * dt;
  if (forward < -160) forward = -160;

  car.drifting = control.drift && Math.abs(forward) > 240 && !car.offTrack;
  const grip = car.drifting ? DRIFT.gripWhileDrifting : car.offTrack ? DRIFT.gripOffTrack : def.grip;
  lateral *= Math.exp(-grip * dt);

  // Steering: sharper at speed, sharper still while drifting; useless standing still.
  const steerAuthority = Math.min(1, Math.abs(forward) / 220);
  const steerRate = def.steer * (car.drifting ? DRIFT.steerBoost : 1);
  car.angle += control.steer * steerRate * steerAuthority * Math.sign(forward || 1) * dt;

  // Rebuild the velocity from the split components, with the new heading.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  car.vx = nfx * forward + nrx * lateral;
  car.vy = nfy * forward + nry * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // The wall: asphalt ends, a hard barrier keeps cars inside the world.
  const after = nearestSample(track, car.x, car.y, car.sample);
  const hardLimit = track.halfWidth + 46;
  if (after.dist > hardLimit) {
    const p = track.points[after.index];
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    car.x = p.x + (dx / len) * hardLimit;
    car.y = p.y + (dy / len) * hardLimit;
    const intoWall = (car.vx * dx + car.vy * dy) / len;
    if (intoWall > 0) {
      car.vx -= (dx / len) * intoWall * 1.4;
      car.vy -= (dy / len) * intoWall * 1.4;
      events.scraped = true;
    }
    car.sample = after.index;
  }

  // Drift scoring: sideways speed while sliding, banked when the car straightens out.
  const slide = Math.abs(lateral);
  if (car.drifting && slide > 60) {
    car.driftChain += DRIFT.pointsPerSecond * (slide / 300) * (car.speed / 500) * dt;
    car.driftTimer = 0;
    car.nitro = Math.min(def.nitro, car.nitro + DRIFT.driftRefillPerSecond * dt);
    events.driftTick = true;
  } else if (car.driftChain > 0) {
    car.driftTimer += dt;
    if (car.driftTimer > DRIFT.bankAfterSeconds) {
      car.driftBanked += Math.round(car.driftChain);
      car.driftChain = 0;
      car.driftTimer = 0;
    }
  }
  return events;
}

/** Push two overlapping cars apart and trade a little speed between them. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = PLAYER.radius * 2 - 4;
  if (dist >= min || dist === 0) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (min - dist) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const push = -rel * 0.55;
    a.vx -= nx * push; a.vy -= ny * push;
    b.vx += nx * push; b.vy += ny * push;
  }
  return true;
}

/** A car sitting on a boost pad: speed surge and a nitro refill, once per pass. */
export function checkBoostPad(car, track, time) {
  for (const pad of track.boostPads) {
    const dx = car.x - pad.x;
    const dy = car.y - pad.y;
    if (dx * dx + dy * dy < 34 * 34) {
      if (!car.onBoostPad) {
        car.nitro = Math.min(car.def.nitro, car.nitro + NITRO.padRefill);
        car.boostUntil = time + 0.8;
      }
      car.onBoostPad = true;
      return true;
    }
  }
  car.onBoostPad = false;
  return false;
}

/** A car rolling over an oil slick spins out. Returns true on a fresh spin. */
export function checkOilSlick(car, track, random) {
  if (car.spin > 0) return false;
  for (const slick of track.oilSlicks) {
    const dx = car.x - slick.x;
    const dy = car.y - slick.y;
    if (dx * dx + dy * dy < slick.radius * slick.radius && car.speed > 150) {
      car.spin = 0.9;
      car.spinVelocity = (random() > 0.5 ? 1 : -1) * (7 + random() * 3);
      return true;
    }
  }
  return false;
}

/** A car threading a risk ring banks points and nitro. Returns true on a fresh pass. */
export function checkRiskRing(car, track) {
  for (const ring of track.riskRings) {
    if (ring.taken) continue;
    const dx = car.x - ring.x;
    const dy = car.y - ring.y;
    if (dx * dx + dy * dy < 30 * 30) {
      ring.taken = true;
      car.nitro = Math.min(car.def.nitro, car.nitro + NITRO.ringRefill);
      return true;
    }
  }
  return false;
}
