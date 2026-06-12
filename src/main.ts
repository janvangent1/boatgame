import { initPhysics } from './physics/Physics';
import { Game } from './core/Game';

async function main() {
  await initPhysics();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const game = new Game(canvas);
  game.start();
}

main();
