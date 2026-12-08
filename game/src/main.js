// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the match. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_OVER, EVENT_SAVE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { playGoal, playKick, playPass, playSave, playWhistle, unlockAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    unlockAudio();
    input.takeShootAt(); // The click that kicked off must not also shoot.
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Two minutes on the clock. Cyan kicks off.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.goalsScored > best) {
      best = world.state.goalsScored;
      saveBest(best);
    }
    playWhistle();
    announce(`Full time. Cyan ${world.state.score[0]}, Magenta ${world.state.score[1]}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, charging: false, release: false, pass: false, shootAt: null }, true);
      return;
    }
    const move = input.move();
    const controlled = world.state.players[world.state.controlled];
    const ball = world.state.ball;
    const nearBall = Math.hypot(controlled.x - ball.x, controlled.y - ball.y) < 46;
    const clickShot = input.takeShootAt();
    const didPass = input.takePass();
    const didRelease = input.takeRelease();
    const chargeBefore = world.state.charge;
    const events = world.step(STEP, {
      mx: move.mx,
      my: move.my,
      charging: input.charging(),
      release: didRelease,
      pass: didPass,
      shootAt: clickShot,
    }, false);
    if (clickShot && nearBall) playKick(0.5);
    if (didPass && nearBall) playPass();
    if (didRelease && nearBall) playKick(chargeBefore);
    if (events & EVENT_GOAL) {
      playGoal();
      const scorer = world.state.lastScorer === 0 ? 'Cyan' : 'Magenta';
      announce(`Goal! ${scorer} scores. ${world.state.score[0]} - ${world.state.score[1]}. Glow Rush is on.`);
    } else if (events & EVENT_SAVE) {
      playSave();
    }
    if (world.state.over) endGame();
    else if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Neon Derby. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
