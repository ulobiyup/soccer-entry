// Keyboard and pointer input. Held keys give a steering vector; Space is dual-purpose:
// a quick tap passes to a team-mate, holding it charges a power shot and letting go
// shoots. A mouse click shoots toward the clicked point. One-shot presses (start,
// restart, pause, pass, shoot) are queued as flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice.
import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CHARGE = new Set(['Space']);
const PAUSE = new Set(['KeyP', 'Escape']);

/** A Space press shorter than this is a pass; longer is a charged shot. */
const TAP_MS = 180;

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let actions = 0;
  let charging = false;
  let spaceDownAt = 0;
  let release = false;
  let pass = false;
  let shootAt = null;
  let shootAtNow = false;
  let mouse = null;

  function toField(clientX, clientY) {
    const rect = target.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (clientX - rect.left - ox) / scale,
      y: (clientY - rect.top - oy) / scale,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (CHARGE.has(event.code)) {
      if (!event.repeat) {
        charging = true;
        spaceDownAt = performance.now();
      }
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (CHARGE.has(event.code)) {
      charging = false;
      if (performance.now() - spaceDownAt < TAP_MS) pass = true;
      else release = true;
    }
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    charging = false;
  });
  target.addEventListener('pointermove', (event) => {
    mouse = toField(event.clientX, event.clientY);
  });
  target.addEventListener('pointerdown', (event) => {
    const point = toField(event.clientX, event.clientY);
    mouse = point;
    shootAt = point;
    shootAtNow = true;
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The steering vector, -1..1 on each axis. */
    move() {
      return {
        mx: (right ? 1 : 0) - (left ? 1 : 0),
        my: (down ? 1 : 0) - (up ? 1 : 0),
      };
    },
    charging() {
      return charging;
    },
    /** The mouse position in field coordinates, or null before the first move. */
    aim() {
      return mouse;
    },
    /** One-shot: Space was released after a hold (a charged shot). */
    takeRelease() {
      const taken = release;
      release = false;
      return taken;
    },
    /** One-shot: Space was tapped (a pass). */
    takePass() {
      const taken = pass;
      pass = false;
      return taken;
    },
    /** One-shot: the point a click asked to shoot at, or null. */
    takeShootAt() {
      if (!shootAtNow) return null;
      shootAtNow = false;
      return shootAt;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
