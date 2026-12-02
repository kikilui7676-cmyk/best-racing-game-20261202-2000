// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// World units are pixels on a track map roughly 3600x2600; speeds are px/s.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** How many centreline samples each track is resampled to (a closed loop). */
export const TRACK_SAMPLES = 600;

/** Laps per race on each track; time trial uses the same count. */
export const RACE_LAPS = { sunset: 3, harbor: 3, ridge: 4 };

export const PLAYER = {
  halfLength: 22,
  halfWidth: 11,
  /** Radius used for car-to-car collision circles. */
  radius: 20,
};

/** Nitro: capacity in units, drain and refill rates. */
export const NITRO = {
  capacity: 100,
  drainPerSecond: 55,
  driftRefillPerSecond: 6,
  ringRefill: 40,
  padRefill: 25,
  /** Top-speed multiplier while the nitro key is held and the tank is not empty. */
  speedMultiplier: 1.28,
  accelMultiplier: 1.9,
};

/** Drift (handbrake) tuning: how much lateral slide survives, and what it pays. */
export const DRIFT = {
  gripWhileDrifting: 1.6,
  gripNormal: 7.5,
  gripOffTrack: 3.2,
  steerBoost: 1.7,
  /** Score points per second of sideways slide, scaled by speed. */
  pointsPerSecond: 90,
  /** A drift chain banks when the car straightens out for this long. */
  bankAfterSeconds: 0.9,
};

export const SCORING = {
  finishPoints: [1000, 700, 500, 350, 250, 150],
  cleanLap: 500,
  bestLap: 300,
  riskRing: 250,
  nearMiss: 100,
  nearMissCooldownSeconds: 2,
};

export const PALETTE = {
  backdrop: '#0b0e1a',
  panel: 'rgba(10, 14, 28, 0.82)',
  panelBorder: '#2b3a67',
  text: '#f2f5ff',
  muted: '#9aa7c7',
  accent: '#ffd23e',
  danger: '#ff4d6d',
  ok: '#3ddc97',
  speed: '#4fc3f7',
  // Track themes, one per circuit.
  sunset: { ground: '#3d7a44', groundAlt: '#35703d', asphalt: '#3a3f4a', edge: '#e8e8e8', line: '#ffd23e', sky: '#1c2b52' },
  harbor: { ground: '#141824', groundAlt: '#181d2c', asphalt: '#2c2f3a', edge: '#ff2e88', line: '#37e0ff', sky: '#0a0c16' },
  ridge: { ground: '#4a5568', groundAlt: '#42506a', asphalt: '#33373f', edge: '#f2f5ff', line: '#ff9f1c', sky: '#232c3d' },
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where best laps and best results are kept between visits (this browser only). */
export const BEST_KEY = 'neon-velocity-gp.best';
