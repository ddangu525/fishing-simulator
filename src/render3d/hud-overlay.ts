import type {
  SimTime,
  WeatherState,
  TidalInfo,
  SpeedMultiplier,
  ViewMode,
} from '../core/types';
import { WeatherClass } from '../core/types';
import { LOCATIONS } from '../data/locations';

/**
 * HUDOverlay — HTML-based heads-up display for the 3D fishing simulator.
 *
 * All elements are created with createElement (no innerHTML).
 * Korean labels for weather, tidal state, etc.
 */

// Speed options
const SPEED_OPTIONS: SpeedMultiplier[] = [0.1, 1, 10, 100];

// Weather icon mapping
function weatherIcon(wc: WeatherClass): string {
  switch (wc) {
    case WeatherClass.Clear:   return '\u2600\uFE0F';   // ☀️
    case WeatherClass.Cloudy:  return '\u26C5';          // ⛅
    case WeatherClass.Rainy:   return '\uD83C\uDF27';    // 🌧
    case WeatherClass.Storm:   return '\u26C8';           // ⛈
    case WeatherClass.Typhoon: return '\uD83C\uDF00';     // 🌀
    default: return '?';
  }
}

// Weather class Korean label
function weatherLabel(wc: WeatherClass): string {
  switch (wc) {
    case WeatherClass.Clear:   return '맑음';
    case WeatherClass.Cloudy:  return '흐림';
    case WeatherClass.Rainy:   return '비';
    case WeatherClass.Storm:   return '폭풍';
    case WeatherClass.Typhoon: return '태풍';
    default: return wc;
  }
}

