// The screenshot scenes behind ?shot=cover|title|rain|finish. Each one plays the real rules
// forward from a fresh race for a fixed number of steps, steered by an autopilot that drives
// like a decent player (full throttle, brake for corners, nitro on straights, drift through
// the hairpin), so the frame is what a real race looks like and the same seed always gives
// the same frame. The finish scene stages the player at the last corner of the final lap
// and lets the race settle, so the results table is real too.

import { STEP } from './config.js';
import { createRace, stepRace, aiControl } from './world.js';
import { trackById } from './tracks.js';
import { carById } from './cars.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_RESULTS } from './render.js';

/** The player's autopilot: the same AI brain, with the player's car and a braver nerve. */
function playerAutopilot(race, car) {
  const control = aiControl(race, car, STEP);
  // A braver line: nitro whenever the tank is half full and the road ahead is straight.
  const ahead = race.track.curve[(car.sample + 30) % 600];
  if (ahead < 0.08 && car.nitro > 40) control.nitro = true;
  return control;
}

/** Run the race forward for `seconds` of simulated time, autopilot at the wheel. */
function simulate(race, seconds, pilot) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.state === 'finished') break;
    stepRace(race, pilot(race, race.player), STEP);
  }
}

/**
 * Set up the named scene and return the screen to draw over it. The race object is returned
 * too, so the boot code can draw it; the title scene has no race and returns null.
 */
export function stageShot(name, seed) {
  if (name === 'title') {
    return { screen: SCREEN_TITLE, race: null, track: trackById('harbor'), car: carById('comet'), best: 'P1 on SUNSET OVAL — 2:41.07' };
  }
  if (name === 'rain') {
    const race = createRace(trackById('ridge'), carById('viper'), 'race', seed);
    simulate(race, 34, playerAutopilot);
    return { screen: SCREEN_PLAY, race, track: race.track, car: race.player.def, best: null };
  }
  if (name === 'finish') {
    // A whole race, driven to the flag by the autopilot: the results table is real —
    // real lap times, real finish times, a real score — not a staged snapshot.
    const race = createRace(trackById('sunset'), carById('comet'), 'race', seed);
    simulate(race, 200, playerAutopilot);
    return { screen: race.state === 'finished' ? SCREEN_RESULTS : SCREEN_PLAY, race, track: race.track, car: race.player.def, best: null };
  }
  // Default: the cover — a mid-race fight on the harbor circuit, lap 2, speed up.
  const race = createRace(trackById('harbor'), carById('falcon'), 'race', seed);
  simulate(race, 30, playerAutopilot);
  return { screen: SCREEN_PLAY, race, track: race.track, car: race.player.def, best: null };
}
