// The race itself: the grid, the countdown, the laps, the positions and the score. The world
// owns every driver (the player plus five AI rivals), steps them all through the same physics,
// and turns what happens into events the renderer and the sound engine can show and play.
// AI drivers steer toward a lookahead point on the centreline, brake for the corner ahead,
// and make human mistakes: a wobble, a late brake, a spin on oil.

import { STEP, TRACK_SAMPLES, SCORING, RACE_LAPS } from './config.js';
import { createCar, stepCar, collideCars, checkBoostPad, checkOilSlick, checkRiskRing, nearestSample } from './physics.js';
import { RIVALS, rivalCar } from './cars.js';
import { createRandom } from './random.js';

export const RACE_COUNTDOWN = 3.2;

/** Build a race: mode 'race' (grid of six) or 'time' (the player alone, against the clock). */
export function createRace(track, playerCarDef, mode, seed) {
  const random = createRandom(seed);
  // The track is shared between races: reset the risk rings so every race starts fresh.
  for (const ring of track.riskRings) ring.taken = false;
  const drivers = [];
  const totalLaps = track.laps;
  const player = createCar(track, playerCarDef, 5, 6);
  player.isPlayer = true;
  player.name = 'YOU';
  player.color = playerCarDef.color;
  player.aiWobble = random() * Math.PI * 2;
  drivers.push(player);
  if (mode === 'race') {
    RIVALS.forEach((rival, i) => {
      const car = createCar(track, rivalCar(rival), i, 6);
      car.isPlayer = false;
      car.name = rival.name;
      car.color = rival.color;
      car.rival = rival;
      car.aiTarget = 0;
      car.aiWobble = random() * Math.PI * 2;
      drivers.push(car);
    });
  }
  return {
    track, mode, seed, random,
    drivers, player,
    totalLaps,
    time: 0,
    countdown: RACE_COUNTDOWN,
    state: 'countdown', // countdown | racing | finished
    positions: drivers.map((d) => d),
    score: 0,
    lastEvent: null,
    eventAt: -99,
    particles: [],
    rain: [],
    messages: [],
    results: null,
    finishOrder: [],
    bestLapOverall: 0,
  };
}

/** The AI's steering for one step: chase a lookahead point, brake for the corner ahead. */
export function aiControl(race, car, dt) {
  const track = race.track;
  // The player's autopilot drives with a stand-in rival profile; real rivals carry their own.
  const rival = car.rival ?? { skill: 0.9, nerve: 0.8 };
  const speed = car.speed;
  // Look further ahead the faster the car goes; wobble a little, more for the nervy ones.
  const look = Math.round(6 + speed / 28);
  const targetIndex = (car.sample + look) % TRACK_SAMPLES;
  const p = track.points[targetIndex];
  const wobble = Math.sin(race.time * 1.7 + (car.aiWobble ?? 0)) * 14 * (1 - rival.skill * 0.7);
  const tx = p.x + p.nx * wobble;
  const ty = p.y + p.ny * wobble;
  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  // Brake when the corner ahead is sharper than this speed allows: from the radius of
  // curvature (heading change over the arc it spans), v = sqrt(lateral grip / curvature).
  const aheadIndex = (car.sample + Math.round(14 + speed / 22)) % TRACK_SAMPLES;
  const turn = track.curve[aheadIndex];
  const arcLen = 12 * track.length / TRACK_SAMPLES;
  const kappa = turn / arcLen;
  const cornerSpeed = Math.min(700, Math.max(200, Math.sqrt(1500 / Math.max(kappa, 0.0004))));
  const throttle = speed < cornerSpeed * (0.86 + rival.skill * 0.12) ? 1 : 0;
  const brake = speed > cornerSpeed * 1.05 ? 1 : 0;
  // Nitro on a straight, when the tank is full enough and the driver has the nerve.
  const straightAhead = track.curve[(car.sample + 30) % TRACK_SAMPLES] < 0.08;
  const nitro = straightAhead && car.nitro > 55 && race.random() < rival.nerve * 0.02;
  return { steer, throttle, brake, nitro, drift: false };
}

/** Rank the drivers: finished first, then lap, then progress along the loop. */
export function rankDrivers(race) {
  const order = [...race.drivers];
  order.sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    const la = a.lap + a.progress / TRACK_SAMPLES;
    const lb = b.lap + b.progress / TRACK_SAMPLES;
    return lb - la;
  });
  return order;
}

/** The player's current position (1-based) in the running order. */
export function playerPosition(race) {
  return rankDrivers(race).indexOf(race.player) + 1;
}

function addParticles(race, x, y, count, color, speed, life, size) {
  for (let i = 0; i < count; i += 1) {
    const a = race.random() * Math.PI * 2;
    const v = speed * (0.4 + race.random() * 0.6);
    race.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.6 + race.random() * 0.6), maxLife: life,
      size: size * (0.6 + race.random() * 0.8), color,
    });
  }
}

function burst(race, kind, car) {
  if (kind === 'scrape') addParticles(race, car.x, car.y, 10, '#ffb347', 260, 0.5, 3);
  else if (kind === 'spin') addParticles(race, car.x, car.y, 16, '#ff4d6d', 300, 0.7, 4);
  else if (kind === 'boost') addParticles(race, car.x - Math.cos(car.angle) * 24, car.y - Math.sin(car.angle) * 24, 8, '#37e0ff', 200, 0.4, 4);
  else if (kind === 'ring') addParticles(race, car.x, car.y, 18, '#ffd23e', 320, 0.8, 4);
  else if (kind === 'finish') addParticles(race, car.x, car.y, 40, '#ffd23e', 420, 1.2, 5);
}

