import type {
  SimTime,
  WeatherState,
  TidalInfo,
  SpeedMultiplier,
  ViewMode,
} from '../core/types';
import { WeatherClass } from '../core/types';
import { LOCATIONS } from '../data/locations';
import type { FishForecast } from '../core/strategy';
import type { FishingState, CaughtFish } from '../core/fishing';
import type { SessionStatsData } from '../core/session-stats';
import { getSunTimes, getMoonTimes, formatHour } from '../core/astronomy';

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
  private coordLine: HTMLElement;
  private celestialLine: HTMLElement;
  private pressureLine: HTMLElement;
  private dataSourceLine: HTMLElement;
  private activeLocationId = '';

  // Inline time editor
  private timeSegments: HTMLElement[] = [];
  private activeSegment = -1;
  private editingTime = false;
  onTimeChange: ((date: Date) => void) | null = null;
  private currentSimTime: SimTime | null = null;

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

  // Right-side strategy panel (F key)
  private strategyPanel: HTMLElement;

  // Top-right session stats panel (I key)
  private statsPanel: HTMLElement;

  // Bottom-center fishing status panel
  private fishingPanel: HTMLElement;

  // Callbacks
  private onSpeedChange: ((speed: SpeedMultiplier) => void) | null = null;
  private onLocationChange: ((locationId: string) => void) | null = null;
  private onWeatherChange: ((wc: WeatherClass) => void) | null = null;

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
    this.weatherLine.style.cursor = 'pointer';
    this.weatherLine.style.pointerEvents = 'auto';
    this.weatherLine.title = '클릭하여 날씨 변경';
    const weatherClasses = [
      WeatherClass.Clear, WeatherClass.Cloudy, WeatherClass.Rainy,
      WeatherClass.Storm, WeatherClass.Typhoon,
    ];
    let weatherIdx = 0;
    this.weatherLine.addEventListener('click', (e) => {
      e.stopPropagation();
      weatherIdx = (weatherIdx + 1) % weatherClasses.length;
      if (this.onWeatherChange) this.onWeatherChange(weatherClasses[weatherIdx]);
    });
    this.windLine = this.createLine();
    this.waveLine = this.createLine();
    this.pressureLine = this.createLine();
    this.pressureLine.style.fontSize = '9px';
    this.waterLine = this.createLine();
    this.lunarLine = this.createLine();
    this.multtaeLine = this.createLine();
    this.timeLine = this.createLine();
    this.timeLine.style.color = '#ffee88';
    this.timeLine.style.pointerEvents = 'auto';
    this.timeLine.style.cursor = 'pointer';
    this.timeLine.style.userSelect = 'none';
    this.coordLine = this.createLine();
    this.coordLine.style.color = 'rgba(180,180,180,0.5)';
    this.coordLine.style.fontSize = '8px';
    this.celestialLine = this.createLine();
    this.celestialLine.style.color = 'rgba(180,180,180,0.5)';
    this.celestialLine.style.fontSize = '8px';
    this.dataSourceLine = this.createLine();
    this.dataSourceLine.style.fontSize = '8px';

    // Build inline time editor segments: YYYY . MM . DD   HH : MM
    this.timeSegments = [];
    this.timeLine.style.display = 'flex';
    this.timeLine.style.alignItems = 'center';
    this.timeLine.style.gap = '0px';
    this.timeLine.style.lineHeight = '14px';

    const separators = ['.', '.', '  ', ':', ''];

    for (let i = 0; i < 5; i++) {
      const seg = document.createElement('span');
      seg.dataset.segIndex = String(i);
      seg.style.cssText = `
        padding: 0 1px;
        cursor: pointer;
        border-radius: 2px;
        font: 10px monospace;
        color: #ffee88;
      `;
      seg.tabIndex = 0;
      seg.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectTimeSegment(i);
      });
      seg.addEventListener('focus', () => this.selectTimeSegment(i));
      seg.addEventListener('keydown', (e) => this.handleTimeKey(e));
      this.timeSegments.push(seg);
      this.timeLine.appendChild(seg);

      if (separators[i]) {
        const sep = document.createElement('span');
        sep.textContent = separators[i];
        sep.style.cssText = 'color:rgba(255,238,136,0.5);font:10px monospace;';
        this.timeLine.appendChild(sep);
      }
    }

    this.infoPanel.appendChild(this.weatherLine);
    this.infoPanel.appendChild(this.windLine);
    this.infoPanel.appendChild(this.waveLine);
    this.infoPanel.appendChild(this.pressureLine);
    this.infoPanel.appendChild(this.waterLine);
    this.infoPanel.appendChild(this.lunarLine);
    this.infoPanel.appendChild(this.multtaeLine);
    this.infoPanel.appendChild(this.timeLine);
    this.infoPanel.appendChild(this.coordLine);
    this.infoPanel.appendChild(this.celestialLine);
    this.infoPanel.appendChild(this.dataSourceLine);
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

    // --- Top-right session stats panel (I key toggle) ---
    this.statsPanel = this.createPanel();
    Object.assign(this.statsPanel.style, {
      position: 'absolute',
      top: '40px',
      right: '8px',
      padding: '8px',
      minWidth: '160px',
      display: 'none',
    });
    container.appendChild(this.statsPanel);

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
      ['1-4', '\uC18D\uB3C4'],
      ['Space', '\uC77C\uC2DC\uC815\uC9C0 / \uCC54\uC9C8 / \uB9B4\uB9C1'],
      ['C', '\uCE90\uC2A4\uD2B8'],
      ['Esc', '\uB09A\uC2DC \uCDE8\uC18C'],
      ['Tab', '\uD22C\uC2DC \uBAA8\uB4DC'],
      ['E', '\uC5B4\uC885 \uB3C4\uAC10'],
      ['F', '\uB09A\uC2DC \uC804\uB7B5'],
      ['I', '\uC138\uC158 \uD1B5\uACC4'],
      ['P', '\uC870\uD669 \uC608\uBCF4 (24h)'],
      ['L', '\uB79C\uD134 (\uBC1D\uAE30 \uC870\uC808)'],
      ['M', '\uC74C\uC18C\uAC70'],
      ['R', '\uCE74\uBA54\uB77C \uB9AC\uC14B'],
      ['\uB4DC\uB798\uADF8', '\uCE74\uBA54\uB77C \uD68C\uC804'],
      ['\uC6B0\uD074\uB9AD \uB4DC\uB798\uADF8', '\uCE74\uBA54\uB77C \uC774\uB3D9'],
      ['\uC2A4\uD06C\uB864', '\uC90C'],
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

    // --- Right-side strategy panel (F key toggle) ---
    this.strategyPanel = this.createPanel();
    Object.assign(this.strategyPanel.style, {
      position: 'absolute',
      right: '8px',
      top: '60px',
      display: 'none',
      maxHeight: '350px',
      overflowY: 'auto',
      padding: '8px',
      width: '200px',
    });
    container.appendChild(this.strategyPanel);

    // --- Bottom-center fishing status panel ---
    this.fishingPanel = this.createPanel();
    Object.assign(this.fishingPanel.style, {
      position: 'absolute',
      bottom: '50px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      padding: '8px 16px',
      minWidth: '220px',
      pointerEvents: 'none',
    });
    container.appendChild(this.fishingPanel);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Register callback for when user clicks a speed button. */
  // ---------------------------------------------------------------------------
  // Inline time editor
  // ---------------------------------------------------------------------------

  private selectTimeSegment(index: number): void {
    this.activeSegment = index;
    this.editingTime = true;
    // Highlight active segment
    for (let i = 0; i < this.timeSegments.length; i++) {
      this.timeSegments[i].style.background = i === index ? 'rgba(255,238,68,0.3)' : 'transparent';
      this.timeSegments[i].style.color = i === index ? '#ffffff' : '#ffee88';
    }
    this.timeSegments[index].focus();
  }

  private handleTimeKey(e: KeyboardEvent): void {
    if (this.activeSegment < 0 || !this.currentSimTime) return;
    const st = this.currentSimTime;

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.key === 'ArrowUp' ? 1 : -1;
      const d = new Date(st.timestamp);

      switch (this.activeSegment) {
        case 0: d.setFullYear(d.getFullYear() + delta); break;
        case 1: d.setMonth(d.getMonth() + delta); break;
        case 2: d.setDate(d.getDate() + delta); break;
        case 3: d.setHours(d.getHours() + delta); break;
        case 4: d.setMinutes(d.getMinutes() + delta); break;
      }

      // Immediately update display with new values
      this.timeSegments[0].textContent = String(d.getFullYear());
      this.timeSegments[1].textContent = pad2(d.getMonth() + 1);
      this.timeSegments[2].textContent = pad2(d.getDate());
      this.timeSegments[3].textContent = pad2(d.getHours());
      this.timeSegments[4].textContent = pad2(d.getMinutes());

      if (this.onTimeChange) this.onTimeChange(d);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (this.activeSegment > 0) this.selectTimeSegment(this.activeSegment - 1);
    } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
      e.preventDefault();
      if (this.activeSegment < 4) this.selectTimeSegment(this.activeSegment + 1);
    } else if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      this.deselectTime();
    }
  }

  private deselectTime(): void {
    if (!this.editingTime) return;
    this.editingTime = false;
    this.activeSegment = -1;
    for (const seg of this.timeSegments) {
      seg.style.background = 'transparent';
      seg.style.color = '#ffee88';
      seg.blur();
    }
  }

  /** Call from outside (e.g. canvas click) to dismiss time editor. */
  dismissTimeEditor(): void {
    this.deselectTime();
  }

  isEditingTime(): boolean { return this.editingTime; }

  // ---------------------------------------------------------------------------
  // Callbacks
  // ---------------------------------------------------------------------------

  setSpeedChangeCallback(cb: (speed: SpeedMultiplier) => void): void {
    this.onSpeedChange = cb;
  }

  setWeatherChangeCallback(cb: (wc: WeatherClass) => void): void {
    this.onWeatherChange = cb;
  }

  /** Register callback for when user clicks a location button. */
  setLocationChangeCallback(cb: (locationId: string) => void): void {
    this.onLocationChange = cb;
  }

  /** Update the data source indicator (KHOA live vs offline fallback). */
  setDataSource(source: 'khoa' | 'fallback', loading?: boolean): void {
    if (loading) {
      this.dataSourceLine.textContent = '⏳ 데이터 로딩 중...';
      this.dataSourceLine.style.color = 'rgba(255,238,68,0.7)';
    } else if (source === 'khoa') {
      this.dataSourceLine.textContent = '🟢 KHOA 실측';
      this.dataSourceLine.style.color = 'rgba(68,221,68,0.8)';
    } else {
      this.dataSourceLine.textContent = '⚪ 오프라인 모드';
      this.dataSourceLine.style.color = 'rgba(180,180,180,0.5)';
    }
  }

  /** Highlight the active location and update coordinates display. */
  setActiveLocation(locationId: string): void {
    this.activeLocationId = locationId;
    for (const child of Array.from(this.locationBar.children)) {
      const el = child as HTMLElement;
      const isActive = el.dataset.locationId === locationId;
      el.style.color = isActive ? '#ffee44' : 'rgba(200,200,200,0.7)';
      el.style.background = isActive ? 'rgba(255,238,68,0.15)' : 'transparent';
    }
    // Update coordinate display
    const loc = LOCATIONS.find(l => l.id === locationId);
    if (loc) {
      this.coordLine.textContent = `\uD83D\uDCCD ${loc.lat.toFixed(2)}\u00B0N ${loc.lng.toFixed(2)}\u00B0E`;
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
    const dirLabel = tidal.direction === 'rising' ? '밀물↑' : '썰물↓';
    this.waterLine.textContent = `\uD83D\uDCCF \uC218\uC704 ${lvl} m  ${dirLabel}`;
    this.waterLine.style.color = '#66ddff';

    // Lunar date
    const lunarStr = `${simTime.lunarMonth}\uC6D4 ${simTime.lunarDay}\uC77C`;
    this.lunarLine.textContent = `\uD83C\uDF19 \uC74C\uB825 ${lunarStr}`;

    // Multtae — color-coded: sari(red), jogeum(blue), normal(white)
    if (tidal.isSari) {
      this.multtaeLine.textContent = `\uD83D\uDD34 \uBB3C\uB54C ${tidal.multtae}\uBB3C (\uC0AC\uB9AC)`;
      this.multtaeLine.style.color = '#ff6666';
    } else if (tidal.isJogeum) {
      this.multtaeLine.textContent = `\uD83D\uDD35 \uBB3C\uB54C ${tidal.multtae}\uBB3C (\uC870\uAE08)`;
      this.multtaeLine.style.color = '#6699ff';
    } else {
      this.multtaeLine.textContent = `\uD83D\uDD04 \uBB3C\uB54C ${tidal.multtae}\uBB3C`;
      this.multtaeLine.style.color = '#e0e0e0';
    }

    // Time + date — always update segments to reflect current sim time
    this.currentSimTime = simTime;
    this.timeSegments[0].textContent = String(simTime.year);
    this.timeSegments[1].textContent = pad2(simTime.month);
    this.timeSegments[2].textContent = pad2(simTime.day);
    this.timeSegments[3].textContent = pad2(simTime.hour);
    this.timeSegments[4].textContent = pad2(simTime.minute);

    // Celestial rise/set times
    if (this.activeLocationId) {
      const loc = LOCATIONS.find(l => l.id === this.activeLocationId);
      if (loc) {
        const simDate = new Date(simTime.timestamp);
        const sun = getSunTimes(simDate, loc.lat, loc.lng);
        const moon = getMoonTimes(simDate, simTime.moonPhase, loc.lat, loc.lng);
        this.celestialLine.textContent =
          `\u2600 ${formatHour(sun.rise)}-${formatHour(sun.set)}  ` +
          `\uD83C\uDF19 ${formatHour(moon.rise)}-${formatHour(moon.set)}`;
      }
    }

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

  /** Update the pressure trend indicator (arrow + color). */
  updatePressureTrend(delta24h: number): void {
    // Determine trend direction and color
    let arrow: string;
    let color: string;
    if (delta24h < -2) {
      arrow = '\u2193'; // ↓ dropping fast
      color = '#44dd44'; // green — good fishing
    } else if (delta24h < -0.5) {
      arrow = '\u2198'; // ↘ dropping
      color = '#88cc88';
    } else if (delta24h > 2) {
      arrow = '\u2191'; // ↑ rising fast
      color = '#dd4444'; // red — poor fishing
    } else if (delta24h > 0.5) {
      arrow = '\u2197'; // ↗ rising
      color = '#cc8888';
    } else {
      arrow = '\u2192'; // → stable
      color = '#aaaaaa';
    }
    const sign = delta24h >= 0 ? '+' : '';
    this.pressureLine.textContent = `\u{1F4CA} \uAE30\uC555 ${arrow} ${sign}${delta24h.toFixed(1)} hPa/24h`;
    this.pressureLine.style.color = color;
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

  /** Update the strategy panel (toggled by F key). */
  updateStrategy(forecasts: FishForecast[], visible: boolean): void {
    if (!visible) {
      this.strategyPanel.style.display = 'none';
      return;
    }
    // Clear children
    while (this.strategyPanel.firstChild) {
      this.strategyPanel.removeChild(this.strategyPanel.firstChild);
    }
    this.strategyPanel.style.display = 'block';

    // Title
    const title = document.createElement('div');
    title.textContent = '🎣 낚시 전략';
    title.style.cssText = 'font-weight:bold;font-size:11px;color:#ffee88;margin-bottom:6px;white-space:nowrap;';
    this.strategyPanel.appendChild(title);

    // Show top 10 with score > 0
    const top = forecasts.filter(f => f.score > 0).slice(0, 10);
    for (const forecast of top) {
      const row = document.createElement('div');
      row.style.cssText = 'padding:2px 0;border-bottom:1px solid rgba(255,255,255,0.08);';

      // Star rating (5 stars based on score/20)
      const starCount = Math.round(forecast.score / 20);
      const stars = '★'.repeat(starCount) + '☆'.repeat(5 - starCount);
      const starSpan = document.createElement('span');
      starSpan.textContent = stars;
      starSpan.style.cssText = 'color:#ffcc44;font-size:9px;letter-spacing:1px;';

      // Name + score
      const nameLine = document.createElement('div');
      nameLine.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = forecast.nameKo;
      nameSpan.style.cssText = 'font-size:10px;color:#e0e0e0;';
      const scoreSpan = document.createElement('span');
      scoreSpan.textContent = String(forecast.score);
      scoreSpan.style.cssText = 'font-size:10px;color:#88ddff;margin-left:4px;';
      nameLine.appendChild(nameSpan);
      nameLine.appendChild(scoreSpan);

      // Factors
      const factorsSpan = document.createElement('div');
      factorsSpan.textContent = forecast.factors.join(' · ');
      factorsSpan.style.cssText = 'font-size:8px;color:rgba(200,200,200,0.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';

      row.appendChild(starSpan);
      row.appendChild(nameLine);
      row.appendChild(factorsSpan);
      this.strategyPanel.appendChild(row);
    }
  }

  /** Update the fishing status panel. */
  updateFishing(state: FishingState, tension: number, progress: number, timer: number, caught: CaughtFish | null): void {
    if (state === 'idle') {
      this.fishingPanel.style.display = 'none';
      return;
    }
    this.fishingPanel.style.display = 'block';
    while (this.fishingPanel.firstChild) this.fishingPanel.removeChild(this.fishingPanel.firstChild);

    const line = (text: string, color = '#e0e0e0') => {
      const el = document.createElement('div');
      el.textContent = text;
      el.style.cssText = `color:${color};text-align:center;padding:2px 0;`;
      this.fishingPanel.appendChild(el);
    };

    switch (state) {
      case 'casting': line('\uCE90\uC2A4\uD305...'); break;
      case 'waiting': line(`\uC785\uC9C8 \uB300\uAE30 \uC911... ${Math.floor(timer)}\uCD08`); break;
      case 'nibble':
        line('\uD83D\uDD34 \uC785\uC9C8!! Space\uB85C \uCC54\uC9C8!', '#ff4444');
        // Blinking effect
        this.fishingPanel.style.background = Math.floor(Date.now() / 200) % 2 ? 'rgba(200,0,0,0.4)' : 'rgba(0,0,0,0.55)';
        return; // skip default bg
      case 'hooked': line('\uAC78\uB838\uB2E4!', '#ffaa44'); break;
      case 'fighting': {
        line('\uD83C\uDFA3 \uD30C\uC774\uD305!', '#ffee44');
        // Tension bar
        const tensionBar = document.createElement('div');
        tensionBar.style.cssText = 'width:200px;height:8px;background:rgba(255,255,255,0.2);border-radius:4px;margin:4px auto;overflow:hidden;';
        const tensionFill = document.createElement('div');
        const tensionColor = tension > 0.8 ? '#ff4444' : tension > 0.6 ? '#ffaa44' : '#44dd44';
        tensionFill.style.cssText = `width:${tension*100}%;height:100%;background:${tensionColor};border-radius:4px;transition:width 0.1s;`;
        tensionBar.appendChild(tensionFill);
        this.fishingPanel.appendChild(tensionBar);
        line(`\uC7A5\uB825: ${Math.round(tension*100)}%`, tension > 0.8 ? '#ff4444' : '#aaaaaa');
        // Progress bar
        const progBar = document.createElement('div');
        progBar.style.cssText = 'width:200px;height:8px;background:rgba(255,255,255,0.2);border-radius:4px;margin:4px auto;overflow:hidden;';
        const progFill = document.createElement('div');
        progFill.style.cssText = `width:${progress*100}%;height:100%;background:#44aaff;border-radius:4px;transition:width 0.1s;`;
        progBar.appendChild(progFill);
        this.fishingPanel.appendChild(progBar);
        line(`\uC9C4\uD589: ${Math.round(progress*100)}%`);
        line('Space \uD640\uB4DC: \uB9B4\uB9C1 | \uB193\uAE30: \uC904 \uD480\uAE30', 'rgba(200,200,200,0.5)');
        break;
      }
      case 'landing': line('\uB79C\uB529 \uC911...', '#44dd44'); break;
      case 'caught':
        if (caught) {
          line('\uD83C\uDF89 \uC7A1\uC558\uB2E4!', '#ffee44');
          line(`${caught.nameKo}`, '#ffffff');
          line(`${caught.length}cm / ${caught.weight}kg`, '#aaddff');
        }
        break;
      case 'escaped': line('\uB193\uCCE4\uC2B5\uB2C8\uB2E4...', '#ff6666'); break;
    }
    this.fishingPanel.style.background = 'rgba(0,0,0,0.55)';
  }

  /** Update the session stats panel (toggled by I key). */
  updateStats(stats: SessionStatsData, hitRate: number, visible: boolean): void {
    if (!visible) {
      this.statsPanel.style.display = 'none';
      return;
    }
    this.statsPanel.style.display = 'block';
    while (this.statsPanel.firstChild) this.statsPanel.removeChild(this.statsPanel.firstChild);

    const line = (text: string, color = '#e0e0e0') => {
      const el = document.createElement('div');
      el.textContent = text;
      el.style.cssText = `padding:1px 0;white-space:nowrap;line-height:14px;color:${color};`;
      this.statsPanel.appendChild(el);
    };

    line('\uD83C\uDFA3 \uC138\uC158 \uD1B5\uACC4', '#ffee44');
    line(`\uCE90\uC2A4\uD2B8: ${stats.castCount}\uD68C`);
    line(`\uC785\uC9C8: ${stats.biteCount}\uD68C`);
    line(`\uC7A1\uC74C: ${stats.catchCount}\uB9C8\uB9AC (${stats.totalWeight}kg)`);
    line(`\uB193\uCE68: ${stats.escapeCount}\uD68C`);
    line(`\uC801\uC911\uB960: ${hitRate}%`, hitRate > 30 ? '#44dd44' : '#aaaaaa');
    if (stats.biggestFish) {
      line(`\uCD5C\uB300\uC5B4: ${stats.biggestFish.nameKo} ${stats.biggestFish.length}cm`, '#44aaff');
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
