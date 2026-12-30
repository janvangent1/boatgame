import { MODES, GameMode } from '../game/modes';
import { DIFFICULTIES, Difficulty } from '../game/Difficulty';
import { ALL_BOATS, BoatSpec } from '../boats/BoatSpec';
import { LocalLeaderboard, ScoreEntry } from '../game/Leaderboard';
import { InputState } from '../input/Input';
import { terrainHeight, WORLD_HALF } from '../world/Terrain';
import { WEATHERS, type WeatherId } from '../game/Weather';
import { CAMERA_MODES, type CameraMode } from '../core/ChaseCamera';
import {
  t, setLang, getLang, LANGS, modeName, modeDesc, diffName, diffDesc, boatName, boatDesc,
  type Lang,
} from '../i18n';
import { loadSettings, patchSettings, type GameSettings } from '../game/Settings';

export type ScreenName =
  | 'title' | 'mode' | 'players' | 'difficulty' | 'weather' | 'boat' | 'howto'
  | 'leaderboard' | 'settings' | 'learn' | 'hud' | 'pause' | 'results' | 'none';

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

  setVisible(action: string, visible: boolean) {
    const it = this.items.find((i) => i.action === action);
    it?.el.classList.toggle('menu-item-hidden', !visible);
    if (it && !visible && this.items[this.index] === it) this.move(1);
  }

  select(i: number) {
    if (i < 0 || i >= this.items.length) return;
    this.index = i;
    this.items.forEach((it, j) => it.el.classList.toggle('selected', j === i));
    this.items[i]?.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  move(delta: number) {
    for (let n = 0, i = this.index; n < this.items.length; n++) {
      i = (i + delta + this.items.length) % this.items.length;
      if (!this.items[i].el.classList.contains('menu-item-hidden')) { this.select(i); return; }
    }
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
  onScoreSubmitted: ((modeId: string, diffId: string) => void) | null = null;
  onSettingsChanged: ((s: GameSettings) => void) | null = null;

  private screens = new Map<ScreenName, HTMLElement>();
  private menus = new Map<ScreenName, Menu>();
  current: ScreenName = 'none';
  settings: GameSettings = loadSettings();

  private hudSpeed!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudScore!: HTMLElement;
  private hudObjective!: HTMLElement;
  private hudPos!: HTMLElement;
  private hudMessage!: HTMLElement;
  private hudPowerup!: HTMLElement;
  private hudTip!: HTMLElement;
  private hudCompass!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCanvas2!: HTMLCanvasElement;
  private minimapBg: HTMLCanvasElement | null = null;
  private hudSplitRank1!: HTMLElement;
  private hudSplitRank2!: HTMLElement;
  private messageTimer = 0;
  private learnStep = 0;

  private nameLetters = [0, 0, 0];
  private nameSlot = 0;
  private enteringName = false;
  private resultsData: { mode: GameMode; diff: Difficulty; boat: BoatSpec; score: number; timeMs: number } | null = null;
  private lbModeIdx = 1;
  private lbDiffIdx = 0;
  private boatHeaderEl!: HTMLElement;
  private hudSpeed2!: HTMLElement;

  constructor() {
    setLang(this.settings.language);
    this.buildAll();
    const saved = localStorage.getItem('bootspel/name') ?? 'AAA';
    this.nameLetters = [...saved.padEnd(3)].slice(0, 3).map((c) => Math.max(0, LETTERS.indexOf(c)));
  }

  applyLanguage(lang: Lang) {
    setLang(lang);
    this.settings = patchSettings({ language: lang });
    const keep = this.current;
    for (const el of this.screens.values()) el.remove();
    this.screens.clear();
    this.menus.clear();
    this.buildAll();
    if (keep !== 'none') this.show(keep);
    this.onSettingsChanged?.(this.settings);
  }

  private buildAll() {
    this.buildTitle();
    this.buildListScreen('mode', t('chooseGame'), MODES.map((m) => ({
      action: m.id, label: `${m.emoji} ${modeName(m.id)}`, desc: modeDesc(m.id),
    })), true);
    this.buildListScreen('players', t('howMany'), [
      { action: '1p', label: t('onePlayer'), desc: t('onePlayerDesc') },
      { action: '2p', label: t('twoPlayers'), desc: t('twoPlayersDesc') },
    ], true);
    this.buildListScreen('difficulty', t('chooseDifficulty'), DIFFICULTIES.map((d) => ({
      action: d.id, label: `${d.emoji} ${diffName(d.id)}`, desc: diffDesc(d.id),
    })), true);
    this.buildListScreen('weather', t('chooseWeather'), WEATHERS.map((w) => ({
      action: w.id,
      label: `${w.emoji} ${t(`weather${cap(w.id)}` as 'weatherCalm')}`,
      desc: t(`weather${cap(w.id)}Desc` as 'weatherCalmDesc'),
    })), true);
    this.buildBoatSelect();
    this.buildHowTo();
    this.buildLeaderboard();
    this.buildSettings();
    this.buildLearn();
    this.buildHud();
    this.buildPause();
    this.buildResults();
  }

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
      <h1 class="title">⚓ ${t('title')}</h1>
      <div class="subtitle">${t('subtitle')}</div>
    `;
    const menu = new Menu();
    const panel = document.createElement('div');
    panel.className = 'panel';
    for (const [action, label] of [
      ['play', t('play')], ['learn', t('learn')], ['leaderboard', t('topScores')],
      ['howto', t('howTo')], ['settings', t('settings')],
    ] as const) {
      const item = document.createElement('div');
      item.className = 'menu-item';
      item.textContent = label;
      item.addEventListener('click', () => this.onAction?.('title', action));
      menu.add(item, action, () => this.onSound?.('click'));
      panel.appendChild(item);
    }
    el.appendChild(panel);
    const langs = document.createElement('div');
    langs.className = 'lang-switch';
    for (const L of LANGS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t(L.labelKey);
      b.classList.toggle('selected', getLang() === L.id);
      b.addEventListener('click', () => this.applyLanguage(L.id));
      langs.appendChild(b);
    }
    el.appendChild(langs);
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = t('padHint');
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
    h.textContent = t('chooseBoat');
    el.appendChild(h);
    this.boatHeaderEl = h;
    const cards = document.createElement('div');
    cards.className = 'cards';
    const menu = new Menu();
    menu.horizontal = true;
    for (const b of ALL_BOATS) {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="emoji">${b.emoji}</div>
        <h3>${boatName(b.id)}</h3>
        <div class="stats">
          ${t('speedStat')}<div class="bar"><div style="width:${b.stats.speed * 100}%"></div></div>
          ${t('handlingStat')}<div class="bar"><div style="width:${b.stats.handling * 100}%"></div></div>
          ${t('stabilityStat')}<div class="bar"><div style="width:${b.stats.stability * 100}%"></div></div>
        </div>
        <div class="hint">${boatDesc(b.id)}</div>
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
        <h2>${t('howtoTitle')}</h2>
        <div style="font-size:16px; line-height:1.7; text-align:left; white-space:pre-wrap">${t('howtoBody')}</div>
        <div class="menu-item selected" id="howto-back">${t('back')}</div>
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
      <div class="panel" style="min-width:min(560px,92vw)">
        <h2>${t('topScores')}</h2>
        <div style="font-size:22px" id="lb-mode">mode</div>
        <div style="font-size:17px; opacity:.8" id="lb-diff">difficulty</div>
        <div id="lb-table"></div>
        <div class="hint">${t('lbHint')}</div>
      </div>
    `;
    this.menus.set('leaderboard', new Menu());
  }

  private buildSettings() {
    const el = this.makeScreen('settings');
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.innerHTML = `<h2>${t('settingsTitle')}</h2>`;
    const menu = new Menu();
    const rows: { action: string; label: string; value: () => string }[] = [
      { action: 'language', label: t('language'), value: () => t(LANGS.find((l) => l.id === this.settings.language)!.labelKey) },
      { action: 'difficulty', label: t('difficulty'), value: () => diffName(this.settings.difficulty) },
      { action: 'weather', label: t('weather'), value: () => t(`weather${cap(this.settings.weather)}` as 'weatherCalm') },
      { action: 'camera', label: t('camera'), value: () => t(this.settings.camera === 'lookback' ? 'camLookback' : this.settings.camera === 'far' ? 'camFar' : 'camChase') },
      { action: 'back', label: t('back'), value: () => '' },
    ];
    for (const row of rows) {
      const item = document.createElement('div');
      item.className = row.action === 'back' ? 'menu-item' : 'settings-row';
      item.dataset.action = row.action;
      const refresh = () => {
        if (row.action === 'back') item.textContent = t('back');
        else item.innerHTML = `<span>${row.label}</span><span class="val">${row.value()}</span>`;
      };
      refresh();
      item.addEventListener('click', () => this.onAction?.('settings', row.action));
      menu.add(item, row.action, () => this.onSound?.('click'));
      panel.appendChild(item);
    }
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = t('settingsHint');
    panel.appendChild(hint);
    el.appendChild(panel);
    menu.select(0);
    this.menus.set('settings', menu);
  }

  cycleSetting(action: string, dir: number) {
    if (action === 'language') {
      const i = LANGS.findIndex((l) => l.id === this.settings.language);
      const lang = LANGS[(i + dir + LANGS.length) % LANGS.length].id;
      this.applyLanguage(lang);
      this.show('settings');
      return;
    }
    if (action === 'difficulty') {
      const ids = DIFFICULTIES.map((d) => d.id);
      const i = ids.indexOf(this.settings.difficulty);
      this.settings = patchSettings({ difficulty: ids[(i + dir + ids.length) % ids.length] });
    } else if (action === 'weather') {
      const ids = WEATHERS.map((w) => w.id);
      const i = ids.indexOf(this.settings.weather);
      this.settings = patchSettings({ weather: ids[(i + dir + ids.length) % ids.length] });
    } else if (action === 'camera') {
      const i = CAMERA_MODES.indexOf(this.settings.camera);
      this.settings = patchSettings({ camera: CAMERA_MODES[(i + dir + CAMERA_MODES.length) % CAMERA_MODES.length] });
    }
    this.refreshSettingsRows();
    this.onSettingsChanged?.(this.settings);
  }

  private refreshSettingsRows() {
    const el = this.screens.get('settings');
    if (!el) return;
    const set = (action: string, label: string, value: string) => {
      const row = el.querySelector(`[data-action="${action}"]`) as HTMLElement | null;
      if (row) row.innerHTML = `<span>${label}</span><span class="val">${value}</span>`;
    };
    set('language', t('language'), t(LANGS.find((l) => l.id === this.settings.language)!.labelKey));
    set('difficulty', t('difficulty'), diffName(this.settings.difficulty));
    set('weather', t('weather'), t(`weather${cap(this.settings.weather)}` as 'weatherCalm'));
    set('camera', t('camera'), t(this.settings.camera === 'lookback' ? 'camLookback' : this.settings.camera === 'far' ? 'camFar' : 'camChase'));
  }

  private buildLearn() {
    const el = this.makeScreen('learn');
    el.innerHTML = `
      <div class="panel" id="learn-panel">
        <h2>${t('learnTitle')}</h2>
        <div id="learn-step"></div>
        <div class="hint" id="learn-progress"></div>
        <div class="menu-item" id="learn-next">${t('learnNext')}</div>
        <div class="menu-item" id="learn-skip">${t('learnSkip')}</div>
      </div>
    `;
    const menu = new Menu();
    const next = el.querySelector('#learn-next') as HTMLElement;
    const skip = el.querySelector('#learn-skip') as HTMLElement;
    next.addEventListener('click', () => this.onAction?.('learn', 'next'));
    skip.addEventListener('click', () => this.onAction?.('learn', 'skip'));
    menu.add(next, 'next');
    menu.add(skip, 'skip');
    menu.select(0);
    this.menus.set('learn', menu);
    this.renderLearn();
  }

  setLearnStep(step: number) {
    this.learnStep = step;
    this.renderLearn();
  }

  private renderLearn() {
    const el = this.screens.get('learn');
    if (!el) return;
    const keys = ['learn1', 'learn2', 'learn3', 'learn4', 'learn5'] as const;
    const i = Math.max(0, Math.min(keys.length - 1, this.learnStep));
    (el.querySelector('#learn-step') as HTMLElement).textContent = t(keys[i]);
    (el.querySelector('#learn-progress') as HTMLElement).textContent = `${i + 1} / ${keys.length}`;
    (el.querySelector('#learn-next') as HTMLElement).textContent = i === keys.length - 1 ? t('learnDone') : t('learnNext');
  }

  private buildHud() {
    const el = this.makeScreen('hud');
    el.id = 'hud';
    el.innerHTML = `
      <div class="hud-box" id="hud-speed"><span class="hud-v">0</span><small> ${t('hudKmh')}</small><span class="hud-k">${t('hudSpeed')}</span></div>
      <div class="hud-box" id="hud-speed2"><span class="hud-v">0</span><small> ${t('hudKmh')}</small><span class="hud-k">${t('hudSpeed')}</span></div>
      <div class="hud-box" id="hud-timer"><span class="hud-k">${t('hudTime')}</span><span class="hud-v">0:00</span></div>
      <div class="hud-box" id="hud-score"><span class="hud-k">${t('hudScore')}</span><span class="hud-v">0</span></div>
      <div class="hud-box" id="hud-pos"><span class="hud-k">${t('hudPosition')}</span><span class="hud-v">—</span></div>
      <div class="hud-box" id="hud-objective"><span class="hud-k">${t('hudObjective')}</span><span class="hud-v"></span></div>
      <div id="hud-compass"><div id="hud-compass-text"></div><div class="heat"><div id="hud-heat"></div></div></div>
      <div id="hud-tip"></div>
      <div id="hud-powerup" class="hud-box" style="display:none;right:20px;bottom:80px;min-width:170px;text-align:center;padding:10px 16px;"></div>
      <div id="hud-split-labels">
        <div class="hud-split-label" id="hud-split-p1">
          <div>${t('keyboard')}</div>
          <div class="hud-split-rank" id="hud-split-rank1"></div>
        </div>
        <div class="hud-split-label" id="hud-split-p2">
          <div>${t('gamepad')}</div>
          <div class="hud-split-rank" id="hud-split-rank2"></div>
        </div>
      </div>
      <div id="hud-divider"></div>
      <div id="hud-message"></div>
      <canvas id="minimap" width="170" height="170"></canvas>
      <canvas id="minimap2" width="170" height="170"></canvas>
    `;
    this.hudSpeed = el.querySelector('#hud-speed')!;
    this.hudSpeed2 = el.querySelector('#hud-speed2')!;
    this.hudTimer = el.querySelector('#hud-timer')!;
    this.hudScore = el.querySelector('#hud-score')!;
    this.hudObjective = el.querySelector('#hud-objective')!;
    this.hudPos = el.querySelector('#hud-pos')!;
    this.hudPowerup = el.querySelector('#hud-powerup')!;
    this.hudMessage = el.querySelector('#hud-message')!;
    this.hudTip = el.querySelector('#hud-tip')!;
    this.hudCompass = el.querySelector('#hud-compass')!;
    this.minimapCanvas = el.querySelector('#minimap')!;
    this.minimapCanvas2 = el.querySelector('#minimap2')!;
    this.hudSplitRank1 = el.querySelector('#hud-split-rank1')!;
    this.hudSplitRank2 = el.querySelector('#hud-split-rank2')!;
  }

  setSplitMode(active: boolean) {
    this.screens.get('hud')!.classList.toggle('split', active);
  }

  setSplitSwapped(swapped: boolean) {
    this.screens.get('hud')!.classList.toggle('swapped', swapped);
  }

  updateSplitStanding(p1Text: string, p2Text: string) {
    this.hudSplitRank1.textContent = p1Text;
    this.hudSplitRank2.textContent = p2Text;
  }

  updateHud2(speedKmh: number) {
    const v = this.hudSpeed2.querySelector('.hud-v');
    if (v) v.textContent = `${Math.round(speedKmh)}`;
  }

  private buildPause() {
    const el = this.makeScreen('pause');
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.innerHTML = `<h2>${t('paused')}</h2>`;
    const menu = new Menu();
    for (const [action, label] of [
      ['resume', t('continue')], ['swap', t('swapSides')], ['restart', t('restart')], ['quit', t('mainMenu')],
    ] as const) {
      const item = document.createElement('div');
      item.className = 'menu-item';
      item.textContent = label;
      item.addEventListener('click', () => this.onAction?.('pause', action));
      menu.add(item, action, () => this.onSound?.('click'));
      panel.appendChild(item);
    }
    el.appendChild(panel);
    menu.select(0);
    menu.setVisible('swap', false);
    this.menus.set('pause', menu);
  }

  setPauseSwapVisible(visible: boolean) {
    this.menus.get('pause')!.setVisible('swap', visible);
  }

  private buildResults() {
    const el = this.makeScreen('results');
    el.innerHTML = `
      <div class="panel" style="min-width:min(560px,92vw)">
        <h2 id="res-title">${t('finished')}</h2>
        <div style="font-size:26px" id="res-score"></div>
        <div style="font-size:17px; opacity:.85" id="res-detail"></div>
        <div id="res-name-section" class="hidden" style="display:flex;flex-direction:column;align-items:center;gap:10px">
          <div style="font-size:19px">${t('newTopScore')}</div>
          <div class="name-entry" id="res-name"></div>
          <div class="hint">${t('nameHint')}</div>
        </div>
        <div id="res-table"></div>
        <div id="res-buttons" style="display:flex;gap:16px;flex-wrap:wrap;justify-content:center"></div>
      </div>
    `;
    const menu = new Menu();
    menu.horizontal = true;
    const buttons = el.querySelector('#res-buttons')!;
    for (const [action, label] of [['again', t('playAgain')], ['quit', t('mainMenu')]] as const) {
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

  setBoatHeader(text: string) {
    this.boatHeaderEl.textContent = text;
  }

  show(name: ScreenName) {
    for (const [n, el] of this.screens) el.classList.toggle('hidden', n !== name);
    this.current = name;
    this.menus.get(name)?.select(0);
    if (name === 'leaderboard') this.renderLeaderboard();
    if (name === 'learn') this.renderLearn();
    if (name === 'settings') this.refreshSettingsRows();
    if (name === 'difficulty') this.selectSaved('difficulty', this.settings.difficulty);
    if (name === 'weather') this.selectSaved('weather', this.settings.weather);
  }

  private selectSaved(screen: ScreenName, action: string) {
    const menu = this.menus.get(screen);
    if (!menu) return;
    const i = menu.items.findIndex((it) => it.action === action);
    if (i >= 0) menu.select(i);
  }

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

    if (name === 'settings') {
      const menu = this.menus.get('settings')!;
      if (s.navUp) { menu.move(-1); this.onSound?.('click'); }
      if (s.navDown) { menu.move(1); this.onSound?.('click'); }
      if (s.navLeft) { this.cycleSetting(menu.current, -1); this.onSound?.('click'); }
      if (s.navRight || s.confirm) {
        if (menu.current === 'back') { this.onAction?.('settings', 'back'); }
        else { this.cycleSetting(menu.current, 1); this.onSound?.('click'); }
      }
      if (s.back) { this.onSound?.('back'); this.onAction?.('settings', 'back'); }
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

  updateHud(speedKmh: number, elapsedMs: number, score: number, objectiveText: string, positionText = '—') {
    const sv = this.hudSpeed.querySelector('.hud-v');
    if (sv) sv.textContent = `${Math.round(speedKmh)}`;
    const tv = this.hudTimer.querySelector('.hud-v');
    if (tv) tv.textContent = formatTime(elapsedMs);
    const sc = this.hudScore.querySelector('.hud-v');
    if (sc) sc.textContent = `${score}`;
    const ov = this.hudObjective.querySelector('.hud-v');
    if (ov) ov.textContent = objectiveText;
    const pv = this.hudPos.querySelector('.hud-v');
    if (pv) pv.textContent = positionText;
    if (this.messageTimer > 0) {
      this.messageTimer -= 1 / 60;
      if (this.messageTimer <= 0) this.hudMessage.style.opacity = '0';
    }
  }

  setTip(text: string | null) {
    this.hudTip.style.display = text ? 'block' : 'none';
    this.hudTip.textContent = text ?? '';
  }

  setCompass(text: string | null, heat = 0) {
    this.hudCompass.style.display = text ? 'block' : 'none';
    const label = this.hudCompass.querySelector('#hud-compass-text');
    if (label) label.textContent = text ?? '';
    const bar = this.hudCompass.querySelector('#hud-heat') as HTMLElement | null;
    if (bar) bar.style.width = `${Math.round(heat * 100)}%`;
  }

  flashMessage(text: string, seconds = 1.6) {
    this.hudMessage.textContent = text;
    this.hudMessage.style.opacity = '1';
    this.messageTimer = seconds;
  }

  showPowerup(effect: { kind: string; timeLeft: number; totalTime: number } | null) {
    const el = this.hudPowerup;
    if (!effect || effect.totalTime <= 0) { el.style.display = 'none'; return; }
    const labels: Record<string, string> = {
      boost: '⚡ BOOST', superboost: '🚀 SUPER BOOST', shield: '🛡 SHIELD',
      calm: '🌊 CALM SEA', anchor: '⚓ ANCHOR',
    };
    const colors: Record<string, string> = {
      boost: '#ff6600', superboost: '#ffcc00', shield: '#2196f3',
      calm: '#4caf50', anchor: '#78909c',
    };
    const label = labels[effect.kind] ?? effect.kind.toUpperCase();
    const color = colors[effect.kind] ?? '#fff';
    const pct = Math.max(0, effect.timeLeft / effect.totalTime) * 100;
    el.style.display = 'block';
    el.innerHTML = `
      <div style="font-weight:800;font-size:15px;color:${color};margin-bottom:5px">${label}</div>
      <div style="background:rgba(255,255,255,.18);border-radius:5px;height:7px;overflow:hidden">
        <div style="width:${pct}%;height:100%;background:${color};border-radius:5px;transition:width .12s"></div>
      </div>`;
  }

  drawMinimap(
    boatX: number, boatZ: number, boatHeading: number,
    objectives: { x: number; z: number; done: boolean; current: boolean }[],
    aiMarkers: { x: number; z: number }[] = [],
  ) {
    this.drawMinimapInto(this.minimapCanvas, boatX, boatZ, boatHeading, objectives, aiMarkers);
  }

  drawMinimap2(
    boatX: number, boatZ: number, boatHeading: number,
    objectives: { x: number; z: number; done: boolean; current: boolean }[],
    aiMarkers: { x: number; z: number }[] = [],
  ) {
    this.drawMinimapInto(this.minimapCanvas2, boatX, boatZ, boatHeading, objectives, aiMarkers);
  }

  private drawMinimapInto(
    c: HTMLCanvasElement,
    boatX: number, boatZ: number, boatHeading: number,
    objectives: { x: number; z: number; done: boolean; current: boolean }[],
    aiMarkers: { x: number; z: number }[] = [],
  ) {
    const ctx = c.getContext('2d')!;
    if (!this.minimapBg) this.minimapBg = renderMinimapBg();

    const scale = c.width / 2400;
    ctx.clearRect(0, 0, c.width, c.height);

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
      mx = Math.max(6, Math.min(c.width - 6, mx));
      my = Math.max(6, Math.min(c.height - 6, my));
      ctx.beginPath();
      ctx.arc(mx, my, o.current ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = o.done ? 'rgba(255,255,255,.25)' : o.current ? '#ffb703' : '#fff';
      ctx.fill();
    }

    for (const m of aiMarkers) {
      let [ax, ay] = toMap(m.x, m.z);
      ax = Math.max(6, Math.min(c.width - 6, ax));
      ay = Math.max(6, Math.min(c.height - 6, ay));
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#42a5f5';
      ctx.fill();
    }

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

  showResults(
    mode: GameMode, diff: Difficulty, boat: BoatSpec, score: number, timeMs: number, finished: boolean,
    titleOverride?: string,
  ) {
    this.resultsData = { mode, diff, boat, score, timeMs };
    const el = this.screens.get('results')!;
    (el.querySelector('#res-title') as HTMLElement).textContent =
      titleOverride ?? (finished ? t('finished') : t('runEnded'));
    (el.querySelector('#res-score') as HTMLElement).innerHTML =
      `${t('scoreLabel', { score: '' })}<b style="color:var(--accent)">${score}</b>`;
    (el.querySelector('#res-detail') as HTMLElement).textContent =
      `${mode.emoji} ${modeName(mode.id)} · ${diffName(diff.id)} · ${boatName(boat.id)} · ${formatTime(timeMs)}`;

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
      name, score, timeMs, boat: boatName(boat.id), date: new Date().toISOString().slice(0, 10),
    });
    this.enteringName = false;
    this.onSound?.('select');
    this.onScoreSubmitted?.(mode.id, diff.id);
    this.screens.get('results')!.querySelector('#res-name-section')!.classList.add('hidden');
    this.renderScoreTable(
      this.screens.get('results')!.querySelector('#res-table') as HTMLElement,
      mode.id, diff.id, rank
    );
  }

  private renderScoreTable(container: HTMLElement, modeId: string, diffId: string, highlightRank: number) {
    const entries = this.leaderboard.getTop(modeId, diffId);
    if (!entries.length) {
      container.innerHTML = `<div class="hint">${t('noScores')}</div>`;
      return;
    }
    container.innerHTML = `
      <table class="scores">
        <tr><th>${t('tableRank')}</th><th>${t('tableName')}</th><th>${t('tableScore')}</th><th>${t('tableTime')}</th><th>${t('tableBoat')}</th></tr>
        ${entries.map((e, i) => rowHtml(e, i, i === highlightRank)).join('')}
      </table>`;
  }

  private renderLeaderboard() {
    const el = this.screens.get('leaderboard')!;
    const mode = MODES[this.lbModeIdx];
    const diff = DIFFICULTIES[this.lbDiffIdx];
    (el.querySelector('#lb-mode') as HTMLElement).textContent = `◀ ${mode.emoji} ${modeName(mode.id)} ▶`;
    (el.querySelector('#lb-diff') as HTMLElement).textContent = `▲ ${diff.emoji} ${diffName(diff.id)} ▼`;
    this.renderScoreTable(el.querySelector('#lb-table') as HTMLElement, mode.id, diff.id, -1);
  }

  setPadStatus(connected: boolean, name: string) {
    const el = document.getElementById('pad-status')!;
    el.textContent = connected ? t('padConnected', { name: name.slice(0, 40) }) : t('padNone');
  }

  setPadStatusSplit(p2Connected: boolean) {
    const el = document.getElementById('pad-status')!;
    el.textContent = p2Connected ? t('padSplitOn') : t('padSplitOff');
  }

  rememberWeather(id: WeatherId) {
    this.settings = patchSettings({ weather: id });
  }

  rememberDifficulty(id: GameSettings['difficulty']) {
    this.settings = patchSettings({ difficulty: id });
  }

  rememberCamera(id: CameraMode) {
    this.settings = patchSettings({ camera: id });
  }
}

function cap(id: string) {
  return id.charAt(0).toUpperCase() + id.slice(1);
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
