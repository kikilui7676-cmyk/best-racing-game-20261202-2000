// Keyboard and mouse input. Held keys give steering and pedals; one-shot presses (confirm,
// pause, nitro tap, mute) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. The mouse steers menus and can
// also drive: hold the left button and the car steers toward the pointer.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_LEFT = 8;
export const ACTION_RIGHT = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const NITRO = new Set(['ShiftLeft', 'ShiftRight', 'KeyN']);
const DRIFT = new Set(['KeyX', 'KeyC']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let nitro = false;
  let drift = false;
  let actions = 0;
  let pointerX = 0;
  let pointerY = 0;
  let pointerDown = false;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (NITRO.has(event.code)) nitro = true;
    else if (DRIFT.has(event.code)) drift = true;
    else if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (MUTE.has(event.code)) { if (!event.repeat) actions |= ACTION_MUTE; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (NITRO.has(event.code)) nitro = false;
    else if (DRIFT.has(event.code)) drift = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false; down = false; left = false; right = false; nitro = false; drift = false;
    pointerDown = false;
  });
  /** Pointer position in logical 1280x720 pixels, matching the draw transform. */
  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / 1280, rect.height / 720);
    const ox = (rect.width - 1280 * scale) / 2;
    const oy = (rect.height - 720 * scale) / 2;
    return {
      x: (event.clientX - rect.left - ox) / scale,
      y: (event.clientY - rect.top - oy) / scale,
    };
  }
  canvas.addEventListener('pointermove', (event) => {
    const p = toLogical(event);
    pointerX = p.x;
    pointerY = p.y;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const p = toLogical(event);
    pointerX = p.x;
    pointerY = p.y;
    pointerDown = true;
    actions |= ACTION_CONFIRM;
  });
  canvas.addEventListener('pointerup', () => { pointerDown = false; });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    steer() { return (right ? 1 : 0) - (left ? 1 : 0); },
    /** 1 while the accelerator is held, 0 otherwise. */
    throttle() { return up ? 1 : 0; },
    /** 1 while the brake / reverse key is held, 0 otherwise. */
    brake() { return down ? 1 : 0; },
    /** True while the nitro key is held. */
    nitro() { return nitro; },
    /** True while the drift (handbrake) key is held. */
    drift() { return drift; },
    /** Pointer position in canvas pixels, and whether the button is held. */
    pointer() { return { x: pointerX, y: pointerY, down: pointerDown }; },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Queue a menu step (used by clickable arrows on the select screens). */
    queueLeft() { actions |= ACTION_LEFT; },
    queueRight() { actions |= ACTION_RIGHT; },
  };
}
