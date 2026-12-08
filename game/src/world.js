// Neon Derby's rules and state, with no drawing and no browser in it: two teams of five
// on a neon pitch, a ball with real momentum, charged power shots, passes, keeper saves,
// a two-minute clock and a Glow Rush that doubles the next goal for ten seconds after any
// goal. step() advances one fixed step and returns what happened as bit flags, so the
// caller can react without the world knowing about screens or sound. Nothing here
// allocates after createWorld returns, and nothing uses Math.random: the seeded random
// passed in decides every wobble, so a seed always replays the same match.
import {
  BALL, CHARGE, FIELD, GOAL, GOAL_Y, MATCH_SECONDS, PITCH, PLAYER, RUSH_SECONDS,
  CELEBRATE_SECONDS,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_OVER = 4;

/** Formation spots for a team that attacks toward +x (cyan). Magenta mirrors them. */
const SPOTS = [
  { role: 'GK', x: 0.03, y: 0.5 },
  { role: 'DF', x: 0.22, y: 0.28 },
  { role: 'DF', x: 0.22, y: 0.72 },
  { role: 'FW', x: 0.42, y: 0.32 },
  { role: 'FW', x: 0.42, y: 0.68 },
];
const KICKOFF_BALL_TEAM = 0;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < 5; index += 1) {
      const spot = SPOTS[index];
      players.push({
        team, role: spot.role, num: index + 1,
        x: 0, y: 0, vx: 0, vy: 0,
        home: { x: 0, y: 0 },
        kickCd: 0, stagger: 0, controlled: false,
      });
    }
  }
  const ball = { x: 0, y: 0, vx: 0, vy: 0, squash: 0, owner: -1, ownerSince: 0, trail: [] };
  for (let index = 0; index < 14; index += 1) ball.trail.push({ x: 0, y: 0 });
  const particles = [];
  for (let index = 0; index < 80; index += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, hue: 0 });
  }

  const state = {
    players, ball, particles,
    score: [0, 0],
    timeLeft: MATCH_SECONDS,
    elapsed: 0,
    rush: 0,
    celebrate: 0,
    lastScorer: -1,
    charge: 0,
    charging: false,
    trauma: 0,
    hitStop: 0,
    over: false,
    goldenGoal: false,
    /** Seconds spent in golden goal; a tie still standing after 90 of them is a draw. */
    ggTime: 0,
    controlled: 0,
    /** Goals the cyan side scored; the title screen shows the best of these. */
    goalsScored: 0,
  };

  function spotFor(player, index) {
    const spot = SPOTS[index % 5];
    const fx = player.team === 0 ? spot.x : 1 - spot.x;
    return {
      x: PITCH.x + fx * PITCH.w,
      y: PITCH.y + spot.y * PITCH.h,
    };
  }

  function placeFormation(kickoffTeam) {
    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      const home = spotFor(player, index % 5);
      player.home = home;
      player.x = home.x;
      player.y = home.y;
      player.vx = 0;
      player.vy = 0;
      player.kickCd = 0;
      player.stagger = 0;
    }
    // The kickoff team's nearest forward starts a step behind the ball.
    const kicker = players[kickoffTeam === 0 ? 4 : 9];
    kicker.x = FIELD.width / 2 + (kickoffTeam === 0 ? -34 : 34);
    kicker.y = GOAL_Y;
    ball.x = FIELD.width / 2;
    ball.y = GOAL_Y;
    ball.vx = 0;
    ball.vy = 0;
    ball.squash = 0;
    ball.owner = -1;
    for (const point of ball.trail) {
      point.x = ball.x;
      point.y = ball.y;
    }
    state.charge = 0;
    state.charging = false;
  }

  function reset() {
    state.score = [0, 0];
    state.timeLeft = MATCH_SECONDS;
    state.elapsed = 0;
    state.rush = 0;
    state.celebrate = 0;
    state.lastScorer = -1;
    state.trauma = 0;
    state.hitStop = 0;
    state.over = false;
    state.goldenGoal = false;
    state.ggTime = 0;
    state.goalsScored = 0;
    for (const particle of particles) particle.active = false;
    placeFormation(KICKOFF_BALL_TEAM);
  }

  function burst(x, y, hue, count, power) {
    let made = 0;
    for (const particle of particles) {
      if (made >= count) break;
      if (particle.active) continue;
      particle.active = true;
      particle.x = x;
      particle.y = y;
      const angle = random() * Math.PI * 2;
      const speed = power * (0.35 + random() * 0.65);
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed - power * 0.35;
      particle.max = 0.7 + random() * 0.7;
      particle.life = particle.max;
      particle.hue = hue + (random() - 0.5) * 40;
      made += 1;
    }
  }

  function addTrauma(amount) {
    state.trauma = Math.min(1, state.trauma + amount);
  }

  /** Whoever is closest to the ball on the cyan side is the one the human drives. */
  function pickControlled() {
    let best = 0;
    let bestD = Infinity;
    for (let index = 0; index < 5; index += 1) {
      const player = players[index];
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestD) {
        bestD = d;
        best = index;
      }
    }
    for (let index = 0; index < 5; index += 1) players[index].controlled = index === best;
    state.controlled = best;
  }

  function movePlayer(player, tx, ty, dt, speed) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) {
      player.vx = 0;
      player.vy = 0;
      return;
    }
    const cap = Math.min(speed, (d / dt) * 0.9);
    player.vx = (dx / d) * cap;
    player.vy = (dy / d) * cap;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = clamp(player.x, PITCH.x - 4, PITCH.x + PITCH.w + 4);
    player.y = clamp(player.y, PITCH.y - 4, PITCH.y + PITCH.h + 4);
  }

  function kickBall(player, tx, ty, power, spread) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy) || 1;
    const wobble = (random() - 0.5) * spread;
    const angle = Math.atan2(dy, dx) + wobble;
    ball.vx = Math.cos(angle) * power;
    ball.vy = Math.sin(angle) * power;
    ball.squash = 0.16;
    ball.owner = -1;
    player.kickCd = PLAYER.kickCooldown;
  }

  function opponentGoal(team) {
    return team === 0
      ? { x: PITCH.x + PITCH.w, y: GOAL_Y }
      : { x: PITCH.x, y: GOAL_Y };
  }

  function ownGoal(team) {
    return team === 0
      ? { x: PITCH.x, y: GOAL_Y }
      : { x: PITCH.x + PITCH.w, y: GOAL_Y };
  }

  /** Possession: whoever touches a loose ball dribbles it, and keeps it until a fast
   *  challenger sprints in and knocks it loose. A slow touch never steals the ball,
   *  so attacks survive being crowded and tackles are deliberate, not accidental. */
  function contactKick(player, dt) {
    const radius = (player.role === 'GK' ? PLAYER.keeperRadius : PLAYER.radius) + BALL.radius;
    if (dist(player.x, player.y, ball.x, ball.y) > radius || player.kickCd > 0) return false;
    const speed = Math.hypot(player.vx, player.vy);
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    if (speed < 30 && ballSpeed < 60) return false;
    const index = players.indexOf(player);
    if (ball.owner !== -1 && ball.owner !== index) {
      const owner = players[ball.owner];
      if (owner && owner.team === player.team) return false;
      // A fresh first touch cannot be tackled for a beat: the carrier gets a
      // moment to play the ball instead of losing it on contact.
      if (state.elapsed - ball.ownerSince < 0.45) {
        player.kickCd = 0.1;
        return false;
      }
      // A fast challenge knocks the ball loose; a slow one bounces off the carrier.
      if (speed < 220) {
        player.kickCd = 0.1;
        return false;
      }
      const away = Math.atan2(ball.y - player.y, ball.x - player.x);
      ball.vx = Math.cos(away) * 430;
      ball.vy = Math.sin(away) * 430;
      ball.squash = 0.16;
      ball.owner = -1;
      player.kickCd = PLAYER.kickCooldown;
      return true;
    }
    if (ballSpeed < 300) {
      // Close control: carry the ball a step ahead of the feet.
      if (ball.owner !== index) {
        ball.owner = index;
        ball.ownerSince = state.elapsed;
      }
      ball.vx = player.vx * 1.08 + (ball.x - player.x) * 2;
      ball.vy = player.vy * 1.08 + (ball.y - player.y) * 2;
      player.kickCd = 0.08;
      return true;
    }
    const away = Math.atan2(ball.y - player.y, ball.x - player.x);
    let tx = ball.x + Math.cos(away) * 60;
    let ty = ball.y + Math.sin(away) * 60;
    if (player.team === 1 && player.role !== 'GK') {
      // Magenta carries the ball toward the cyan goal.
      const goal = ownGoal(1);
      tx = goal.x;
      ty = goal.y + (random() - 0.5) * 90;
    }
    if (player.team === 0 && player.role !== 'GK' && !player.controlled) {
      // A cyan team-mate knocks it upfield instead of dithering.
      const goal = opponentGoal(0);
      tx = goal.x;
      ty = ball.y + (goal.y - ball.y) * 0.3;
    }
    const power = Math.min(430, 170 + speed * BALL.dribblePush);
    kickBall(player, tx, ty, power, 0.12);
    return true;
  }

  function keeperSave(player) {
    // Never parry your own team-mate's dribble.
    if (ball.owner !== -1 && players[ball.owner].team === player.team) return false;
    const radius = PLAYER.keeperRadius + BALL.radius + 14;
    if (dist(player.x, player.y, ball.x, ball.y) > radius) return false;
    const goal = ownGoal(player.team);
    const away = player.team === 0 ? 1 : -1;
    ball.vx = away * (520 + random() * 160);
    ball.vy = (random() - 0.5) * 420;
    ball.squash = 0.16;
    ball.owner = -1;
    player.kickCd = PLAYER.kickCooldown;
    player.stagger = PLAYER.stagger;
    addTrauma(0.35);
    return true;
  }

  function goalScored(team) {
    const points = state.rush > 0 ? 2 : 1;
    state.score[team] += points;
    if (team === 0) state.goalsScored += points;
    state.lastScorer = team;
    state.rush = RUSH_SECONDS;
    state.celebrate = CELEBRATE_SECONDS;
    state.charge = 0;
    state.charging = false;
    ball.owner = -1;
    addTrauma(1);
    state.hitStop = 0.12;
    burst(team === 0 ? PITCH.x + PITCH.w : PITCH.x, GOAL_Y, team === 0 ? 190 : 320, 60, 420);
    if (state.goldenGoal) state.over = true;
  }

  function checkGoal() {
    const inMouth = ball.y > GOAL_Y - GOAL.half && ball.y < GOAL_Y + GOAL.half;
    if (inMouth && ball.x < PITCH.x - 4) {
      goalScored(1);
      return true;
    }
    if (inMouth && ball.x > PITCH.x + PITCH.w + 4) {
      goalScored(0);
      return true;
    }
    return false;
  }

  function bounceWalls() {
    if (ball.y < PITCH.y + BALL.radius) {
      ball.y = PITCH.y + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.72;
    }
    if (ball.y > PITCH.y + PITCH.h - BALL.radius) {
      ball.y = PITCH.y + PITCH.h - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.72;
    }
    const inMouth = ball.y > GOAL_Y - GOAL.half && ball.y < GOAL_Y + GOAL.half;
    if (!inMouth) {
      if (ball.x < PITCH.x + BALL.radius) {
        ball.x = PITCH.x + BALL.radius;
        ball.vx = Math.abs(ball.vx) * 0.72;
      }
      if (ball.x > PITCH.x + PITCH.w - BALL.radius) {
        ball.x = PITCH.x + PITCH.w - BALL.radius;
        ball.vx = -Math.abs(ball.vx) * 0.72;
      }
    } else {
      // Behind the goal line the net stops the ball.
      if (ball.x < PITCH.x - GOAL.depth) {
        ball.x = PITCH.x - GOAL.depth;
        ball.vx = Math.abs(ball.vx) * 0.4;
      }
      if (ball.x > PITCH.x + PITCH.w + GOAL.depth) {
        ball.x = PITCH.x + PITCH.w + GOAL.depth;
        ball.vx = -Math.abs(ball.vx) * 0.4;
      }
    }
  }

  function stepAi(player, dt) {
    if (player.stagger > 0) return;
    const dir = player.team === 0 ? 1 : -1;
    if (player.role === 'GK') {
      const goal = ownGoal(player.team);
      const ballNear = dist(ball.x, ball.y, goal.x, goal.y) < 260;
      const targetX = goal.x + dir * 26;
      // Anticipate: when the ball is flying at the goal, meet it where it will cross
      // the line, not where it is now. The read is never perfect: a keeper guesses
      // the height within a few dozen pixels, so a well-placed shot beats them.
      const closing = player.team === 0 ? -ball.vx : ball.vx;
      let targetY;
      if (closing > 60) {
        const timeToLine = Math.abs(ball.x - goal.x) / closing;
        const readError = (random() - 0.5) * 40;
        targetY = clamp(
          ball.y + ball.vy * timeToLine + readError,
          GOAL_Y - GOAL.half - 30,
          GOAL_Y + GOAL.half + 30,
        );
      } else if (ballNear) {
        targetY = clamp(ball.y, GOAL_Y - GOAL.half - 10, GOAL_Y + GOAL.half + 10);
      } else {
        targetY = GOAL_Y + (ball.y - GOAL_Y) * 0.25;
      }
      movePlayer(player, targetX, targetY, dt, PLAYER.keeperSpeed);
      return;
    }
    const home = player.home;
    const ballSide = player.team === 0
      ? ball.x < FIELD.width / 2 + 60
      : ball.x > FIELD.width / 2 - 60;
    const dBall = dist(player.x, player.y, ball.x, ball.y);
    const nearestMate = nearestToBall(player.team);
    if (player.team === 1 && nearestMate === player) {
      // Chase the ball, then carry it toward the cyan goal.
      const leadX = ball.x + ball.vx * 0.22;
      const leadY = ball.y + ball.vy * 0.22;
      movePlayer(player, leadX, leadY, dt, PLAYER.speed);
      const mine = ball.owner === players.indexOf(player);
      if (mine && player.kickCd <= 0) {
        const dGoal = dist(ball.x, ball.y, ownGoal(1).x, ownGoal(1).y);
        if (dGoal < 300) {
          // In range: shoot even under pressure — a crowded box is where goals come from.
          const goal = ownGoal(1);
          kickBall(player, goal.x, goal.y + (random() - 0.5) * 70, BALL.aiShotPower, 0.08);
        } else {
          // Pressured by a cyan shirt: pass upfield instead of losing it.
          let presser = null;
          for (let i = 0; i < 5; i += 1) {
            if (dist(players[i].x, players[i].y, ball.x, ball.y) < 80) {
              presser = players[i];
              break;
            }
          }
          if (presser) {
            let bestMate = null;
            let bestScore = -Infinity;
            for (let j = 6; j < 10; j += 1) {
              const mate = players[j];
              if (mate === player) continue;
              const score = (FIELD.width - mate.x) * 1.2 - dist(mate.x, mate.y, ball.x, ball.y) * 0.5;
              if (score > bestScore) {
                bestScore = score;
                bestMate = mate;
              }
            }
            if (bestMate) kickBall(player, bestMate.x, bestMate.y, BALL.passPower, 0.04);
          }
        }
      }
      return;
    }
    if (player.team === 1) {
      // Support: hold a spot shifted slightly toward the ball, not a swarm on it.
      const shiftX = (ball.x - FIELD.width / 2) * 0.15;
      movePlayer(player, home.x + shiftX, home.y + (ball.y - GOAL_Y) * 0.12, dt, PLAYER.speed * 0.85);
      return;
    }
    // Cyan team-mates: hold shape; only step in when the ball is right at their feet,
    // so the press is the human's job and magenta can build an attack.
    if (ballSide && dBall < 130) {
      movePlayer(player, ball.x, ball.y, dt, PLAYER.speed * 0.8);
      return;
    }
    movePlayer(player, home.x + (ball.x - FIELD.width / 2) * 0.14, home.y + (ball.y - GOAL_Y) * 0.14, dt, PLAYER.speed * 0.8);
  }

  function nearestToBall(team) {
    let best = null;
    let bestD = Infinity;
    for (const player of players) {
      if (player.team !== team || player.role === 'GK') continue;
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestD) {
        bestD = d;
        best = player;
      }
    }
    return best;
  }

  /**
   * One fixed step. `input` is { mx, my, charging, release, pass, shootAt } for the human
   * side; `harmless` runs the title-screen backdrop (no clock, no goals, no score).
   */
  function step(dt, input, harmless) {
    let events = 0;
    if (state.hitStop > 0) {
      state.hitStop -= dt;
      return 0;
    }
    if (state.celebrate > 0) {
      state.celebrate -= dt;
      updateParticles(dt);
      if (state.celebrate <= 0 && !state.over) {
        placeFormation(state.lastScorer === 0 ? 1 : 0);
      }
      return 0;
    }
    if (!harmless && !state.over && !state.goldenGoal) {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        if (state.score[0] === state.score[1]) {
          state.goldenGoal = true;
          state.timeLeft = 0;
        } else {
          state.timeLeft = 0;
          state.over = true;
          events |= EVENT_OVER;
        }
      }
    }
    if (!harmless && state.goldenGoal && !state.over) {
      state.ggTime += dt;
      if (state.ggTime > 90) {
        state.over = true;
        events |= EVENT_OVER;
      }
    }
    state.elapsed += dt;
    if (state.rush > 0) state.rush = Math.max(0, state.rush - dt);
    if (state.trauma > 0) state.trauma = Math.max(0, state.trauma - dt * 1.6);
    if (ball.squash > 0) ball.squash = Math.max(0, ball.squash - dt);

    for (const player of players) {
      if (player.kickCd > 0) player.kickCd -= dt;
      if (player.stagger > 0) player.stagger -= dt;
    }

    pickControlled();
    const controlled = players[state.controlled];

    // The human's player.
    if (!harmless && input) {
      const mx = input.mx || 0;
      const my = input.my || 0;
      const len = Math.hypot(mx, my);
      const scale = len > 0.05 ? Math.min(1, len) : 0;
      const nx = len > 0 ? mx / len : 0;
      const ny = len > 0 ? my / len : 0;
      const speed = PLAYER.speed * scale;
      controlled.vx = nx * speed;
      controlled.vy = ny * speed;
      controlled.x = clamp(controlled.x + controlled.vx * dt, PITCH.x - 4, PITCH.x + PITCH.w + 4);
      controlled.y = clamp(controlled.y + controlled.vy * dt, PITCH.y - 4, PITCH.y + PITCH.h + 4);

      const nearBall = dist(controlled.x, controlled.y, ball.x, ball.y) < 46;
      if (input.charging && nearBall) {
        state.charging = true;
        state.charge = Math.min(1, state.charge + dt / CHARGE.maxTime);
      } else if (!input.charging) {
        state.charging = false;
      }
      if (input.release) {
        if (nearBall) {
          const power = CHARGE.minPower + (CHARGE.maxPower - CHARGE.minPower) * state.charge;
          const goal = opponentGoal(0);
          let tx = goal.x;
          let ty = goal.y + (random() - 0.5) * 90;
          if (input.shootAt) {
            tx = input.shootAt.x;
            ty = input.shootAt.y;
          }
          kickBall(controlled, tx, ty, power, 0.09);
          if (state.charge > 0.65) {
            addTrauma(0.4);
            state.hitStop = 0.06;
            burst(ball.x, ball.y, 50, 14, 260);
          }
        }
        state.charge = 0;
        state.charging = false;
      }
      if (input.pass && nearBall) {
        let bestMate = null;
        let bestScore = -Infinity;
        for (let index = 1; index < 5; index += 1) {
          const mate = players[index];
          const forward = mate.x - controlled.x;
          const score = forward * 1.6 - dist(mate.x, mate.y, ball.x, ball.y) * 0.4;
          if (score > bestScore) {
            bestScore = score;
            bestMate = mate;
          }
        }
        if (bestMate) {
          kickBall(controlled, bestMate.x + bestMate.vx * 0.25, bestMate.y + bestMate.vy * 0.25, BALL.passPower, 0.04);
        }
        state.charge = 0;
        state.charging = false;
      }
      if (input.shootAt && nearBall) {
        kickBall(controlled, input.shootAt.x, input.shootAt.y, 720, 0.04);
        state.charge = 0;
        state.charging = false;
      }
    }

    // Everyone else plays themselves.
    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      if (player.controlled && !harmless) continue;
      if (harmless) {
        // Title backdrop: everyone ambles toward the ball side, nobody scores.
        const tx = player.home.x + (ball.x - FIELD.width / 2) * 0.2;
        const ty = player.home.y + (ball.y - GOAL_Y) * 0.2;
        movePlayer(player, tx, ty, dt, PLAYER.speed * 0.5);
      } else {
        stepAi(player, dt);
      }
    }

    // Ball physics.
    const damp = Math.exp(-BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    if (ballSpeed > BALL.maxSpeed) {
      ball.vx = (ball.vx / ballSpeed) * BALL.maxSpeed;
      ball.vy = (ball.vy / ballSpeed) * BALL.maxSpeed;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.trail.pop();
    ball.trail.unshift({ x: ball.x, y: ball.y });
    bounceWalls();

    // Contact: keepers save first, then the outfield kicks.
    if (!harmless) {
      for (const player of players) {
        if (player.role === 'GK' && keeperSave(player)) events |= EVENT_SAVE;
      }
      for (const player of players) {
        if (player.role !== 'GK') contactKick(player, dt);
      }
      if (checkGoal()) events |= EVENT_GOAL;
    }

    updateParticles(dt);
    return events;
  }

  function updateParticles(dt) {
    for (const particle of particles) {
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        continue;
      }
      particle.vy += 520 * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  reset();
  return { state, reset, step };
}
