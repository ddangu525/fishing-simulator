import {
  SimTime,
  WeatherState,
  WeatherClass,
  TidalInfo,
  SpeedMultiplier,
  ViewMode,
  CANVAS_WIDTH,
} from '../core/types';

// ── Helpers ──────────────────────────────────────────────────────────────────

function weatherIcon(wc: WeatherClass): string {
  switch (wc) {
    case WeatherClass.Clear:   return '☀';
    case WeatherClass.Cloudy:  return '⛅';
    case WeatherClass.Rainy:   return '🌧';
    case WeatherClass.Storm:   return '⛈';
    case WeatherClass.Typhoon: return '🌀';
    default: return '?';
  }
}

function compassDir(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx   = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

/** Simplified 24h water-level curve using M2+S2 (matches task spec). */
function hudWaterLevel(tSeconds: number): number {
  const M2 = 0.95 * Math.cos((2 * Math.PI / (12.4206 * 3600)) * tSeconds);
  const S2 = 0.35 * Math.cos((2 * Math.PI / (12 * 3600)) * tSeconds + 0.5);
  return M2 + S2;
}

// ── Main class ───────────────────────────────────────────────────────────────

export class HUDRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    speed: SpeedMultiplier,
    viewMode: ViewMode,
    _cameraAngle: number,
    cameraYaw: number = 0,
  ): void {
    this.drawInfoPanel(ctx, simTime, weather, tidal);
    this.drawTideChart(ctx, simTime);
    this.drawSpeedControl(ctx, speed);
    if (viewMode === 'omniscient') {
      this.drawOmniscientBadge(ctx);
      this.drawCompass(ctx, cameraYaw);
    } else if (viewMode === 'cross-section') {
      this.drawCrossSectionBadge(ctx);
    }
    if (cameraYaw !== 0 && viewMode !== 'cross-section') {
      this.drawCameraYaw(ctx, cameraYaw);
    }
  }

  // ── Top-left info panel (195 × 140 px) ─────────────────────────────────────
  private drawInfoPanel(
    ctx: CanvasRenderingContext2D,
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
  ): void {
    const px = 8;
    const py = 8;
    const pw = 195;
    const ph = 140;

    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();

    ctx.font = '10px monospace';
    ctx.textBaseline = 'top';

    const lineH = 13;
    let ly = py + 7;

    const line = (text: string, col: string = '#e0e0e0') => {
      ctx.fillStyle = col;
      ctx.fillText(text, px + 7, ly);
      ly += lineH;
    };

    // Weather + temp
    const icon = weatherIcon(weather.weatherClass);
    const tempStr = weather.temperature.toFixed(1);
    line(`${icon} ${weather.weatherClass}  ${tempStr}°C`);

    // Wind
    const windDir  = compassDir(weather.windDirection);
    const windSpd  = weather.windSpeed.toFixed(1);
    line(`💨 ${windDir}  ${windSpd} m/s`);

    // Wave height
    line(`🌊 파고 ${weather.waveHeight.toFixed(1)} m`);

    // Water level + tide direction
    const lvl      = tidal.waterLevel.toFixed(2);
    const dirLabel = tidal.direction === 'rising' ? '밀물 ↑' : '썰물 ↓';
    line(`📏 수위 ${lvl} m  ${dirLabel}`);

    // Lunar date
    const lunarStr = `${simTime.lunarMonth}월 ${simTime.lunarDay}일`;
    line(`🌙 음력 ${lunarStr}`);

    // 물때
    const multtaeLabel = tidal.isSari
      ? '사리'
      : tidal.isJogeum
      ? '조금'
      : '';
    const multtaeStr = multtaeLabel
      ? `${tidal.multtae}물 (${multtaeLabel})`
      : `${tidal.multtae}물`;
    line(`🔄 ${multtaeStr}`);

    // Time + date
    const timeStr = `${pad2(simTime.hour)}:${pad2(simTime.minute)}`;
    const dateStr = `${simTime.year}-${pad2(simTime.month)}-${pad2(simTime.day)}`;
    line(`${timeStr}  ${dateStr}`, '#b0d4ff');
  }

  // ── Bottom-left tide chart (220 × 65 px) ────────────────────────────────────
  private drawTideChart(
    ctx: CanvasRenderingContext2D,
    simTime: SimTime,
  ): void {
    const CANVAS_HEIGHT_REF = 500; // matches CANVAS_HEIGHT constant
    const px = 8;
    const py = CANVAS_HEIGHT_REF - 75;
    const pw = 220;
    const ph = 65;

    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();

    // Title
    ctx.font      = '9px monospace';
    ctx.fillStyle = '#90c0e0';
    ctx.textBaseline = 'top';
    ctx.fillText('── 오늘의 조석 ──', px + 30, py + 4);

    // Graph area
    const gx   = px + 10;
    const gy   = py + 17;
    const gw   = 200;
    const gh   = 35;
    const baseY = gy + gh / 2;

    // Max amplitude for scaling (~1.3 m M2+S2)
    const maxAmp = 1.3;
    const scale  = (gh / 2 - 2) / maxAmp;

    // Pre-compute levels
    const levels: number[] = [];
    for (let xi = 0; xi < gw; xi++) {
      const t = (xi / gw) * 24 * 3600;
      levels.push(hudWaterLevel(t));
    }

    // Draw tide curve
    ctx.beginPath();
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth   = 1.5;
    for (let xi = 0; xi < gw; xi++) {
      const screenX = gx + xi;
      const screenY = baseY - levels[xi] * scale;
      if (xi === 0) ctx.moveTo(screenX, screenY);
      else          ctx.lineTo(screenX, screenY);
    }
    ctx.stroke();

    // Horizontal axis line
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth   = 0.5;
    ctx.beginPath();
    ctx.moveTo(gx, baseY);
    ctx.lineTo(gx + gw, baseY);
    ctx.stroke();

    // Hour labels: 0, 6, 12, 18, 24
    ctx.font      = '8px monospace';
    ctx.fillStyle = 'rgba(180,180,180,0.8)';
    ctx.textBaseline = 'top';
    for (const h of [0, 6, 12, 18, 24]) {
      const lx = gx + (h / 24) * gw;
      ctx.fillText(String(h), lx - 3, gy + gh + 1);
      // Tick mark
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth   = 0.5;
      ctx.beginPath();
      ctx.moveTo(lx, gy);
      ctx.lineTo(lx, gy + gh);
      ctx.stroke();
    }

    // High/low tide labels
    let hiTime = -1, loTime = -1;
    let hiLvl  = -Infinity, loLvl = Infinity;
    for (let xi = 1; xi < gw - 1; xi++) {
      if (levels[xi] > levels[xi - 1] && levels[xi] > levels[xi + 1] && levels[xi] > hiLvl) {
        hiLvl  = levels[xi];
        hiTime = xi;
      }
      if (levels[xi] < levels[xi - 1] && levels[xi] < levels[xi + 1] && levels[xi] < loLvl) {
        loLvl  = levels[xi];
        loTime = xi;
      }
    }
    ctx.font      = '8px monospace';
    ctx.fillStyle = '#ff9980';
    if (hiTime >= 0) {
      const hiH = Math.round((hiTime / gw) * 24);
      ctx.fillText(`▲${pad2(hiH)}h`, gx + hiTime - 8, gy - 1);
    }
    ctx.fillStyle = '#80b4ff';
    if (loTime >= 0) {
      const loH = Math.round((loTime / gw) * 24);
      ctx.fillText(`▼${pad2(loH)}h`, gx + loTime - 8, gy + gh - 8);
    }

    // Current-time red line
    const currentH  = simTime.hour + simTime.minute / 60;
    const currentX  = gx + (currentH / 24) * gw;
    ctx.strokeStyle = 'rgba(255,60,60,0.9)';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(currentX, gy);
    ctx.lineTo(currentX, gy + gh);
    ctx.stroke();
  }

  // ── Bottom-center speed control (160 × 25 px) ──────────────────────────────
  private drawSpeedControl(
    ctx: CanvasRenderingContext2D,
    speed: SpeedMultiplier,
  ): void {
    const CANVAS_HEIGHT_REF = 500;
    const pw  = 160;
    const ph  = 25;
    const px  = (CANVAS_WIDTH - pw) / 2;
    const py  = CANVAS_HEIGHT_REF - ph - 8;

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();

    const items: Array<{ label: string; value: SpeedMultiplier | null }> = [
      { label: '×0.1', value: 0.1 },
      { label: '×1',   value: 1 },
      { label: '×10',  value: 10 },
      { label: '×100', value: 100 },
    ];

    ctx.font = '10px monospace';
    ctx.textBaseline = 'middle';

    const cellW = pw / items.length;
    items.forEach((item, i) => {
      const cx = px + i * cellW + cellW / 2;
      const cy = py + ph / 2;

      const isActive = item.value !== null && item.value === speed;
      if (isActive) {
        ctx.fillStyle = 'rgba(79,195,247,0.3)';
        ctx.fillRect(px + i * cellW + 1, py + 1, cellW - 2, ph - 2);
      }

      ctx.fillStyle = isActive ? '#4fc3f7' : 'rgba(200,200,200,0.7)';
      ctx.textAlign = 'center';
      ctx.fillText(item.label, cx, cy);
    });

    ctx.textAlign = 'left'; // reset
  }

  // ── Compass rose (NSWE labels at sea edges) ─────────────────────────────────
  private drawCompass(ctx: CanvasRenderingContext2D, yaw: number): void {
    ctx.save();
    ctx.font = 'bold 11px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    // The world has rock (E) on the right, open sea (W) on the left.
    // Fisherman faces north (toward the horizon).
    // yaw shifts the view: positive yaw = looking right (east).
    // Label positions: edges of the sea band, shifted by yaw.
    const CANVAS_H = 500; // CANVAS_HEIGHT
    const cx = CANVAS_WIDTH / 2;
    const midSeaY = CANVAS_H * 0.55; // approximate mid-sea

    // Yaw offset for label positions (invert: looking right shifts labels left)
    const yawPx = -(yaw / 45) * (CANVAS_WIDTH * 0.35);

    const labels: Array<{ label: string; x: number; y: number; col: string }> = [
      { label: 'N', x: cx + yawPx,               y: CANVAS_H * 0.22, col: '#ff6060' }, // north = far horizon
      { label: 'S', x: cx + yawPx,               y: CANVAS_H * 0.82, col: '#c0c0c0' }, // south = near fisherman
      { label: 'W', x: 18 + yawPx + cx - cx,     y: midSeaY,         col: '#c0c0c0' }, // west = left (open sea)
      { label: 'E', x: CANVAS_WIDTH - 18 + yawPx, y: midSeaY,         col: '#c0c0c0' }, // east = right (rock side)
    ];

    for (const l of labels) {
      // Skip if off-screen
      if (l.x < 5 || l.x > CANVAS_WIDTH - 5) continue;

      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = l.col;
      ctx.fillText(l.label, l.x, l.y);
    }

    ctx.restore();
  }

  // ── Top-right camera yaw indicator ──────────────────────────────────────────
  private drawCameraYaw(ctx: CanvasRenderingContext2D, yaw: number): void {
    const dir = yaw > 0 ? '→' : '←';
    const text = `${dir} ${Math.abs(yaw).toFixed(0)}°`;
    ctx.font = '10px monospace';
    const tw = ctx.measureText(text).width;
    const ph = 20;
    const pw = tw + 16;
    const px = CANVAS_WIDTH - pw - 8;
    const py = 34;

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();

    ctx.fillStyle = '#c0d8f0';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, px + 8, py + ph / 2);
  }

  // ── Top-right cross-section badge ───────────────────────────────────────────
  private drawCrossSectionBadge(ctx: CanvasRenderingContext2D): void {
    const text = '📐 CROSS-SECTION';
    ctx.font = '11px monospace';
    const tw = ctx.measureText(text).width;
    const ph = 20;
    const pw = tw + 16;
    const px = CANVAS_WIDTH - pw - 8;
    const py = 8;

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();

    ctx.fillStyle = '#80c0ff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, px + 8, py + ph / 2);
  }

  // ── Top-right omniscient badge ───────────────────────────────────────────────
  private drawOmniscientBadge(ctx: CanvasRenderingContext2D): void {
    const text = '🔬 OMNISCIENCE MODE';
    ctx.font = '11px monospace';
    const tw  = ctx.measureText(text).width;
    const ph  = 20;
    const pw  = tw + 16;
    const px  = CANVAS_WIDTH - pw - 8;
    const py  = 8;

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();

    ctx.fillStyle  = '#b0ff80';
    ctx.textBaseline = 'middle';
    ctx.textAlign    = 'left';
    ctx.fillText(text, px + 8, py + ph / 2);
  }
}
