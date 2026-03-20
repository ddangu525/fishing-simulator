import { CANVAS_WIDTH, CANVAS_HEIGHT } from './core/types';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const scale = Math.min(window.innerWidth / CANVAS_WIDTH, window.innerHeight / CANVAS_HEIGHT);
canvas.style.width = `${CANVAS_WIDTH * scale}px`;
canvas.style.height = `${CANVAS_HEIGHT * scale}px`;

ctx.fillStyle = '#0a1628';
ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
ctx.fillStyle = '#4fc3f7';
ctx.font = '16px monospace';
ctx.fillText('갯바위 환경 시뮬레이터 — 초기화 중...', 20, 30);
