import { getQualityLevel, isQualityLocked } from './quality';

/**
 * F-key overlay: fps, quality level, drawing-buffer resolution.
 */
export class PerfOverlay {
  readonly el: HTMLDivElement;
  visible = false;
  private frames = 0;
  private accum = 0;
  private fps = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'perf-overlay';
    this.el.style.cssText = [
      'position:fixed',
      'left:12px',
      'top:12px',
      'z-index:40',
      'pointer-events:none',
      'font:12px/1.45 ui-monospace,Consolas,monospace',
      'color:#e8f4ff',
      'background:rgba(2,18,32,.72)',
      'border:1px solid rgba(120,180,220,.45)',
      'border-radius:8px',
      'padding:8px 10px',
      'white-space:pre',
      'display:none',
    ].join(';');
    document.body.appendChild(this.el);

    this.onKey = (e: KeyboardEvent) => {
      if (e.key !== 'f' && e.key !== 'F') return;
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      this.toggle();
    };
    window.addEventListener('keydown', this.onKey);
  }

  toggle(force?: boolean): void {
    this.visible = force ?? !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
  }

  update(dt: number, renderer: { domElement: HTMLCanvasElement; getPixelRatio(): number }): void {
    this.frames++;
    this.accum += dt;
    if (this.accum >= 0.25) {
      this.fps = this.frames / this.accum;
      this.frames = 0;
      this.accum = 0;
    }
    if (!this.visible) return;
    const canvas = renderer.domElement;
    const pr = renderer.getPixelRatio();
    const lock = isQualityLocked() ? '  locked' : '';
    this.el.textContent =
      `${this.fps.toFixed(0)} fps\n` +
      `quality ${getQualityLevel()}${lock}\n` +
      `${canvas.width}×${canvas.height}  pr ${pr.toFixed(2)}`;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
