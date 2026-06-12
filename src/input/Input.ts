/**
 * Unified input: Xbox-style gamepad (standard mapping) + keyboard fallback.
 *
 * Gamepad: RT throttle, LT brake/reverse, left stick steer, right stick camera,
 *          A confirm/horn, B back, Y reset boat, Start pause, D-pad menus.
 * Keyboard: W/↑ throttle, S/↓ reverse, A/D/←/→ steer, Enter confirm, Esc pause,
 *           R reset, Q/E camera, H horn.
 */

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
  gamepadConnected: boolean;
}

const DEADZONE = 0.16;

function dz(v: number) {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

export class Input {
  state: InputState = {
    throttle: 0, steer: 0, camX: 0, camY: 0,
    confirm: false, back: false, pause: false,
    navUp: false, navDown: false, navLeft: false, navRight: false,
    reset: false, horn: false, gamepadConnected: false,
  };

  private keys = new Set<string>();
  private prevButtons: boolean[] = [];
  /** taps collected by the event handler so a quick press is never lost between frames */
  private justPressed = new Set<string>();
  private prevStickNav = { up: false, down: false, left: false, right: false };
  onConnectionChange: ((connected: boolean, name: string) => void) | null = null;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.justPressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', (e) => {
      this.onConnectionChange?.(true, (e as GamepadEvent).gamepad.id);
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.onConnectionChange?.(false, '');
    });
  }

  private getPad(): Gamepad | null {
    for (const p of navigator.getGamepads()) {
      if (p && p.connected) return p;
    }
    return null;
  }

  update(dt: number) {
    const s = this.state;
    const pad = this.getPad();
    s.gamepadConnected = !!pad;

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
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle = -1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer = -1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer = 1;
    if (this.keys.has('KeyQ')) camX = -1;
    if (this.keys.has('KeyE')) camX = 1;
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
    const keyEdge = (code: string) => this.justPressed.has(code);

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
    s.pause = btnEdge(9) || keyEdge('Escape');
    s.reset = btnEdge(3) || keyEdge('KeyR');
    s.horn = btnEdge(2) || keyEdge('KeyH');
    s.navUp = btnEdge(12) || keyEdge('ArrowUp') || keyEdge('KeyW') || stickEdge.up;
    s.navDown = btnEdge(13) || keyEdge('ArrowDown') || keyEdge('KeyS') || stickEdge.down;
    s.navLeft = btnEdge(14) || keyEdge('ArrowLeft') || keyEdge('KeyA') || stickEdge.left;
    s.navRight = btnEdge(15) || keyEdge('ArrowRight') || keyEdge('KeyD') || stickEdge.right;

    this.justPressed.clear();
  }
}
