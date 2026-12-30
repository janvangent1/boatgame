import { initPhysics } from './physics/Physics';
import { Game } from './core/Game';
import { loadSettings } from './game/Settings';
import { setLang } from './i18n';
import { hideLoading, loadingBoats, loadingPhysics, loadingWorld, setLoading } from './ui/Loading';
import { tryPreloadBoatModels } from './core/GraphicsHooks';
import { t } from './i18n';

async function main() {
  const settings = loadSettings();
  setLang(settings.language);
  setLoading(t('loading'), 8);

  loadingPhysics();
  await initPhysics();

  loadingBoats();
  await tryPreloadBoatModels();

  loadingWorld();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const game = new Game(canvas);
  await game.finishBoot();
  hideLoading();
  game.start();
}

main();
