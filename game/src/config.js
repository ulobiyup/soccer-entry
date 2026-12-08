// Neon Derby — tuning numbers and colours in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. Top-down 5v5 arcade soccer on a neon night pitch.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The pitch rectangle and the goal mouths on its left and right ends. */
export const PITCH = { x: 70, y: 96, w: 1140, h: 528 };
export const GOAL = { half: 95, depth: 26 };
export const GOAL_Y = PITCH.y + PITCH.h / 2;

/** A match lasts two minutes; a tie at the whistle goes to golden goal. */
export const MATCH_SECONDS = 120;
/** After any goal, the next goal inside this window counts double. */
export const RUSH_SECONDS = 10;
/** Celebration freeze after a goal before the conceding team kicks off. */
export const CELEBRATE_SECONDS = 1.4;

export const PLAYER = {
  radius: 15,
  keeperRadius: 17,
  speed: 268,
  keeperSpeed: 325,
  /** Seconds between two kicks by the same player. */
  kickCooldown: 0.22,
  /** Seconds a keeper is staggered after a power-shot save. */
  stagger: 0.45,
};

export const BALL = {
  radius: 10,
  /** Exponential damping per second. */
  friction: 0.55,
  maxSpeed: 1020,
  /** A gentle nudge dribbles the ball along with the player. */
  dribblePush: 1.35,
  passPower: 560,
  aiShotPower: 940,
};

export const CHARGE = {
  /** Seconds of holding to reach full power. */
  maxTime: 0.7,
  minPower: 330,
  maxPower: 920,
};

/** Team 0 (cyan) defends the left goal and attacks right; team 1 (magenta) the reverse. */
export const TEAM = {
  cyan: { name: 'CYAN', color: '#22d3ee', dark: '#0e7490', glow: '#67e8f9' },
  magenta: { name: 'MAGENTA', color: '#f472b6', dark: '#be185d', glow: '#f9a8d4' },
};

export const PALETTE = {
  backdrop: '#070a16',
  pitchA: '#0d1f2d',
  pitchB: '#0c1a26',
  line: '#22d3ee',
  lineSoft: 'rgba(34, 211, 238, 0.55)',
  net: 'rgba(226, 232, 240, 0.8)',
  ball: '#fef9c3',
  ballCore: '#ffffff',
  text: '#eef1f5',
  muted: '#8b93a3',
  panel: 'rgba(10, 14, 26, 0.88)',
  gold: '#facc15',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the most goals scored in one match is kept between visits (this browser only). */
export const BEST_KEY = 'neon-derby.best-goals';
