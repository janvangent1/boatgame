# ⚓ Bootspel — Boat Adventure

A browser-based 3D boat game with realistic water physics. Pick from eight boats,
eight game modes, three difficulties, and four weather states. Drive with an
Xbox-style controller, the keyboard, or tablet touch controls.

## Play

```bash
npm install
npm run dev      # → http://localhost:5173
```

Production build: `npm run build`, output in `dist/` (static files — host anywhere).

A loading screen covers Rapier physics startup and optional boat-model preload.

## Controls

| Action | Gamepad (Xbox) | Keyboard | Tablet |
|---|---|---|---|
| Throttle | RT | W / ↑ | Right slider |
| Brake / reverse | LT | S / ↓ | Slider down |
| Steer | Left stick | A / D or ← / → | Left virtual stick |
| Camera look | Right stick | Q / E | — |
| Cycle camera (chase / far / look-back) | Right stick click | C | CAM |
| Catch fish (Normal / Realistic) | Hold A | Hold Space | CATCH |
| Flip boat upright | Y | R | — |
| Horn | X | H | HORN |
| Pause | Start | Esc | ❚❚ |
| Menus | D-pad + A/B | Arrows + Enter/Backspace | Tap |

Plug in a USB (or Bluetooth) Xbox-style controller and press any button —
the game detects it automatically. Touch controls appear on coarse-pointer
devices and never disable keyboard or gamepad.

Split-screen Buoy Race: player 1 keyboard, player 2 gamepad.

## Game

- **Boats (8):** Speedboat, Jetski, Catamaran, Cruise Ship, Container Ship,
  Fishing Trawler, Canoe, Duck Boat.
- **Modes (8):** Free Roam, Ring Run, Buoy Slalom, Checkpoint Race, Power Race,
  Treasure Hunt, Fishing Derby, Buoy Race.
- **Buoy Race:** a fleet of 6 AI boats. They take different racing lines, try to
  overtake, and recover if they run onto a beach. Optional 2-player split screen.
- **Fishing Derby:** Fishing Trawler only, 3-minute clock, 2 AI boats. Easy still
  catches by driving over fish. Normal and Realistic: slow down over a fish and
  hold catch.
- **Treasure Hunt:** collect 12 chests. A compass and heat bar point at the
  nearest chest; the closest chest pulses.
- **Difficulties:** Easy (calm water, can't capsize, guide arrow, Learn to Play
  tips), Normal, Realistic (rough seas, raw physics, capsizing).
- **Weather:** Calm, Breeze, Rain, Dusk. Changes wave scale, light, and fog.
  Rain draws simple streaks. Easy stays calmer even in rain or dusk.
- **Cameras:** chase, far, look-back. Cycle in play; last choice is saved.
- **Finish replay:** a short replay of the last seconds, skippable.
- **Languages:** English, Nederlands, Français (switch on the title screen or in Settings).
- **Settings** (difficulty, language, weather, camera) persist in the browser.
- **Scores:** top-10 leaderboard per mode + difficulty, stored in the browser.

## Tech

- **Three.js** rendering, custom Gerstner-wave ocean shader
- **Rapier** (WASM) rigid-body physics; boats float on buoyancy probes
  sampling the *same* wave function the shader renders
- **Web Gamepad API**, keyboard, and pointer/touch overlay
- TypeScript + Vite

Press **F2** in-game for the live physics tuning panel.

### Dev verification

With the dev server running:

```bash
npm i --no-save playwright
node verify-game.mjs        # menus → drive → pause → quit, screenshots in verify-out/
node verify-objectives.mjs  # ring pass detection + scoring
```

Debug hooks stay on `window.__bootspel` (`teleport`, `teleportAI`, `state`).

## Roadmap (milestone 2)

- Online multiplayer (Node.js + WebSocket server, open world with other players)
- Shared server-side leaderboard
- Internet deployment
