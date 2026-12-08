// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. A neon night pitch: deep teal stripes, glowing cyan lines, two glowing teams,
// and a comet ball with a light trail. Screen shake comes from the world's trauma and
// is a pure function of elapsed time, so a seeded replay renders the same frame twice.
import { FIELD, FONT, GOAL, GOAL_Y, PALETTE, PITCH, TEAM } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 110, line: 34, bottom: 76 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const bestLabel = cachedLabel('Best goals in a match: ');
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  /** A line that glows: a wide faint stroke under a thin bright one. */
  function glowLine(x1, y1, x2, y2, color, width) {
    context.strokeStyle = color;
    context.globalAlpha = 0.22;
    context.lineWidth = width * 3;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
    context.globalAlpha = 0.95;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
    context.globalAlpha = 1;
  }

  function glowCircle(x, y, radius, color) {
    context.globalAlpha = 0.18;
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius * 2.4, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  function drawPitch() {
    // Night gradient + mowing stripes.
    const grad = context.createLinearGradient(0, PITCH.y, 0, PITCH.y + PITCH.h);
    grad.addColorStop(0, PALETTE.pitchA);
    grad.addColorStop(1, PALETTE.pitchB);
    context.fillStyle = grad;
    context.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    context.fillStyle = 'rgba(255,255,255,0.025)';
    for (let index = 0; index < 12; index += 2) {
      context.fillRect(PITCH.x + (index * PITCH.w) / 12, PITCH.y, PITCH.w / 12, PITCH.h);
    }
    // Border, halfway line, centre circle and spot, penalty boxes.
    context.strokeStyle = PALETTE.lineSoft;
    context.lineWidth = 2;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    glowLine(FIELD.width / 2, PITCH.y, FIELD.width / 2, PITCH.y + PITCH.h, PALETTE.line, 2);
    context.strokeStyle = PALETTE.line;
    context.globalAlpha = 0.8;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(FIELD.width / 2, GOAL_Y, 92, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(FIELD.width / 2, GOAL_Y, 4, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    for (const side of [0, 1]) {
      const boxX = side === 0 ? PITCH.x : PITCH.x + PITCH.w - 150;
      context.strokeStyle = PALETTE.lineSoft;
      context.lineWidth = 2;
      context.strokeRect(boxX, GOAL_Y - 150, 150, 300);
      const sixX = side === 0 ? PITCH.x : PITCH.x + PITCH.w - 62;
      context.strokeRect(sixX, GOAL_Y - 88, 62, 176);
    }
    // Goals: posts and a net grid behind each line.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const nx = side === 0 ? gx - GOAL.depth : gx;
      context.fillStyle = 'rgba(226, 232, 240, 0.10)';
      context.fillRect(nx, GOAL_Y - GOAL.half, GOAL.depth, GOAL.half * 2);
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 1;
      context.globalAlpha = 0.5;
      for (let i = 0; i <= 4; i += 1) {
        const y = GOAL_Y - GOAL.half + (i * GOAL.half * 2) / 4;
        context.beginPath();
        context.moveTo(nx, y);
        context.lineTo(nx + GOAL.depth, y);
        context.stroke();
      }
      for (let i = 0; i <= 2; i += 1) {
        const x = nx + (i * GOAL.depth) / 2;
        context.beginPath();
        context.moveTo(x, GOAL_Y - GOAL.half);
        context.lineTo(x, GOAL_Y + GOAL.half);
        context.stroke();
      }
      context.globalAlpha = 1;
      context.fillStyle = '#f8fafc';
      context.fillRect(gx - 3, GOAL_Y - GOAL.half - 3, 6, 8);
      context.fillRect(gx - 3, GOAL_Y + GOAL.half - 5, 6, 8);
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // Comet trail: the stored positions fade out behind the ball.
    for (let index = ball.trail.length - 1; index >= 1; index -= 1) {
      const point = ball.trail[index];
      const alpha = (1 - index / ball.trail.length) * 0.35;
      context.globalAlpha = alpha;
      context.fillStyle = PALETTE.ball;
      context.beginPath();
      context.arc(point.x, point.y, 10 * (1 - index / ball.trail.length) + 2, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 500) glowCircle(ball.x, ball.y, 12, PALETTE.gold);
    const squash = ball.squash > 0 ? 1 + ball.squash * 1.4 : 1;
    context.save();
    context.translate(ball.x, ball.y);
    context.scale(squash, 2 - squash > 0.6 ? 2 - squash : 0.6);
    context.fillStyle = PALETTE.ballCore;
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#78350f';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#1e293b';
    context.beginPath();
    context.arc(-3, -3, 2.4, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(4, 3, 2.4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawPlayers(state) {
    for (const player of state.players) {
      const team = player.team === 0 ? TEAM.cyan : TEAM.magenta;
      const radius = player.role === 'GK' ? 17 : 15;
      if (player.controlled) {
        glowCircle(player.x, player.y, radius, team.color);
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(player.x, player.y, radius + 5, 0, Math.PI * 2);
        context.stroke();
        // Marker above the controlled player.
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.moveTo(player.x, player.y - radius - 16);
        context.lineTo(player.x - 6, player.y - radius - 26);
        context.lineTo(player.x + 6, player.y - radius - 26);
        context.closePath();
        context.fill();
      }
      context.fillStyle = team.color;
      context.beginPath();
      context.arc(player.x, player.y, radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.dark;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, radius, 0, Math.PI * 2);
      context.stroke();
      if (player.role === 'GK') {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(player.x, player.y, radius - 5, 0, Math.PI * 2);
        context.stroke();
      }
      text(String(player.num), player.x, player.y + 5, 13, '#0f172a', 'center', '700');
      if (player.stagger > 0) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 2;
        for (let i = 0; i < 4; i += 1) {
          const a = (i * Math.PI) / 2 + state.elapsed * 6;
          context.beginPath();
          context.moveTo(player.x + Math.cos(a) * (radius + 8), player.y + Math.sin(a) * (radius + 8));
          context.lineTo(player.x + Math.cos(a) * (radius + 14), player.y + Math.sin(a) * (radius + 14));
          context.stroke();
        }
      }
      // Charge bar above the controlled player while a power shot builds.
      if (player.controlled && state.charging) {
        const w = 44;
        const x = player.x - w / 2;
        const y = player.y - radius - 38;
        context.fillStyle = 'rgba(15, 23, 42, 0.8)';
        context.fillRect(x - 1, y - 1, w + 2, 9);
        context.fillStyle = state.charge > 0.65 ? PALETTE.gold : team.color;
        context.fillRect(x, y, w * state.charge, 7);
      }
    }
  }

  function drawParticles(state) {
    for (const particle of state.particles) {
      if (!particle.active) continue;
      context.save();
      context.globalAlpha = Math.max(0, particle.life / particle.max);
      context.translate(particle.x, particle.y);
      context.rotate(particle.life * 6);
      context.fillStyle = `hsl(${particle.hue}, 90%, 65%)`;
      context.fillRect(-4, -2, 8, 4);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function clockText(state) {
    if (state.goldenGoal) return 'GOLDEN GOAL';
    const total = Math.max(0, Math.ceil(state.timeLeft));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function drawScoreboard(state) {
    const cx = FIELD.width / 2;
    const top = 8;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(cx - 220, top, 440, 56, 10);
    context.fill();
    context.strokeStyle = 'rgba(34, 211, 238, 0.4)';
    context.lineWidth = 1.5;
    context.stroke();
    text(TEAM.cyan.name, cx - 204, top + 36, 22, TEAM.cyan.color, 'left', '800');
    text(String(state.score[0]), cx - 58, top + 38, 28, '#ffffff', 'center', '800');
    text('—', cx, top + 38, 24, PALETTE.muted, 'center', '800');
    text(String(state.score[1]), cx + 58, top + 38, 28, '#ffffff', 'center', '800');
    text(TEAM.magenta.name, cx + 204, top + 36, 22, TEAM.magenta.color, 'right', '800');
    text(clockText(state), cx, top + 84, 20, state.goldenGoal ? PALETTE.gold : PALETTE.text, 'center', '700');
    if (state.rush > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(state.elapsed * 8);
      context.globalAlpha = pulse;
      text(`GLOW RUSH ×2 — next goal counts double (${Math.ceil(state.rush)}s)`, cx, top + 112, 18, PALETTE.gold, 'center', '800');
      context.globalAlpha = 1;
    }
    if (state.celebrate > 0 && state.lastScorer >= 0) {
      const team = state.lastScorer === 0 ? TEAM.cyan : TEAM.magenta;
      const points = state.rush > 0 ? 2 : 1;
      text(`GOAL! ${team.name} +${points}`, cx, FIELD.height / 2 - 120, 54, team.color, 'center', '900');
    }
  }

  function drawPanel(lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, PANEL.top, PANEL.width, height, 14);
    context.fill();
    context.strokeStyle = 'rgba(34, 211, 238, 0.5)';
    context.lineWidth = 2;
    context.stroke();
    let y = PANEL.top + 62;
    for (const line of lines) {
      text(line.text, FIELD.width / 2, y, line.size, line.color, 'center', line.weight || '400');
      y += PANEL.line;
    }
    if (prompt) text(prompt, FIELD.width / 2, PANEL.top + height - 26, 20, PALETTE.gold, 'center', '700');
  }

  function draw(state, screen, best) {
    resize();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Trauma shake: a pure function of elapsed time, so replays match.
    const shake = state.trauma * state.trauma * 11;
    const sx = shake * Math.sin(state.elapsed * 47.3);
    const sy = shake * Math.cos(state.elapsed * 39.1);
    context.setTransform(view.scale, 0, 0, view.scale, view.x + sx * view.scale, view.y + sy * view.scale);
    drawPitch();
    drawBall(state);
    drawPlayers(state);
    drawParticles(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawScoreboard(state);
    }
    if (screen === SCREEN_TITLE) {
      drawPanel([
        { text: 'NEON DERBY', size: 64, color: TEAM.cyan.color, weight: '900' },
        { text: 'Midnight glow soccer — 5 v 5 under the lights', size: 22, color: PALETTE.text },
        { text: 'WASD / arrows — move (you drive the ringed player)', size: 18, color: PALETTE.muted },
        { text: 'SPACE tap — pass · SPACE hold — charge a comet shot', size: 18, color: PALETTE.muted },
        { text: 'Click — shoot at the cursor · P — pause', size: 18, color: PALETTE.muted },
        { text: '2:00 on the clock. A goal lights a 10s GLOW RUSH: the next goal counts double.', size: 18, color: PALETTE.gold },
        { text: bestLabel(best), size: 16, color: PALETTE.muted },
      ], 'Press SPACE or click to kick off');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel([
        { text: 'PAUSED', size: 44, color: PALETTE.text, weight: '800' },
        { text: 'Take a breath. The glow waits.', size: 20, color: PALETTE.muted },
      ], 'Press P or SPACE to play on');
    } else if (screen === SCREEN_OVER) {
      const winner = state.score[0] > state.score[1] ? 'CYAN WINS THE DERBY!'
        : state.score[1] > state.score[0] ? 'MAGENTA WINS THE DERBY'
        : 'A DERBY DRAW UNDER THE LIGHTS';
      const color = state.score[0] > state.score[1] ? TEAM.cyan.color
        : state.score[1] > state.score[0] ? TEAM.magenta.color : PALETTE.text;
      drawPanel([
        { text: 'FULL TIME', size: 48, color: PALETTE.text, weight: '900' },
        { text: `${TEAM.cyan.name} ${state.score[0]} — ${state.score[1]} ${TEAM.magenta.name}`, size: 34, color: '#ffffff', weight: '800' },
        { text: winner, size: 24, color },
        { text: bestLabel(best), size: 16, color: PALETTE.muted },
      ], 'Press SPACE to play again');
    }
  }

  return { draw };
}
