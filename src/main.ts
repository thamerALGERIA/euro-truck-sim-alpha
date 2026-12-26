import './styles/game.css';
import { GameApp } from './engine/GameApp';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

if (canvas && uiRoot) {
  new GameApp(canvas, uiRoot);
}
