import { MODES, GameMode } from '../game/modes';
import { DIFFICULTIES, Difficulty } from '../game/Difficulty';
import { ALL_BOATS, BoatSpec } from '../boats/BoatSpec';
import { LocalLeaderboard, ScoreEntry } from '../game/Leaderboard';
import { InputState } from '../input/Input';
import { terrainHeight, WORLD_HALF } from '../world/Terrain';

export type ScreenName =
  | 'title' | 'mode' | 'difficulty' | 'boat' | 'howto'
  | 'leaderboard' | 'hud' | 'pause' | 'results' | 'none';

interface MenuItem {
  el: HTMLElement;
  action: string;
}

class Menu {
  items: MenuItem[] = [];
  index = 0;
  horizontal = false;

  add(el: HTMLElement, action: string, onHover?: () => void) {
    el.addEventListener('mouseenter', () => { this.select(this.items.findIndex((i) => i.el === el)); onHover?.(); });
    this.items.push({ el, action });
  }

  select(i: number) {
    if (i < 0 || i >= this.items.length) return;
    this.index = i;
    this.items.forEach((it, j) => it.el.classList.toggle('selected', j === i));
  }

  move(delta: number) {
    this.select((this.index + delta + this.items.length) % this.items.length);
  }

  get current() {
    return this.items[this.index]?.action ?? '';
  }
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ';

export class UI {
  leaderboard = new LocalLeaderboard();
  onAction: ((screen: ScreenName, action: string, data?: unknown) => void) | null = null;
  onSound: ((s: 'click' | 'select' | 'back') => void) | null = null;

  private screens = new Map<ScreenName, HTMLElement>();
  private menus = new Map<ScreenName, Menu>();
  current: ScreenName = 'none';

  // HUD elements
  private hudSpeed!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudScore!: HTMLElement;
  private hudObjective!: HTMLElement;
  private hudMessage!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapBg: HTMLCanvasElement | null = null;
  private messageTimer = 0;

  // results / name entry
  private nameLetters = [0, 0, 0];
  private nameSlot = 0;
  private enteringName = false;
  private resultsData: { mode: GameMode; diff: Difficulty; boat: BoatSpec; score: number; timeMs: number } | null = null;
  private lbModeIdx = 1;
  private lbDiffIdx = 0;

  constructor() {
    this.buildTitle();
    this.buildListScreen('mode', 'Choose a Game', MODES.map((m) => ({
      action: m.id, label: `${m.emoji} ${m.name}`, desc: m.description,
    })), true);
    this.buildListScreen('difficulty', 'Choose Difficulty', DIFFICULTIES.map((d) => ({
      action: d.id, label: `${d.emoji} ${d.name}`, desc: d.description,
    })), true);
    this.buildBoatSelect();
    this.buildHowTo();
    this.buildLeaderboard();
    this.buildHud();
    this.buildPause();
    this.buildResults();

    const saved = localStorage.getItem('bootspel/name') ?? 'AAA';
    this.nameLetters = [...saved.padEnd(3)].slice(0, 3).map((c) => Math.max(0, LETTERS.indexOf(c)));
  }

  // ---------------------------------------------------------------- builders

  private makeScreen(name: ScreenName): HTMLElement {
    const el = document.createElement('div');
    el.className = 'screen hidden';
    el.id = `screen-${name}`;
    document.body.appendChild(el);
    this.screens.set(name, el);
    return el;
  }

  private buildTitle() {
    const el = this.makeScreen('title');
    el.innerHTML = `
      <h1 class="title">⚓ BOOTSPEL</h1>
      <div class="subtitle">Boat Adventure on the Open Sea</div>
    `;
    const menu = new Menu();
    const panel = document.createElement('div');
    panel.className = 'panel';
    for (const [action, label] of [['play', '▶ Play'], ['leaderboard', '🏆 Top Scores'], ['howto', '❓ How to Play']]) {
      const item = document.createElement('div');
      item.className = 'menu-item';
      item.textContent = label;
      item.addEventListener('click', () => this.onAction?.('title', action));
      menu.add(item, action, () => this.onSound?.('click'));
      panel.appendChild(item);
    }
    el.appendChild(panel);
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = '🎮 D-pad / sticks to navigate · A to select · B to go back';
    el.appendChild(hint);
    menu.select(0);
    this.menus.set('title', menu);
  }

