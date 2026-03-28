import * as THREE from 'three';

export interface ScreenshotOverlay {
  date: string;
  location: string;
  multtae: string;
  waterTemp: string;
  topSpecies: string[];
}

/**
 * Captures a screenshot of the WebGL canvas with an informational overlay.
 *
 * The renderer MUST be created with `preserveDrawingBuffer: true` for
 * `toDataURL()` to return the current frame rather than a blank image.
 */
export class ScreenshotCapture {
  constructor(private renderer: THREE.WebGLRenderer) {}

  async capture(overlay: ScreenshotOverlay): Promise<void> {
    // 1. Get canvas data
    const canvasEl = this.renderer.domElement;
    const dataUrl = canvasEl.toDataURL('image/png');

    // 2. Create offscreen canvas with same dimensions
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
    });

    const offscreen = document.createElement('canvas');
    offscreen.width = canvasEl.width;
    offscreen.height = canvasEl.height;
    const ctx = offscreen.getContext('2d')!;

    // Draw the screenshot
    ctx.drawImage(img, 0, 0);

    // 3. Overlay info panel (top-left)
    const padding = 16;
    const lineHeight = 22;
    const lines = [
      overlay.date,
      overlay.location,
      `물때: ${overlay.multtae}`,
      `수온: ${overlay.waterTemp}`,
      ...overlay.topSpecies.map((s, i) => `${i + 1}. ${s}`),
    ];

    const panelWidth = 280;
    const panelHeight = padding * 2 + lines.length * lineHeight;

    // Semi-transparent background
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    roundRect(ctx, padding, padding, panelWidth, panelHeight, 8);
    ctx.fill();

    // Text
    ctx.font = '15px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], padding + 12, padding + 10 + i * lineHeight);
    }

    // 4. Bottom watermark
    const watermark = '\u{1F3A3} Fishing Simulator';
    ctx.font = '13px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(watermark, offscreen.width - padding, offscreen.height - padding);

    // 5. Trigger download
    const finalDataUrl = offscreen.toDataURL('image/png');
    const link = document.createElement('a');
    const timestamp = overlay.date.replace(/[:\s]/g, '-');
    link.download = `fishing-${timestamp}.png`;
    link.href = finalDataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // 6. Try clipboard copy
    try {
      const response = await fetch(finalDataUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
    } catch {
      // Clipboard API may not be available — silently ignore
    }
  }
}

/** Draw a rounded rectangle path. */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
