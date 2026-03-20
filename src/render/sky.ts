import { SimTime, WeatherState, WeatherClass } from '../core/types';
import { CameraRegions } from './camera';

export class SkyRenderer {
  private cloudOffsets: { x: number; y: number; width: number; height: number }[] = [];
  private rainParticles: { x: number; y: number; speed: number }[] = [];

  constructor() {
    // Initialize 3 clouds with stable random positions
    this.cloudOffsets = [
      { x: 80,  y: 0.20, width: 120, height: 28 },
      { x: 320, y: 0.35, width: 90,  height: 22 },
      { x: 560, y: 0.18, width: 140, height: 30 },
    ];

    // Pre-generate rain particles
    for (let i = 0; i < 120; i++) {
      this.rainParticles.push({
        x: Math.random() * 800,
        y: Math.random() * 500,
        speed: 4 + Math.random() * 4,
      });
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
    simTime: SimTime,
    weather: WeatherState,
  ): void {
    const { horizonY } = regions;
    const h = simTime.hour + simTime.minute / 60;

    this._drawSkyGradient(ctx, horizonY, h);
    this._drawSun(ctx, horizonY, h);
    this._drawMoon(ctx, horizonY, h, simTime.moonPhase);
    this._drawClouds(ctx, horizonY, h, simTime.timestamp);
    this._drawRain(ctx, regions, weather, simTime.timestamp);
  }

  // -------------------------------------------------------------------------
  // Sky gradient
  // -------------------------------------------------------------------------
  private _drawSkyGradient(
    ctx: CanvasRenderingContext2D,
    horizonY: number,
    h: number,
  ): void {
    const { top, bottom } = this._skyColors(h);
    const grad = ctx.createLinearGradient(0, 0, 0, horizonY);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ctx.canvas.width, horizonY);
  }

  private _skyColors(h: number): { top: string; bottom: string } {
    // Night: 0-5, 20-24
    if (h < 5 || h >= 20) {
      return { top: '#0a1628', bottom: '#1a2a48' };
    }
    // Dawn: 5-7
    if (h < 7) {
      const t = (h - 5) / 2; // 0→1
      return {
        top: _lerpColor('#1a2a48', '#4a2040', t),
        bottom: _lerpColor('#2a3060', '#e87040', t),
      };
    }
    // Day: 7-17
    if (h < 17) {
      const t = Math.min(1, (h - 7) / 2); // ramp up in first 2 hours
      return {
        top: _lerpColor('#2a4a6a', '#4a7aaa', t),
        bottom: _lerpColor('#4a7aaa', '#87ceeb', t),
      };
    }
    // Dusk: 17-19
    if (h < 19) {
      const t = (h - 17) / 2; // 0→1
      return {
        top: _lerpColor('#4a7aaa', '#1a2a48', t),
        bottom: _lerpColor('#a0c4e0', '#e86030', t),
      };
    }
    // 19-20 transition to night
    const t = (h - 19) / 1;
    return {
      top: _lerpColor('#1a2a48', '#0a1628', t),
      bottom: _lerpColor('#e86030', '#1a2a48', t),
    };
  }

  // -------------------------------------------------------------------------
  // Sun
  // -------------------------------------------------------------------------
  private _drawSun(
    ctx: CanvasRenderingContext2D,
    horizonY: number,
    h: number,
  ): void {
    // Visible from 5 to 20 hours
    if (h < 5 || h >= 20) return;

    const W = ctx.canvas.width;
    // Arc: sun rises east (right) and sets west (left)
    // noon at h=12 → x=0.5*W, h=6 → x=0.9*W, h=18 → x=0.1*W
    const progress = (h - 6) / 12; // 0 at 6am, 1 at 6pm
    const sunX = W * (1 - progress * 0.8 - 0.1); // 0.9→0.1
    // Arc height: parabola peaking at noon
    const arc = Math.sin(progress * Math.PI); // 0 at 6am/6pm, 1 at noon
    const sunY = horizonY * (0.9 - arc * 0.7); // low at horizon, high at noon

    // Glow
    const glowGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 28);
    glowGrad.addColorStop(0, 'rgba(255,240,100,0.6)');
    glowGrad.addColorStop(1, 'rgba(255,240,100,0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(sunX - 28, sunY - 28, 56, 56);

    // Sun pixel block 24x24 with lighter 12x12 center
    const size = 24;
    ctx.fillStyle = '#f5c842';
    ctx.fillRect(Math.round(sunX - size / 2), Math.round(sunY - size / 2), size, size);
    ctx.fillStyle = '#ffe980';
    ctx.fillRect(Math.round(sunX - 6), Math.round(sunY - 6), 12, 12);
  }