  private buildListScreen(
    name: ScreenName, titleText: string,
    items: { action: string; label: string; desc: string }[],
    withDesc: boolean
  ) {
    const el = this.makeScreen(name);
    const h = document.createElement('h2');
    h.textContent = titleText;
    el.appendChild(h);
    const panel = document.createElement('div');
    panel.className = 'panel';
    const menu = new Menu();
    for (const it of items) {
      const item = document.createElement('div');
      item.className = 'menu-item';
      item.innerHTML = withDesc ? `${it.label}<span class="desc">${it.desc}</span>` : it.label;
      item.addEventListener('click', () => this.onAction?.(name, it.action));
      menu.add(item, it.action, () => this.onSound?.('click'));
      panel.appendChild(item);
    }
    el.appendChild(panel);
    menu.select(0);
    this.menus.set(name, menu);
  }

  private buildBoatSelect() {
    const el = this.makeScreen('boat');
    const h = document.createElement('h2');
    h.textContent = 'Choose Your Boat';
    el.appendChild(h);
    const cards = document.createElement('div');
    cards.className = 'cards';
    const menu = new Menu();
    menu.horizontal = true;
    for (const b of ALL_BOATS) {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="emoji">${b.emoji}</div>
        <h3>${b.name}</h3>
        <div class="stats">
          Speed<div class="bar"><div style="width:${b.stats.speed * 100}%"></div></div>
          Handling<div class="bar"><div style="width:${b.stats.handling * 100}%"></div></div>
          Stability<div class="bar"><div style="width:${b.stats.stability * 100}%"></div></div>
        </div>
        <div class="hint">${b.description}</div>
      `;
      card.addEventListener('click', () => this.onAction?.('boat', b.id));
      menu.add(card, b.id, () => this.onSound?.('click'));
      cards.appendChild(card);
    }
    el.appendChild(cards);
    menu.select(0);
    this.menus.set('boat', menu);
  }

  private buildHowTo() {
    const el = this.makeScreen('howto');
    el.innerHTML = `
      <div class="panel" style="max-width:640px">
        <h2>How to Play</h2>
        <div style="font-size:18px; line-height:2; text-align:left">
          🎮 <b>Gamepad:</b> RT = gas · LT = brake/reverse · Left stick = steer<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Right stick = camera · Y = flip boat upright · X = horn · Start = pause<br>
          ⌨️ <b>Keyboard:</b> W/S = gas & reverse · A/D = steer · Q/E = camera<br>
          &nbsp;&nbsp;&nbsp;&nbsp;R = flip upright · H = horn · Esc = pause<br><br>
          🎯 Follow the golden light beam to the next goal.<br>
          🚤 The jetski only steers while you give it gas!<br>
          🌊 On Realistic, big waves can flip you over — careful in the turns.
        </div>
        <div class="menu-item selected" id="howto-back">Back</div>
      </div>
    `;
    const menu = new Menu();
    const back = el.querySelector('#howto-back') as HTMLElement;
    back.addEventListener('click', () => this.onAction?.('howto', 'back'));
    menu.add(back, 'back');
    menu.select(0);
    this.menus.set('howto', menu);
  }

  private buildLeaderboard() {
    const el = this.makeScreen('leaderboard');
    el.innerHTML = `
      <div class="panel" style="min-width:560px">
        <h2>🏆 Top Scores</h2>
        <div style="font-size:22px" id="lb-mode">mode</div>
        <div style="font-size:17px; opacity:.8" id="lb-diff">difficulty</div>
        <div id="lb-table"></div>
        <div class="hint">◀ ▶ change game · ▲ ▼ change difficulty · B back</div>
      </div>
    `;
    this.menus.set('leaderboard', new Menu());
  }

  private buildHud() {
    const el = this.makeScreen('hud');
    el.id = 'hud';
    el.innerHTML = `
      <div class="hud-box" id="hud-speed">0<small> km/h</small></div>
      <div class="hud-box" id="hud-timer">0:00</div>
      <div class="hud-box" id="hud-score">0</div>
      <div class="hud-box" id="hud-objective"></div>
      <div id="hud-message"></div>
      <canvas id="minimap" width="170" height="170"></canvas>
    `;
    this.hudSpeed = el.querySelector('#hud-speed')!;
    this.hudTimer = el.querySelector('#hud-timer')!;
    this.hudScore = el.querySelector('#hud-score')!;
    this.hudObjective = el.querySelector('#hud-objective')!;
    this.hudMessage = el.querySelector('#hud-message')!;
    this.minimapCanvas = el.querySelector('#minimap')!;
  }

  private buildPause() {
    const el = this.makeScreen('pause');
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.innerHTML = '<h2>⏸ Paused</h2>';
    const menu = new Menu();
    for (const [action, label] of [['resume', '▶ Continue'], ['restart', '🔄 Restart'], ['quit', '🏠 Main Menu']]) {
      const item = document.createElement('div');
      item.className = 'menu-item';
      item.textContent = label;
      item.addEventListener('click', () => this.onAction?.('pause', action));
      menu.add(item, action, () => this.onSound?.('click'));
      panel.appendChild(item);
    }
    el.appendChild(panel);
    menu.select(0);
    this.menus.set('pause', menu);
  }

  private buildResults() {
    const el = this.makeScreen('results');
    el.innerHTML = `
      <div class="panel" style="min-width:560px">
        <h2 id="res-title">🏁 Finished!</h2>
        <div style="font-size:26px" id="res-score"></div>
        <div style="font-size:17px; opacity:.85" id="res-detail"></div>
        <div id="res-name-section" class="hidden" style="display:flex;flex-direction:column;align-items:center;gap:10px">
          <div style="font-size:19px">New top score! Enter your name:</div>
          <div class="name-entry" id="res-name"></div>
          <div class="hint">▲ ▼ change letter · ◀ ▶ move · A confirm</div>
        </div>
        <div id="res-table"></div>
        <div id="res-buttons" style="display:flex;gap:16px"></div>
      </div>
    `;
    const menu = new Menu();
    menu.horizontal = true;
    const buttons = el.querySelector('#res-buttons')!;
    for (const [action, label] of [['again', '🔄 Play Again'], ['quit', '🏠 Main Menu']]) {
      const item = document.createElement('div');
      item.className = 'menu-item';
      item.style.minWidth = '200px';
      item.textContent = label;
      item.addEventListener('click', () => this.onAction?.('results', action));
      menu.add(item, action, () => this.onSound?.('click'));
      buttons.appendChild(item);
    }
    menu.select(0);
    this.menus.set('results', menu);
  }

  // ---------------------------------------------------------------- behavior

  show(name: ScreenName) {
    for (const [n, el] of this.screens) el.classList.toggle('hidden', n !== name);
    this.current = name;
    this.menus.get(name)?.select(0);
    if (name === 'leaderboard') this.renderLeaderboard();
  }

  /** route nav/confirm input to the active screen; call once per frame */
  handleInput(s: InputState) {
    const name = this.current;
    if (name === 'none' || name === 'hud') return;

    if (name === 'leaderboard') {
      if (s.navLeft) { this.lbModeIdx = (this.lbModeIdx + MODES.length - 1) % MODES.length; this.renderLeaderboard(); this.onSound?.('click'); }
      if (s.navRight) { this.lbModeIdx = (this.lbModeIdx + 1) % MODES.length; this.renderLeaderboard(); this.onSound?.('click'); }
      if (s.navUp) { this.lbDiffIdx = (this.lbDiffIdx + DIFFICULTIES.length - 1) % DIFFICULTIES.length; this.renderLeaderboard(); this.onSound?.('click'); }
      if (s.navDown) { this.lbDiffIdx = (this.lbDiffIdx + 1) % DIFFICULTIES.length; this.renderLeaderboard(); this.onSound?.('click'); }
      if (s.back || s.confirm) { this.onAction?.('leaderboard', 'back'); }
      return;
    }

    if (name === 'results' && this.enteringName) {
      if (s.navUp) { this.cycleLetter(1); this.onSound?.('click'); }
      if (s.navDown) { this.cycleLetter(-1); this.onSound?.('click'); }
      if (s.navLeft) { this.nameSlot = Math.max(0, this.nameSlot - 1); this.renderNameEntry(); }
      if (s.navRight) { this.nameSlot = Math.min(2, this.nameSlot + 1); this.renderNameEntry(); }
      if (s.confirm) {
        if (this.nameSlot < 2) { this.nameSlot++; this.renderNameEntry(); this.onSound?.('click'); }
        else this.submitName();
      }
      return;
    }

    const menu = this.menus.get(name);
    if (!menu) return;
    const prev = menu.horizontal ? s.navLeft : s.navUp;
    const next = menu.horizontal ? s.navRight : s.navDown;
    if (prev) { menu.move(-1); this.onSound?.('click'); }
    if (next) { menu.move(1); this.onSound?.('click'); }
    if (s.confirm && menu.current) {
      this.onSound?.('select');
      this.onAction?.(name, menu.current);
    }
    if (s.back) {
      this.onSound?.('back');
      this.onAction?.(name, 'back');
    }
  }

  // ---------------------------------------------------------------- HUD

  updateHud(speedKmh: number, elapsedMs: number, score: number, objectiveText: string) {
    this.hudSpeed.innerHTML = `${Math.round(speedKmh)}<small> km/h</small>`;
    this.hudTimer.textContent = formatTime(elapsedMs);
    this.hudScore.textContent = `${score}`;
    this.hudObjective.textContent = objectiveText;
    if (this.messageTimer > 0) {
      this.messageTimer -= 1 / 60;
      if (this.messageTimer <= 0) this.hudMessage.style.opacity = '0';
    }
  }

  flashMessage(text: string, seconds = 1.6) {
    this.hudMessage.textContent = text;
    this.hudMessage.style.opacity = '1';
    this.messageTimer = seconds;
  }

  drawMinimap(
    boatX: number, boatZ: number, boatHeading: number,
    objectives: { x: number; z: number; done: boolean; current: boolean }[]
  ) {
    const c = this.minimapCanvas;
    const ctx = c.getContext('2d')!;
    if (!this.minimapBg) this.minimapBg = renderMinimapBg();

    const scale = c.width / 2400; // map window = 2.4 km
    ctx.clearRect(0, 0, c.width, c.height);

    // terrain backdrop around the boat
    const bgScale = this.minimapBg.width / (WORLD_HALF * 2);
    const wx = (boatX + WORLD_HALF) * bgScale;
    const wz = (boatZ + WORLD_HALF) * bgScale;
    const win = 2400 * bgScale;
    ctx.drawImage(this.minimapBg, wx - win / 2, wz - win / 2, win, win, 0, 0, c.width, c.height);

    const toMap = (x: number, z: number): [number, number] => [
      c.width / 2 + (x - boatX) * scale,
      c.height / 2 + (z - boatZ) * scale,
    ];

    for (const o of objectives) {
      let [mx, my] = toMap(o.x, o.z);
      // clamp to edge so far targets stay visible
      mx = Math.max(6, Math.min(c.width - 6, mx));
      my = Math.max(6, Math.min(c.height - 6, my));
      ctx.beginPath();
      ctx.arc(mx, my, o.current ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = o.done ? 'rgba(255,255,255,.25)' : o.current ? '#ffb703' : '#fff';
      ctx.fill();
    }

    // boat triangle
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(-boatHeading);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fillStyle = '#ff5252';
    ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- results

  showResults(mode: GameMode, diff: Difficulty, boat: BoatSpec, score: number, timeMs: number, finished: boolean) {
    this.resultsData = { mode, diff, boat, score, timeMs };
    const el = this.screens.get('results')!;
    (el.querySelector('#res-title') as HTMLElement).textContent = finished ? '🏁 Finished!' : '🚪 Run Ended';
    (el.querySelector('#res-score') as HTMLElement).innerHTML = `Score: <b style="color:var(--accent)">${score}</b>`;
    (el.querySelector('#res-detail') as HTMLElement).textContent =
      `${mode.emoji} ${mode.name} · ${diff.name} · ${boat.name} · time ${formatTime(timeMs)}`;

    const qualifies = finished && score > 0 && this.leaderboard.qualifies(mode.id, diff.id, score);
    this.enteringName = qualifies;
    el.querySelector('#res-name-section')!.classList.toggle('hidden', !qualifies);
    if (qualifies) {
      this.nameSlot = 0;
      this.renderNameEntry();
      (el.querySelector('#res-table') as HTMLElement).innerHTML = '';
    } else {
      this.renderScoreTable(el.querySelector('#res-table') as HTMLElement, mode.id, diff.id, -1);
    }
    this.show('results');
  }

  private cycleLetter(d: number) {
    this.nameLetters[this.nameSlot] =
      (this.nameLetters[this.nameSlot] + d + LETTERS.length) % LETTERS.length;
    this.renderNameEntry();
  }

  private renderNameEntry() {
    const el = this.screens.get('results')!.querySelector('#res-name') as HTMLElement;
    el.innerHTML = this.nameLetters
      .map((li, i) => `<div class="letter ${i === this.nameSlot ? 'selected' : ''}">${LETTERS[li] === ' ' ? '·' : LETTERS[li]}</div>`)
      .join('');
  }

  private submitName() {
    if (!this.resultsData) return;
    const name = this.nameLetters.map((i) => LETTERS[i]).join('').trim() || 'AAA';
    localStorage.setItem('bootspel/name', name);
    const { mode, diff, boat, score, timeMs } = this.resultsData;
    const rank = this.leaderboard.submit(mode.id, diff.id, {
      name, score, timeMs, boat: boat.name, date: new Date().toISOString().slice(0, 10),
    });
    this.enteringName = false;
    this.onSound?.('select');
    this.screens.get('results')!.querySelector('#res-name-section')!.classList.add('hidden');
    this.renderScoreTable(
      this.screens.get('results')!.querySelector('#res-table') as HTMLElement,
      mode.id, diff.id, rank
    );
  }

  private renderScoreTable(container: HTMLElement, modeId: string, diffId: string, highlightRank: number) {
    const entries = this.leaderboard.getTop(modeId, diffId);
    if (!entries.length) {
      container.innerHTML = '<div class="hint">No scores yet — be the first!</div>';
      return;
    }
    container.innerHTML = `
      <table class="scores">
        <tr><th>#</th><th>Name</th><th>Score</th><th>Time</th><th>Boat</th></tr>
        ${entries.map((e, i) => rowHtml(e, i, i === highlightRank)).join('')}
      </table>`;
  }

  private renderLeaderboard() {
    const el = this.screens.get('leaderboard')!;
    const mode = MODES[this.lbModeIdx];
    const diff = DIFFICULTIES[this.lbDiffIdx];
    (el.querySelector('#lb-mode') as HTMLElement).textContent = `◀ ${mode.emoji} ${mode.name} ▶`;
    (el.querySelector('#lb-diff') as HTMLElement).textContent = `▲ ${diff.emoji} ${diff.name} ▼`;
    this.renderScoreTable(el.querySelector('#lb-table') as HTMLElement, mode.id, diff.id, -1);
  }

  setPadStatus(connected: boolean, name: string) {
    const el = document.getElementById('pad-status')!;
    el.textContent = connected
      ? `🎮 ${name.slice(0, 40)} connected`
      : '🎮 No controller — keyboard: W/S throttle, A/D steer';
  }
}

function rowHtml(e: ScoreEntry, i: number, me: boolean) {
  return `<tr class="${me ? 'me' : ''}"><td>${i + 1}</td><td>${e.name}</td><td>${e.score}</td><td>${formatTime(e.timeMs)}</td><td>${e.boat}</td></tr>`;
}

function formatTime(ms: number) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** pre-rendered top-down terrain bitmap for the minimap */
function renderMinimapBg(): HTMLCanvasElement {
  const N = 240;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const x = -WORLD_HALF + (ix / N) * WORLD_HALF * 2;
      const z = -WORLD_HALF + (iz / N) * WORLD_HALF * 2;
      const h = terrainHeight(x, z);
      const o = (iz * N + ix) * 4;
      if (h > 0.2) { img.data[o] = 90; img.data[o + 1] = 140; img.data[o + 2] = 80; }
      else { img.data[o] = 18; img.data[o + 1] = 60; img.data[o + 2] = 95; }
      img.data[o + 3] = 235;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