// Compass direction from degrees
function compassDir(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export interface LegendEntry {
  color: number;
  nameKo: string;
  count: number;
}

export class HUDOverlay {

  // Top-left info panel
  private infoPanel: HTMLElement;
  private weatherLine: HTMLElement;
  private windLine: HTMLElement;
  private waveLine: HTMLElement;
  private waterLine: HTMLElement;
  private lunarLine: HTMLElement;
  private multtaeLine: HTMLElement;
  private timeLine: HTMLElement;

  // Top-right mode badge
  private modeBadge: HTMLElement;

  // Bottom-left species legend (omniscient mode only)
  private legendPanel: HTMLElement;

  // Bottom-center speed bar
  private speedBar: HTMLElement;
  private speedButtons: HTMLElement[] = [];
  private pausedLabel: HTMLElement;

  // Top-center location selector
  private locationBar: HTMLElement;

  // Bottom-right keyboard help
  private helpPanel: HTMLElement;

  // Callbacks
  private onSpeedChange: ((speed: SpeedMultiplier) => void) | null = null;
  private onLocationChange: ((locationId: string) => void) | null = null;

  constructor(container: HTMLElement) {
    // --- Top-left info panel ---
    this.infoPanel = this.createPanel();
    Object.assign(this.infoPanel.style, {
      position: 'absolute',
      top: '8px',
      left: '8px',
      padding: '8px 10px',
      minWidth: '200px',
    });

    this.weatherLine = this.createLine();
    this.windLine = this.createLine();
    this.waveLine = this.createLine();
    this.waterLine = this.createLine();
    this.lunarLine = this.createLine();
    this.multtaeLine = this.createLine();
    this.timeLine = this.createLine();
    this.timeLine.style.color = '#ffee88';

    this.infoPanel.appendChild(this.weatherLine);
    this.infoPanel.appendChild(this.windLine);
    this.infoPanel.appendChild(this.waveLine);
    this.infoPanel.appendChild(this.waterLine);
    this.infoPanel.appendChild(this.lunarLine);
    this.infoPanel.appendChild(this.multtaeLine);
    this.infoPanel.appendChild(this.timeLine);
    container.appendChild(this.infoPanel);

    // --- Top-center location selector ---
    this.locationBar = this.createPanel();
    Object.assign(this.locationBar.style, {
      position: 'absolute',
      top: '40px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '3px 6px',
      display: 'flex',
      gap: '0px',
      alignItems: 'center',
    });
    for (const loc of LOCATIONS) {
      const btn = document.createElement('span');
      btn.dataset.locationId = loc.id;
      btn.title = loc.description;
      btn.style.cssText = `
        padding: 2px 6px;
        font: 9px monospace;
        color: rgba(200,200,200,0.7);
        cursor: pointer;
        border-radius: 3px;
        transition: color 0.15s;
        pointer-events: auto;
        white-space: nowrap;
      `;
      btn.textContent = loc.nameKo;
      btn.addEventListener('click', () => {
        if (this.onLocationChange) this.onLocationChange(loc.id);
      });
      this.locationBar.appendChild(btn);
    }
    container.appendChild(this.locationBar);

    // --- Top-right mode badge ---
    this.modeBadge = this.createPanel();
    Object.assign(this.modeBadge.style, {
      position: 'absolute',
      top: '8px',
      right: '8px',
      padding: '4px 12px',
      color: '#ff4444',
      fontWeight: 'bold',
      fontSize: '11px',
      display: 'none',
    });
    container.appendChild(this.modeBadge);

    // --- Bottom-center speed bar ---
    this.speedBar = this.createPanel();
    Object.assign(this.speedBar.style, {
      position: 'absolute',
      bottom: '8px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '4px 8px',
      display: 'flex',
      gap: '0px',
      alignItems: 'center',
    });

    for (const speed of SPEED_OPTIONS) {
      const btn = document.createElement('span');
      btn.style.cssText = `
        padding: 2px 8px;
        font: 10px monospace;
        color: rgba(200,200,200,0.7);
        cursor: pointer;
        border-radius: 3px;
        transition: color 0.15s;
        pointer-events: auto;
      `;
      btn.textContent = `\u00D7${speed}`;
      btn.addEventListener('click', () => {
        if (this.onSpeedChange) this.onSpeedChange(speed);
      });
      this.speedButtons.push(btn);
      this.speedBar.appendChild(btn);
    }

    this.pausedLabel = document.createElement('span');
    this.pausedLabel.style.cssText = `
      padding: 2px 8px;
      font: bold 10px monospace;
      color: #ff6666;
      display: none;
      margin-left: 8px;
    `;
    this.pausedLabel.textContent = 'PAUSED';
    this.speedBar.appendChild(this.pausedLabel);

    container.appendChild(this.speedBar);

    // --- Bottom-right keyboard help ---
    this.helpPanel = this.createPanel();
    Object.assign(this.helpPanel.style, {
      position: 'absolute',
      right: '8px',
      bottom: '8px',
      padding: '6px 8px',
      fontSize: '9px',
      lineHeight: '14px',
      color: 'rgba(200,200,200,0.5)',
    });
    const keys = [
      ['1-4', '속도'],
      ['Space', '일시정지'],
      ['Tab', '투시 모드'],
      ['L', '랜턴 (밝기 조절)'],
      ['R', '카메라 리셋'],
      ['드래그', '카메라 회전'],
      ['우클릭 드래그', '카메라 이동'],
      ['스크롤', '줌'],
    ];
    for (const [key, desc] of keys) {
      const row = document.createElement('div');
      row.style.cssText = 'white-space:nowrap;';
      const k = document.createElement('span');
      k.textContent = key;
      k.style.cssText = 'color:rgba(255,238,68,0.6);margin-right:4px;';
      const d = document.createElement('span');
      d.textContent = desc;
      row.appendChild(k);
      row.appendChild(d);
      this.helpPanel.appendChild(row);
    }
    container.appendChild(this.helpPanel);

    // --- Bottom-left species legend (omniscient mode) ---
    this.legendPanel = this.createPanel();
    Object.assign(this.legendPanel.style, {
      position: 'absolute',
      left: '8px',
      bottom: '100px',
      padding: '6px 8px',
      display: 'none',
      maxHeight: '260px',
      overflowY: 'auto',
    });
    container.appendChild(this.legendPanel);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Register callback for when user clicks a speed button. */
  setSpeedChangeCallback(cb: (speed: SpeedMultiplier) => void): void {
    this.onSpeedChange = cb;
  }

  /** Register callback for when user clicks a location button. */
  setLocationChangeCallback(cb: (locationId: string) => void): void {
    this.onLocationChange = cb;
  }

  /** Highlight the active location in the location bar. */
  setActiveLocation(locationId: string): void {
    for (const child of Array.from(this.locationBar.children)) {
      const el = child as HTMLElement;
      const isActive = el.dataset.locationId === locationId;
      el.style.color = isActive ? '#ffee44' : 'rgba(200,200,200,0.7)';
      el.style.background = isActive ? 'rgba(255,238,68,0.15)' : 'transparent';
    }
  }

  update(
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    speed: SpeedMultiplier,
    viewMode: ViewMode,
    paused: boolean,
  ): void {
    // --- Info panel ---
    // Weather + temp
    const icon = weatherIcon(weather.weatherClass);
    const label = weatherLabel(weather.weatherClass);
    const tempStr = weather.temperature.toFixed(1);
    this.weatherLine.textContent = `${icon} ${label}  ${tempStr}\u00B0C`;

    // Wind
    const windDir = compassDir(weather.windDirection);
    const windSpd = weather.windSpeed.toFixed(1);
    this.windLine.textContent = `\uD83D\uDCA8 ${windDir}  ${windSpd} m/s`;

    // Wave height
    this.waveLine.textContent = `\uD83C\uDF0A \uD30C\uACE0 ${weather.waveHeight.toFixed(1)} m`;

    // Water level + tide direction
    const lvl = tidal.waterLevel.toFixed(2);
    const dirLabel = tidal.direction === 'rising' ? '\uBC00\uBB3C\u2191' : '\uC36C\uBB3C\u2193';
    this.waterLine.textContent = `\uD83D\uDCCF \uC218\uC704 ${lvl} m  ${dirLabel}`;
    this.waterLine.style.color = '#66ddff';

    // Lunar date
    const lunarStr = `${simTime.lunarMonth}\uC6D4 ${simTime.lunarDay}\uC77C`;
    this.lunarLine.textContent = `\uD83C\uDF19 \uC74C\uB825 ${lunarStr}`;

    // Multtae
    const multtaeLabel = tidal.isSari
      ? '\uC0AC\uB9AC'
      : tidal.isJogeum
        ? '\uC870\uAE08'
        : '';
    const multtaeStr = multtaeLabel
      ? `${tidal.multtae}\uBB3C (\u0028${multtaeLabel}\u0029)`
      : `${tidal.multtae}\uBB3C`;
    this.multtaeLine.textContent = `\uD83D\uDD04 \uBB3C\uB54C ${multtaeStr}`;

    // Time + date
    const timeStr = `${pad2(simTime.hour)}:${pad2(simTime.minute)}`;
    const dateStr = `${simTime.year}-${pad2(simTime.month)}-${pad2(simTime.day)}`;
    this.timeLine.textContent = `${timeStr}  ${dateStr}`;

    // --- Mode badge ---
    if (viewMode === 'omniscient') {
      this.modeBadge.style.display = 'block';
      this.modeBadge.textContent = 'OMNISCIENT MODE';
    } else {
      this.modeBadge.style.display = 'none';
    }

    // --- Speed bar ---
    for (let i = 0; i < SPEED_OPTIONS.length; i++) {
      const isActive = SPEED_OPTIONS[i] === speed;
      this.speedButtons[i].style.color = isActive ? '#ffee44' : 'rgba(200,200,200,0.7)';
      this.speedButtons[i].style.background = isActive ? 'rgba(255,238,68,0.15)' : 'transparent';
    }

    // Paused indicator
    this.pausedLabel.style.display = paused ? 'inline' : 'none';
  }

  /** Update the species legend panel (only visible in omniscient mode). */
  updateLegend(entries: LegendEntry[], viewMode: ViewMode): void {
    if (viewMode !== 'omniscient') {
      this.legendPanel.style.display = 'none';
      return;
    }
    this.legendPanel.style.display = 'block';
    // Clear existing children
    while (this.legendPanel.firstChild) {
      this.legendPanel.removeChild(this.legendPanel.firstChild);
    }
    for (const entry of entries) {
      if (entry.count === 0) continue;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:4px;padding:1px 0;white-space:nowrap;line-height:13px;';

      const dot = document.createElement('span');
      const hex = '#' + entry.color.toString(16).padStart(6, '0');
      dot.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:50%;background:${hex};flex-shrink:0;`;

      const label = document.createElement('span');
      label.textContent = `${entry.nameKo} (${entry.count})`;
      label.style.fontSize = '9px';

      row.appendChild(dot);
      row.appendChild(label);
      this.legendPanel.appendChild(row);
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private createPanel(): HTMLElement {
    const el = document.createElement('div');
    el.style.cssText = `
      background: rgba(0,0,0,0.55);
      border-radius: 8px;
      font: 10px monospace;
      color: #e0e0e0;
      pointer-events: none;
      z-index: 10;
    `;
    return el;
  }

  private createLine(): HTMLElement {
    const el = document.createElement('div');
    el.style.cssText = `
      padding: 1px 0;
      white-space: nowrap;
      line-height: 14px;
    `;
    return el;
  }
}