  // -------------------------------------------------------------------------
  // Moon
  // -------------------------------------------------------------------------
  private _drawMoon(
    ctx: CanvasRenderingContext2D,
    horizonY: number,
    h: number,
    moonPhase: number, // 0–1 (0=new, 0.5=full)
  ): void {
    // Visible at night: h<6 or h>=20
    if (h >= 6 && h < 20) return;

    const W = ctx.canvas.width;
    // Position: midnight at top center, moves across sky
    const nightProgress = h >= 20 ? (h - 20) / 8 : (h + 4) / 8; // rough 8h night
    const moonX = W * (0.15 + nightProgress * 0.7);
    const arc = Math.sin(nightProgress * Math.PI);
    const moonY = horizonY * (0.85 - arc * 0.6);

    const radius = 12;

    // Full moon brightness based on phase (0=new, 0.5=full, 1=new again)
    const brightness = Math.abs(Math.cos(moonPhase * Math.PI));
    if (brightness < 0.05) return; // new moon — invisible

    ctx.save();
    ctx.beginPath();
    ctx.arc(moonX, moonY, radius, 0, Math.PI * 2);
    const gray = Math.round(160 + brightness * 95);
    ctx.fillStyle = `rgb(${gray},${gray},${Math.round(gray * 0.9)})`;
    ctx.fill();

    // Crescent effect: if not full, clip a shadow circle
    if (brightness < 0.95) {
      const phase01 = moonPhase % 1;
      const offset = phase01 < 0.5
        ? -radius * (1 - phase01 * 4)   // waxing
        : radius * ((phase01 - 0.5) * 4 - 1); // waning

      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(moonX + offset, moonY, radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Clouds
  // -------------------------------------------------------------------------
  private _drawClouds(
    ctx: CanvasRenderingContext2D,
    horizonY: number,
    h: number,
    timestamp: number,
  ): void {
    const W = ctx.canvas.width;
    const cloudColor = this._cloudColor(h);

    for (const cloud of this.cloudOffsets) {
      // Slow drift: ~8px per second equivalent at sim 1× but we use timestamp ms
      const drift = (timestamp / 80000) * W;
      const cx = ((cloud.x + drift) % (W + cloud.width + 40)) - cloud.width;
      const cy = horizonY * cloud.y;

      this._drawPixelCloud(ctx, cx, cy, cloud.width, cloud.height, cloudColor);
    }
  }

  private _cloudColor(h: number): string {
    if (h < 5 || h >= 20) return '#2a3a5a'; // night cloud
    if (h < 7)             return '#c07060'; // dawn cloud
    if (h < 17)            return '#e8eef4'; // day cloud
    return '#d08060';                        // dusk cloud
  }

  private _drawPixelCloud(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ): void {
    // Pixel-art cloud: 3 bumps in a row
    ctx.fillStyle = color;
    const bw = Math.round(w / 3);

    // Bottom rectangle (base)
    ctx.fillRect(Math.round(x), Math.round(y + h * 0.5), w, Math.round(h * 0.5));
    // Left bump
    ctx.fillRect(Math.round(x), Math.round(y + h * 0.15), bw, Math.round(h * 0.5));
    // Center bump (tallest)
    ctx.fillRect(Math.round(x + bw * 0.7), Math.round(y), bw * 1.2, Math.round(h * 0.6));
    // Right bump
    ctx.fillRect(Math.round(x + w - bw), Math.round(y + h * 0.2), bw, Math.round(h * 0.45));
  }

  // -------------------------------------------------------------------------
  // Rain
  // -------------------------------------------------------------------------
  private _drawRain(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
    weather: WeatherState,
    timestamp: number,
  ): void {
    const wc = weather.weatherClass;
    if (
      wc !== WeatherClass.Rainy &&
      wc !== WeatherClass.Storm &&
      wc !== WeatherClass.Typhoon
    ) {
      return;
    }

    const intensity = wc === WeatherClass.Typhoon ? 1.5 : wc === WeatherClass.Storm ? 1.1 : 0.7;
    const W = ctx.canvas.width;
    const H = regions.rockStartY; // rain falls down to water surface area

    ctx.save();
    ctx.strokeStyle = `rgba(160,180,220,${0.5 * intensity})`;
    ctx.lineWidth = 1;

    const angleOffset = weather.windSpeed * 0.5; // tilt with wind

    for (const p of this.rainParticles) {
      // Animate using timestamp
      const elapsed = (timestamp / 1000) * p.speed * intensity;
      const py = (p.y + elapsed * 60) % H;
      const px = (p.x + angleOffset * elapsed * 0.1) % W;

      const len = 8 + p.speed;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + angleOffset * 0.3, py + len);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function _lerpColor(a: string, b: string, t: number): string {
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bv = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bv.toString(16).padStart(2, '0')}`;
}
