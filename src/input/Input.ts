/**
 * Unified input: Xbox-style gamepad (standard mapping) + keyboard fallback + touch.
 *
 * Gamepad: RT throttle, LT brake/reverse, left stick steer, right stick camera,
 *          A confirm/catch, B back, Y reset boat, Start pause, D-pad menus,
 *          right-stick click cycles camera.
 * Keyboard: W/↑ throttle, S/↓ reverse, A/D/←/→ steer, Enter confirm, Esc pause,
 *           R reset, Q/E camera, H horn, C cycle camera, Space catch (in play).
 *
 * For split-screen local multiplayer, an Input's `source` restricts it to a
 * single device — 'keyboard' for player 1, 'gamepad' for player 2 — so they
 * never fight over the same keys/buttons/stick. Default 'auto' merges both,
 * which is what single-player (and all menus) use.
 */

import { TouchControls, type TouchSample } from './TouchControls';

export interface InputState {
  throttle: number;
  steer: number;
  camX: number;
  camY: number;
  // edge-triggered (true for exactly one update)
  confirm: boolean;
  back: boolean;
  pause: boolean;
  navUp: boolean;
  navDown: boolean;
  navLeft: boolean;
  navRight: boolean;
  reset: boolean;
  horn: boolean;
  cycleCam: boolean;
  catchHeld: boolean;
  gamepadConnected: boolean;
}

export type InputSource = 'auto' | 'keyboard' | 'gamepad';

const DEADZONE = 0.16;

function dz(v: number) {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

/** Shared keyboard state — window only fires one set of key events regardless of how many Input instances read them. */
class KeyboardState {
  private static instance: KeyboardState | null = null;
  keys = new Set<string>();
  /** taps collected by the event handler so a quick press is never lost between frames */
  justPressed = new Set<string>();

  static get(): KeyboardState {
    if (!KeyboardState.instance) KeyboardState.instance = new KeyboardState();
    return KeyboardState.instance;
  }

  private constructor() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.justPressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
}

export class Input {
  state: InputState = {
    throttle: 0, steer: 0, camX: 0, camY: 0,
    confirm: false, back: false, pause: false,
    navUp: false, navDown: false, navLeft: false, navRight: false,
    reset: false, horn: false, cycleCam: false, catchHeld: false, gamepadConnected: false,
  };

  onConnectionChange: ((connected: boolean, name: string) => void) | null = null;

  private kb = KeyboardState.get();
  private prevButtons: boolean[] = [];
  private prevStickNav = { up: false, down: false, left: false, right: false };
  private touch: TouchControls | null = null;
  private lastTouch: TouchSample | null = null;

  constructor(private source: InputSource = 'auto') {
    window.addEventListener('gamepadconnected', (e) => {
      this.onConnectionChange?.(true, (e as GamepadEvent).gamepad.id);
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.onConnectionChange?.(false, '');
    });
  }

  attachTouch(touch: TouchControls) {
    this.touch = touch;
  }

  /** Reconfigure which device(s) this instance reads — used to move an existing instance between roles (e.g. player 1 toggling between solo 'auto' and split-screen 'keyboard') without leaking a fresh set of window listeners. */
  setSource(source: InputSource) {
    this.source = source;
    this.prevButtons = [];
    this.prevStickNav = { up: false, down: false, left: false, right: false };
  }

  private useKeyboard() {
    return this.source === 'auto' || this.source === 'keyboard';
  }

  private getPad(): Gamepad | null {
    if (this.source === 'keyboard') return null;
    for (const p of navigator.getGamepads()) {
      if (p && p.connected) return p;
    }
    return null;
  }

  update(dt: number) {
    void dt;
    const s = this.state;
    const pad = this.getPad();
    s.gamepadConnected = !!pad;
    const keys = this.useKeyboard() ? this.kb.keys : null;
    const touch = this.source !== 'gamepad' ? this.touch?.read() ?? null : null;
    this.lastTouch = touch;

    // ---------- analog ----------
    let throttle = 0, steer = 0, camX = 0, camY = 0;
    if (pad) {
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      throttle = rt - lt;
      steer = dz(pad.axes[0] ?? 0);
      camX = dz(pad.axes[2] ?? 0);
      camY = dz(pad.axes[3] ?? 0);
    }
    // keyboard overrides/adds
    if (keys) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) throttle = 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) throttle = -1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) steer = -1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) steer = 1;
      if (keys.has('KeyQ')) camX = -1;
      if (keys.has('KeyE')) camX = 1;
    }
    if (touch && (touch.steer !== 0 || touch.throttle !== 0)) {
      if (touch.throttle !== 0) throttle = touch.throttle;
      if (touch.steer !== 0) steer = touch.steer;
    }
    s.throttle = throttle;
    s.steer = steer;
    s.camX = camX;
    s.camY = camY;

    // ---------- edges ----------
    const btn = (i: number) => !!pad?.buttons[i]?.pressed;
    const btnEdge = (i: number) => {
      const now = btn(i);
      const was = this.prevButtons[i] ?? false;
      this.prevButtons[i] = now;
      return now && !was;
    };
    const keyEdge = (code: string) => (keys ? this.kb.justPressed.has(code) : false);

    // stick-as-dpad for menus (with hysteresis)
    const sy = pad ? (pad.axes[1] ?? 0) : 0;
    const sx = pad ? (pad.axes[0] ?? 0) : 0;
    const stick = { up: sy < -0.6, down: sy > 0.6, left: sx < -0.6, right: sx > 0.6 };
    const stickEdge = {
      up: stick.up && !this.prevStickNav.up,
      down: stick.down && !this.prevStickNav.down,
      left: stick.left && !this.prevStickNav.left,
      right: stick.right && !this.prevStickNav.right,
    };
    this.prevStickNav = stick;

    s.confirm = btnEdge(0) || keyEdge('Enter') || keyEdge('Space');
    s.back = btnEdge(1) || keyEdge('Backspace');
    s.pause = btnEdge(9) || keyEdge('Escape') || !!touch?.pause;
    s.reset = btnEdge(3) || keyEdge('KeyR');
    s.horn = btnEdge(2) || keyEdge('KeyH') || !!touch?.horn;
    s.cycleCam = btnEdge(11) || keyEdge('KeyC') || !!touch?.cycleCam;
    s.catchHeld = !!(keys?.has('Space') || btn(0) || touch?.catchHeld);
    s.navUp = btnEdge(12) || keyEdge('ArrowUp') || keyEdge('KeyW') || stickEdge.up;
    s.navDown = btnEdge(13) || keyEdge('ArrowDown') || keyEdge('KeyS') || stickEdge.down;
    s.navLeft = btnEdge(14) || keyEdge('ArrowLeft') || keyEdge('KeyA') || stickEdge.left;
    s.navRight = btnEdge(15) || keyEdge('ArrowRight') || keyEdge('KeyD') || stickEdge.right;
  }

  /** Call once per real frame (not per Input instance) to clear the shared keyboard tap buffer. */
  static endFrame() {
    KeyboardState.get().justPressed.clear();
  }
}
