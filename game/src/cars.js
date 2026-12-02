// The garage: six cars that play differently, and the five rivals that fill the grid.
// A car's numbers are its character: top speed, acceleration, grip, steering and how much
// nitro it carries. The AI field uses the same cars, so a rival's behaviour is readable from
// its paint and its line through a corner.

export const CARS = [
  {
    id: 'comet', name: 'COMET GT', driver: 'YOU', color: '#ffd23e', trim: '#1b1e28',
    topSpeed: 620, accel: 430, grip: 7.5, steer: 2.6, nitro: 100,
    blurb: 'Balanced all-rounder. Nothing wrong.',
  },
  {
    id: 'falcon', name: 'FALCON S', driver: 'YOU', color: '#ff4d6d', trim: '#2a0e16',
    topSpeed: 690, accel: 380, grip: 6.4, steer: 2.4, nitro: 90,
    blurb: 'Fastest on a straight, loose in corners.',
  },
  {
    id: 'rhino', name: 'RHINO X', driver: 'YOU', color: '#3ddc97', trim: '#0c241a',
    topSpeed: 570, accel: 480, grip: 9.2, steer: 2.2, nitro: 110,
    blurb: 'Heavy and planted. Slow at the top end.',
  },
  {
    id: 'wasp', name: 'WASP R', driver: 'YOU', color: '#4fc3f7', trim: '#0e2233',
    topSpeed: 600, accel: 560, grip: 7.0, steer: 3.1, nitro: 95,
    blurb: 'Featherweight rocket off the line.',
  },
  {
    id: 'viper', name: 'VIPER D', driver: 'YOU', color: '#b388ff', trim: '#1d1233',
    topSpeed: 640, accel: 420, grip: 5.6, steer: 3.3, nitro: 100,
    blurb: 'Drift specialist. Banks huge chains.',
  },
  {
    id: 'titan', name: 'TITAN N', driver: 'YOU', color: '#ff9f1c', trim: '#2b1a05',
    topSpeed: 630, accel: 440, grip: 7.2, steer: 2.5, nitro: 140,
    blurb: 'Nitro monster: a bigger tank, more often.',
  },
];

/** The five rivals: name, car, paint, skill (0-1, higher is faster) and nerve. */
export const RIVALS = [
  { name: 'VEX', carId: 'falcon', color: '#ff4d6d', skill: 0.97, nerve: 0.9, taunt: 'Vex takes the inside. Always.' },
  { name: 'NOVA', carId: 'wasp', color: '#37e0ff', skill: 0.93, nerve: 0.75, taunt: 'Nova never lifts. Never.' },
  { name: 'BRICK', carId: 'rhino', color: '#3ddc97', skill: 0.88, nerve: 0.6, taunt: 'Brick brakes early and still beats you out.' },
  { name: 'MIRA', carId: 'viper', color: '#b388ff', skill: 0.84, nerve: 0.85, taunt: 'Mira drifts the hairpin like it owes her money.' },
  { name: 'JUNO', carId: 'titan', color: '#ff9f1c', skill: 0.79, nerve: 0.5, taunt: 'Juno saves her nitro for the last lap.' },
];

/** The car definition with this id, or the first one. */
export function carById(id) {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}

/** A rival's full car definition, by the car id it drives. */
export function rivalCar(rival) {
  return carById(rival.carId);
}
