# ⚓ Bootspel — Boat Adventure

A browser-based 3D boat game with realistic water physics. Drive a speedboat,
jetski or catamaran across an open sea and up a winding river — with an
Xbox-style controller or the keyboard.

## Play

```bash
npm install
npm run dev      # → http://localhost:5173
```

Production build: `npm run build`, output in `dist/` (static files — host anywhere).

## Controls

| Action | Gamepad (Xbox) | Keyboard |
|---|---|---|
| Throttle | RT | W / ↑ |
| Brake / reverse | LT | S / ↓ |
| Steer | Left stick | A / D or ← / → |
| Camera | Right stick | Q / E |
| Flip boat upright | Y | R |
| Horn | X | H |
| Pause | Start | Esc |
| Menus | D-pad + A/B | Arrows + Enter/Backspace |

Plug in a USB (or Bluetooth) Xbox-style controller and press any button —
the game detects it automatically.

## Game

- **Boats:** Speedboat (fast, planes at speed), Jetski (agile, only steers
  under throttle — like the real thing), Catamaran (slow, unsinkable cruiser).
- **Modes:** Free Roam, Ring Run (for the youngest players), Buoy Slalom,
  Checkpoint Race across the sea and up the river.
- **Difficulties:** Easy (calm water, can't capsize, guide arrow — great for
  5-year-olds), Normal, Realistic (rough seas, raw physics, capsizing).
- **Scores:** top-10 leaderboard per mode + difficulty, stored in the browser.

## Tech

- **Three.js** rendering, custom Gerstner-wave ocean shader
- **Rapier** (WASM) rigid-body physics; boats float on 8–12 buoyancy probes
  sampling the *same* wave function the shader renders — what you see is
  what the hull feels
- **Web Gamepad API** for controller input, Web Audio API for synthesized
  sound (no audio assets)
- TypeScript + Vite

Press **F2** in-game for the live physics tuning panel.

### Dev verification

With the dev server running:

```bash
npm i --no-save playwright
node verify-game.mjs        # menus → drive → pause → quit, screenshots in verify-out/
node verify-objectives.mjs  # ring pass detection + scoring
```

## Roadmap (milestone 2)

- Online multiplayer (Node.js + WebSocket server, open world with other players)
- Shared server-side leaderboard
- Internet deployment
