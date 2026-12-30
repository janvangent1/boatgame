import { t } from '../i18n';

export function setLoading(text: string, pct: number) {
  const overlay = document.getElementById('loading');
  const label = document.getElementById('loading-text');
  const fill = document.getElementById('loading-fill');
  overlay?.classList.remove('hidden');
  if (label) label.textContent = text;
  if (fill) fill.style.width = `${Math.max(8, Math.min(100, pct))}%`;
}

export function hideLoading() {
  document.getElementById('loading')?.classList.add('hidden');
}

export function loadingPhysics() {
  setLoading(t('loadingPhysics'), 25);
}
export function loadingBoats() {
  setLoading(t('loadingBoats'), 55);
}
export function loadingWorld() {
  setLoading(t('loadingWorld'), 80);
}
