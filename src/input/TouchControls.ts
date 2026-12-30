/**
 * Tablet / phone overlay: left virtual stick (steer + optional throttle Y)
 * and a right-side throttle slider. Keyboard and gamepad stay active.
 */

export interface TouchSample {
  steer: number;
  throttle: number;
  catchHeld: boolean;
  horn: boolean;
  cycleCam: boolean;
  pause: boolean;
  active: boolean;
}

export class TouchControls {
  readonly root: HTMLElement;
  private stickKnob: HTMLElement;
  private throttleFill: HTMLElement;
  private throttleKnob: HTMLElement;
  private sample: TouchSample = {
    steer: 0, throttle: 0, catchHeld: false, horn: false, cycleCam: false, pause: false, active: false,
  };
  private stickId: number | null = null;
  private throttleId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private hornEdge = false;
  private camEdge = false;
  private pauseEdge = false;
  visible = false;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.innerHTML = `
      <div class="touch-stick" id="touch-stick">
        <div class="touch-knob" id="touch-knob"></div>
      </div>
      <div class="touch-throttle" id="touch-throttle">
        <div class="touch-throttle-fill" id="touch-throttle-fill"></div>
        <div class="touch-throttle-knob" id="touch-throttle-knob"></div>
        <div class="touch-throttle-label">GAS</div>
      </div>
      <div class="touch-btns">
        <button type="button" class="touch-btn" id="touch-catch">CATCH</button>
        <button type="button" class="touch-btn" id="touch-horn">HORN</button>
        <button type="button" class="touch-btn" id="touch-cam">CAM</button>
        <button type="button" class="touch-btn" id="touch-pause">❚❚</button>
      </div>
    `;
    document.body.appendChild(this.root);
    this.stickKnob = this.root.querySelector('#touch-knob')!;
    this.throttleFill = this.root.querySelector('#touch-throttle-fill')!;
    this.throttleKnob = this.root.querySelector('#touch-throttle-knob')!;

    const stick = this.root.querySelector('#touch-stick') as HTMLElement;
    const throttle = this.root.querySelector('#touch-throttle') as HTMLElement;
    stick.addEventListener('pointerdown', (e) => this.onStickDown(e, stick));
    throttle.addEventListener('pointerdown', (e) => this.onThrottleDown(e, throttle));
    window.addEventListener('pointermove', (e) => this.onMove(e, stick, throttle));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e));

    this.bindHold('#touch-catch', (on) => { this.sample.catchHeld = on; });
    this.bindTap('#touch-horn', () => { this.hornEdge = true; });
    this.bindTap('#touch-cam', () => { this.camEdge = true; });
    this.bindTap('#touch-pause', () => { this.pauseEdge = true; });

    this.setVisible(this.shouldShow());
    window.addEventListener('touchstart', () => this.setVisible(true), { once: true, passive: true });
  }

  shouldShow() {
    return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  }

  setVisible(on: boolean) {
    this.visible = on;
    this.root.classList.toggle('visible', on);
    this.root.classList.toggle('hidden-touch', !on);
  }

  setLabels(catchLabel: string, hornLabel: string, camLabel: string) {
    const c = this.root.querySelector('#touch-catch');
    const h = this.root.querySelector('#touch-horn');
    const cam = this.root.querySelector('#touch-cam');
    if (c) c.textContent = catchLabel;
    if (h) h.textContent = hornLabel;
    if (cam) cam.textContent = camLabel;
  }

  setCatchVisible(on: boolean) {
    (this.root.querySelector('#touch-catch') as HTMLElement).style.display = on ? '' : 'none';
  }

  /** Playing HUD only — hide on menus. */
  setPlaying(playing: boolean) {
    this.root.classList.toggle('playing', playing && this.visible);
  }

  read(): TouchSample {
    const out = { ...this.sample, horn: this.hornEdge, cycleCam: this.camEdge, pause: this.pauseEdge };
    this.hornEdge = false;
    this.camEdge = false;
    this.pauseEdge = false;
    out.active = this.visible && (this.sample.steer !== 0 || this.sample.throttle !== 0 || this.sample.catchHeld || out.horn || out.cycleCam);
    return out;
  }

  private bindHold(sel: string, fn: (on: boolean) => void) {
    const el = this.root.querySelector(sel) as HTMLElement;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(true); });
    el.addEventListener('pointerup', () => fn(false));
    el.addEventListener('pointerleave', () => fn(false));
    el.addEventListener('pointercancel', () => fn(false));
  }

  private bindTap(sel: string, fn: () => void) {
    const el = this.root.querySelector(sel) as HTMLElement;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
  }

  private onStickDown(e: PointerEvent, stick: HTMLElement) {
    e.preventDefault();
    stick.setPointerCapture(e.pointerId);
    this.stickId = e.pointerId;
    const r = stick.getBoundingClientRect();
    this.stickOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    this.applyStick(e.clientX, e.clientY, r.width / 2);
  }

  private onThrottleDown(e: PointerEvent, throttle: HTMLElement) {
    e.preventDefault();
    throttle.setPointerCapture(e.pointerId);
    this.throttleId = e.pointerId;
    this.applyThrottle(e.clientY, throttle.getBoundingClientRect());
  }

  private onMove(e: PointerEvent, stick: HTMLElement, throttle: HTMLElement) {
    if (e.pointerId === this.stickId) {
      const r = stick.getBoundingClientRect();
      this.applyStick(e.clientX, e.clientY, r.width / 2);
    }
    if (e.pointerId === this.throttleId) {
      this.applyThrottle(e.clientY, throttle.getBoundingClientRect());
    }
  }

  private onUp(e: PointerEvent) {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.sample.steer = 0;
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    }
    if (e.pointerId === this.throttleId) {
      this.throttleId = null;
      this.sample.throttle = 0;
      this.throttleFill.style.height = '0%';
      this.throttleKnob.style.bottom = '0%';
    }
  }

  private applyStick(x: number, y: number, radius: number) {
    let dx = (x - this.stickOrigin.x) / radius;
    let dy = (y - this.stickOrigin.y) / radius;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) { dx /= mag; dy /= mag; }
    this.sample.steer = dx;
    this.stickKnob.style.transform = `translate(calc(-50% + ${dx * 36}px), calc(-50% + ${dy * 36}px))`;
  }

  private applyThrottle(clientY: number, r: DOMRect) {
    const t = 1 - Math.min(1, Math.max(0, (clientY - r.top) / r.height));
    // top = full ahead, bottom = reverse
    this.sample.throttle = t * 2 - 1;
    const pct = t * 100;
    this.throttleFill.style.height = `${pct}%`;
    this.throttleKnob.style.bottom = `${pct}%`;
  }
}
