# Neon Derby — Midnight Glow Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Five-a-side soccer under the lights on a neon night pitch. You drive the ringed
player — the game auto-switches control to whichever cyan player is nearest the
ball. Dribble upfield, and when the goal is in range hold **Space**: the ball
charges into a comet, and letting go fires a power shot with a light trail,
screen shake and a hit-stop thump. A goal lights a ten-second **Glow Rush** —
the next goal counts double.

## How to play

- **WASD / arrow keys** — move (you drive the ringed player, nearest the ball)
- **Space tap** — pass to a team-mate upfield
- **Space hold + release** — charge, then fire a comet power shot at the goal
- **Click** — shoot at the cursor
- **P** — pause

Two minutes on the clock. A tie at the whistle goes to golden goal — next goal
wins. Keepers dive and parry; a power shot can knock a keeper flying.

## Run it

```
node serve.ts        # game/ on http://localhost:8080
```

Screenshots are deterministic scenes (`?shot=start|play|end&seed=1`) played
forward by the game's own autopilot under the real rules.

## Layout

- `game/index.html` — the page
- `game/src/config.js` — tuning, palette, pitch and goal tables
- `game/src/random.js` — the seeded generator (mulberry32)
- `game/src/world.js` — teams, ball, shooting, keepers, clock, Glow Rush
- `game/src/input.js` — keyboard and mouse
- `game/src/render.js` — the neon pitch, the players, the HUD, the overlays
- `game/src/audio.js` — generated WebAudio blips (nothing loaded)
- `game/src/shots.js` — the deterministic screenshot scenes
- `game/src/main.js` — boot and the fixed-step loop
- `main.ts` — hands the game in (copies `game/` + `screenshots/`, writes `dossier.json`)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
