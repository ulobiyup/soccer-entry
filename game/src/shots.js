// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot
// (chase the ball, dribble it upfield, charge a comet shot inside 340 px of the goal),
// so the frame is what a short game really looks like and the same seed always gives
// the same frame.
import { FIELD, GOAL_Y, PITCH, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const END_LIMIT_SECONDS = 600;
const SHOOT_RANGE = 330;
/** The pilot plays like a decent human: it does not sprint at full tilt, and it
 *  fires at about eighty percent charge instead of a perfect full comet every time. */
const CHASE_SPEED = 0.92;
const CHARGE_STEPS = 50;

function autopilot(state, seenBall) {
  const controlled = state.players[state.controlled];
  const ball = seenBall || state.ball;
  const dx = ball.x - controlled.x;
  const dy = ball.y - controlled.y;
  const dBall = Math.hypot(dx, dy);
  const goal = { x: PITCH.x + PITCH.w, y: GOAL_Y };
  const dGoal = Math.hypot(goal.x - state.ball.x, goal.y - state.ball.y);
  const input = { mx: 0, my: 0, charging: false, release: false, pass: false, shootAt: null };
  if (dBall > 42) {
    // Chase the ball, cutting off where it is going.
    const tx = ball.x + ball.vx * 0.25 - controlled.x;
    const ty = ball.y + ball.vy * 0.25 - controlled.y;
    const mag = Math.hypot(tx, ty) || 1;
    input.mx = (tx / mag) * CHASE_SPEED;
    input.my = (ty / mag) * CHASE_SPEED;
    return input;
  }
  // On the ball: carry it at the goal.
  const tx = goal.x - controlled.x;
  const ty = goal.y - controlled.y;
  const mag = Math.hypot(tx, ty) || 1;
  input.mx = (tx / mag) * CHASE_SPEED;
  input.my = (ty / mag) * CHASE_SPEED;
  if (dGoal < SHOOT_RANGE) {
    input.charging = true;
  } else {
    // Swarmed by magenta shirts and nowhere near the goal: pass out of trouble
    // instead of dribbling into the pack.
    const pressured = state.players.some(
      (p) => p.team === 1 && p.role !== 'GK' && Math.hypot(p.x - state.ball.x, p.y - state.ball.y) < 75,
    );
    if (pressured) input.pass = true;
  }
  return input;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { mx: 0, my: 0, charging: false, release: false, pass: false, shootAt: null }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  let charging = false;
  let chargeSteps = 0;
  // The pilot reacts to where the ball was a fifth of a second ago, like a human
  // would — without the lag it never loses the ball and the match is a blowout.
  const seen = [];
  for (let index = 0; index < limit / STEP; index += 1) {
    seen.push({ x: state.ball.x, y: state.ball.y, vx: state.ball.vx, vy: state.ball.vy });
    if (seen.length > 12) seen.shift();
    const old = seen[0];
    const input = autopilot(state, old);
    if (input.charging) {
      charging = true;
      chargeSteps += 1;
      if (chargeSteps >= CHARGE_STEPS) {
        // A full charge, then let fly at the goal.
        input.charging = false;
        input.release = true;
        charging = false;
        chargeSteps = 0;
      }
    } else {
      charging = false;
      chargeSteps = 0;
    }
    const events = world.step(STEP, input, false);
    if (events & EVENT_OVER) break;
    if (state.over) break;
  }
  const over = state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: state.goalsScored };
}
