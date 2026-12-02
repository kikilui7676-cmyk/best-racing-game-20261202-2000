// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between six screens: title, track select, car select, countdown/race,
// paused and results. Mouse clicks work on every menu; the keyboard drives the car.
//
// ?seed=N fixes the race. ?shot=cover|title|rain|finish (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { STEP, BEST_KEY } from './config.js';
import { TRACKS } from './tracks.js';
import { CARS } from './cars.js';
import { createRace, stepRace } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_MUTE, ACTION_LEFT, ACTION_RIGHT, createInput } from './input.js';
import { createRenderer, SCREEN_TITLE, SCREEN_TRACK, SCREEN_CAR, SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_RESULTS } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

/** A staged screenshot scene: paint it twice, then signal the screenshot tool. */
function runShot(name) {
  const scene = stageShot(name, seed);
  renderer.resize();
  let painted = 0;
  function paint() {
    if (scene.race) renderer.draw({ screen: scene.screen, race: scene.race, track: scene.track, car: scene.car, best: scene.best });
    else renderer.draw({ screen: scene.screen, race: null, track: scene.track, car: scene.car, best: scene.best });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** The playable game: menus, the race loop, results, and the way back. */
function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let trackIndex = 0;
  let carIndex = 0;
  let mode = 'race';
  let race = null;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownSecond = -1;
  let finishedNoted = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    race = createRace(TRACKS[trackIndex], CARS[carIndex], mode, seed + Date.now() % 100000);
    screen = SCREEN_COUNTDOWN;
    finishedNoted = false;
    lastCountdownSecond = -1;
    announce(`Race on ${TRACKS[trackIndex].name}. ${mode === 'race' ? 'Five rivals, ' : ''}${TRACKS[trackIndex].laps} laps.`);
  }

  function endRace() {
    screen = SCREEN_RESULTS;
    const pos = race.finishPosition;
    const line = mode === 'race'
      ? `P${pos} on ${race.track.name} — ${race.score.toLocaleString('en-US')} pts`
      : `${race.track.name} time trial — best lap ${race.bestLapOverall.toFixed(2)}s`;
    if (!best || race.score > 0) saveBest(line);
    best = readBest();
    audio.finish();
    announce(`Finished. ${line}. Press Enter to race again.`);
  }

  /** The player's input for one fixed step, from keys (or the pointer while held). */
  function playerControl() {
    const pointer = input.pointer();
    let steer = input.steer();
    if (steer === 0 && pointer.down && race) {
      // Mouse driving: steer toward where the pointer sits, relative to the car.
      const dx = pointer.x - 640;
      steer = dx > 40 ? 1 : dx < -40 ? -1 : 0;
    }
    return {
      steer,
      throttle: pointer.down && race ? 1 : input.throttle(),
      brake: input.brake(),
      nitro: input.nitro(),
      drift: input.drift(),
    };
  }

  function handleMenuActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_LEFT) { trackIndex = (trackIndex + TRACKS.length - 1) % TRACKS.length; }
      if (actions & ACTION_RIGHT) { trackIndex = (trackIndex + 1) % TRACKS.length; }
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        mode = 'race';
        screen = SCREEN_TRACK;
        announce('Choose your circuit.');
      }
    } else if (screen === SCREEN_TRACK) {
      if (actions & ACTION_LEFT) { trackIndex = (trackIndex + TRACKS.length - 1) % TRACKS.length; }
      if (actions & ACTION_RIGHT) { trackIndex = (trackIndex + 1) % TRACKS.length; }
      if (actions & ACTION_CONFIRM) { screen = SCREEN_CAR; announce('Choose your car.'); }
      else if (actions & ACTION_PAUSE) { screen = SCREEN_TITLE; }
    } else if (screen === SCREEN_CAR) {
      if (actions & ACTION_LEFT) { carIndex = (carIndex + CARS.length - 1) % CARS.length; }
      if (actions & ACTION_RIGHT) { carIndex = (carIndex + 1) % CARS.length; }
      if (actions & ACTION_CONFIRM) { audio.unlock(); startRace(); }
      else if (actions & ACTION_PAUSE) { screen = SCREEN_TRACK; }
    } else if (screen === SCREEN_RESULTS) {
      if (actions & ACTION_CONFIRM) startRace();
      else if (actions & ACTION_PAUSE) { screen = SCREEN_TITLE; announce('Neon Velocity Grand Prix.'); }
    }
  }

  function step() {
    if (!race) return;
    if (race.state === 'countdown') {
      const second = Math.ceil(race.countdown);
      if (second !== lastCountdownSecond) {
        lastCountdownSecond = second;
        audio.countdownTick(second <= 0);
      }
    }
    const before = race.state;
    stepRace(race, playerControl(), STEP);
    if (before === 'countdown' && race.state === 'racing') {
      audio.go();
      screen = SCREEN_PLAY;
    }
    if (race.state === 'racing') {
      audio.update(race.player.speed, race.player.drifting, race.player.offTrack);
      if (race.messages.length > 0) {
        const latest = race.messages[race.messages.length - 1];
        if (latest.text.startsWith('RISK RING')) audio.ring();
        else if (latest.text.startsWith('OIL')) audio.spin();
      }
    }
    if (race.state === 'finished' && !finishedNoted) {
      finishedNoted = true;
      endRace();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else {
        while (accumulator >= STEP) {
          step();
          accumulator -= STEP;
          if (screen !== SCREEN_PLAY && screen !== SCREEN_COUNTDOWN) { accumulator = 0; break; }
        }
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
      accumulator = 0;
    } else {
      handleMenuActions(actions);
      accumulator = 0;
      // The title screen's track and car follow the arrow keys directly.
      if (screen === SCREEN_TITLE && (actions & ACTION_LEFT || actions & ACTION_RIGHT)) {
        // Handled in handleMenuActions; nothing more to do.
      }
    }
    // Time trial shortcut from the title screen: press T.
    renderer.draw({
      screen,
      race,
      track: TRACKS[trackIndex],
      car: CARS[carIndex],
      trackIndex,
      carIndex,
      best,
    });
  }

  // The T key (time trial) and R key (restart) are read here, outside the action flags.
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyT' && (screen === SCREEN_TITLE || screen === SCREEN_RESULTS)) {
      mode = 'time';
      audio.unlock();
      startRace();
    } else if (event.code === 'KeyC' && screen === SCREEN_RESULTS) {
      screen = SCREEN_CAR;
    } else if (event.code === 'KeyR' && screen === SCREEN_PAUSED) {
      startRace();
    } else if (event.code === 'KeyQ' && screen === SCREEN_PAUSED) {
      screen = SCREEN_TITLE;
      race = null;
    }
  });

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  window.addEventListener('resize', () => renderer.resize());
  renderer.resize();
  announce('Neon Velocity Grand Prix. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