function note(race, text, color) {
  race.messages.push({ text, color: color ?? '#f2f5ff', at: race.time, ttl: 2.4 });
}

/** One fixed step of the race. `playerControl` is the player's input for this step. */
export function stepRace(race, playerControl, dt) {
  race.time += dt;
  // Rain: keep a field of drops falling past the camera, recycled forever.
  if (race.track.weather === 'rain') {
    while (race.rain.length < 90) {
      race.rain.push({ x: race.random() * 1600 - 100, y: race.random() * 900 - 100, speed: 700 + race.random() * 400 });
    }
    for (const drop of race.rain) {
      drop.y += drop.speed * dt;
      drop.x -= drop.speed * 0.25 * dt;
      if (drop.y > 900) { drop.y = -20; drop.x = race.random() * 1600 - 100; }
    }
  }

  if (race.state === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.state = 'racing';
      for (const d of race.drivers) d.lapStartTime = race.time;
      note(race, 'GO!', '#3ddc97');
    }
    return;
  }
  if (race.state === 'finished') return;

  for (const car of race.drivers) {
    if (car.finished) continue;
    const control = car.isPlayer ? playerControl : aiControl(race, car, dt);
    checkBoostPad(car, race.track, race.time);
    const events = stepCar(car, control, race.track, dt, race.time);
    if (events.scraped) burst(race, 'scrape', car);
    if (checkOilSlick(car, race.track, race.random)) {
      burst(race, 'spin', car);
      if (car.isPlayer) note(race, 'OIL! Spun out!', '#ff4d6d');
    }
    if (checkRiskRing(car, race.track)) {
      race.score += SCORING.riskRing;
      burst(race, 'ring', car);
      if (car.isPlayer) note(race, `RISK RING +${SCORING.riskRing}`, '#ffd23e');
    }
    if (car.nitroActive) {
      burst(race, 'boost', car);
    }
    // Drift smoke behind a sliding car.
    if (car.drifting) {
      addParticles(race, car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20, 1, 'rgba(200,200,210,0.5)', 40, 0.6, 5);
    }
    // Near miss: the player flashing past a rival at speed.
    if (car.isPlayer) {
      for (const other of race.drivers) {
        if (other === car || other.finished) continue;
        const d = Math.hypot(other.x - car.x, other.y - car.y);
        const closing = Math.abs(car.speed - other.speed);
        if (d < 46 && closing > 120 && race.time - car.nearMissAt > SCORING.nearMissCooldownSeconds) {
          car.nearMissAt = race.time;
          race.score += SCORING.nearMiss;
          note(race, `NEAR MISS +${SCORING.nearMiss}`, '#4fc3f7');
        }
      }
    }
    // Lap bookkeeping for the player: clean-lap and best-lap bonuses, final lap call.
    if (car.isPlayer && car.lapTimes.length > 0) {
      const done = car.lapTimes.length;
      if (done !== car.lapsNoted) {
        car.lapsNoted = done;
        const lapTime = car.lapTimes[done - 1];
        const clean = car.spin === 0 && !car.offTrack;
        if (clean) { race.score += SCORING.cleanLap; note(race, `CLEAN LAP +${SCORING.cleanLap}`, '#3ddc97'); }
        if (race.bestLapOverall === 0 || lapTime < race.bestLapOverall) {
          race.bestLapOverall = lapTime;
          race.score += SCORING.bestLap;
          note(race, `BEST LAP +${SCORING.bestLap}`, '#ffd23e');
        }
        if (car.lap === race.totalLaps) note(race, 'FINAL LAP', '#ffd23e');
      }
    }
    // Finish: the player (or a rival) crosses the line after the last lap.
    if (car.lap > race.totalLaps && !car.finished) {
      car.finished = true;
      car.finishTime = race.time;
      race.finishOrder.push(car);
      if (car.isPlayer) {
        car.driftBanked += Math.round(car.driftChain);
        car.driftChain = 0;
        burst(race, 'finish', car);
      }
    }
  }

  // Car-to-car contact, every pair once.
  for (let i = 0; i < race.drivers.length; i += 1) {
    for (let j = i + 1; j < race.drivers.length; j += 1) {
      collideCars(race.drivers[i], race.drivers[j]);
    }
  }

  // Bank whatever drift chain is still open, and settle the score.
  race.score += 0;
  race.positions = rankDrivers(race);

  // The race ends when the player finishes, or when every driver has.
  if (race.player.finished || race.drivers.every((d) => d.finished)) {
    finishRace(race);
  }

  // Particles age out.
  for (let i = race.particles.length - 1; i >= 0; i -= 1) {
    const p = race.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
  race.messages = race.messages.filter((m) => race.time - m.at < m.ttl);
}

/** Settle the race: positions, points, and the results table. */
export function finishRace(race) {
  race.state = 'finished';
  const order = rankDrivers(race);
  const results = order.map((car, i) => {
    const points = race.mode === 'race' ? SCORING.finishPoints[i] ?? 100 : 0;
    return {
      name: car.name,
      color: car.color,
      position: i + 1,
      time: car.finished ? car.finishTime : null,
      bestLap: car.bestLapTime,
      points,
      isPlayer: car.isPlayer,
    };
  });
  if (race.mode === 'race') {
    const playerResult = results.find((r) => r.isPlayer);
    race.score += playerResult.points;
    race.score += Math.round(race.player.driftBanked);
  } else {
    race.score += Math.round(race.player.driftBanked);
    if (race.bestLapOverall > 0) race.score += Math.round(10000 / race.bestLapOverall);
  }
  race.results = results;
  race.finishPosition = results.find((r) => r.isPlayer).position;
}
