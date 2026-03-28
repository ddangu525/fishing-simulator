import type { TidalProvider } from '../core/tidal';
import type { WeatherState } from '../core/types';
import { createSimTime } from '../core/lunar';
import { getSunTimes, formatHour } from '../core/astronomy';
import { StrategyAnalyzer } from '../core/strategy';

export interface CompareData {
  date: Date;
  multtae: number;
  isSari: boolean;
  isJogeum: boolean;
  waterTemp: number;
  sunrise: number;
  sunset: number;
  topSpecies: { name: string; score: number }[];
}

/**
 * DateCompare — side-by-side comparison panel for two fishing dates.
 *
 * Shows multtae, tides, water temperature, sunrise/sunset, and top species
 * with better values highlighted in green.
 */
export class DateCompare {
  private panel: HTMLElement;
  private visible = false;
  private inputA: HTMLInputElement;
  private inputB: HTMLInputElement;
  private tableBody: HTMLElement;
  private onDateChange: (() => void) | null = null;

  constructor(container: HTMLElement) {
    this.panel = document.createElement('div');
    this.panel.className = 'date-compare-panel';
    this.panel.style.cssText = `
      position: absolute;
      top: 60px;
      right: 16px;
      width: 420px;
      max-height: calc(100vh - 120px);
      overflow-y: auto;
      background: rgba(10, 15, 25, 0.92);
      border: 1px solid rgba(100, 160, 255, 0.3);
      border-radius: 12px;
      color: #e0e8f0;
      font-family: "Pretendard", "Noto Sans KR", monospace, sans-serif;
      font-size: 13px;
      padding: 16px;
      display: none;
      z-index: 100;
      backdrop-filter: blur(8px);
      box-shadow: 0 4px 24px rgba(0, 0, 0, 0.5);
    `;

    // Header
    const header = document.createElement('div');
    header.style.cssText = 'font-size: 15px; font-weight: 700; margin-bottom: 12px; color: #90c0ff;';
    header.textContent = '\u{1F4C5} \uB0A0\uC9DC \uBE44\uAD50';
    this.panel.appendChild(header);

    // Date inputs row
    const inputRow = document.createElement('div');
    inputRow.style.cssText = 'display: flex; gap: 8px; margin-bottom: 14px;';

    this.inputA = this.createDateInput('A');
    this.inputB = this.createDateInput('B');

    const labelA = this.createLabel('A', this.inputA);
    const labelB = this.createLabel('B', this.inputB);

    inputRow.appendChild(labelA);
    inputRow.appendChild(labelB);
    this.panel.appendChild(inputRow);

    // Comparison table
    const table = document.createElement('table');
    table.style.cssText = 'width: 100%; border-collapse: collapse;';

    // Table header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.style.borderBottom = '1px solid rgba(100,160,255,0.2)';

    const thLabel = document.createElement('th');
    thLabel.style.cssText = 'text-align: left; padding: 6px 4px; color: #7090b0; font-weight: 500;';
    thLabel.textContent = '\uD56D\uBAA9';

    const thA = document.createElement('th');
    thA.style.cssText = 'text-align: center; padding: 6px 4px; color: #60a0e0; font-weight: 600;';
    thA.textContent = 'A';

    const thB = document.createElement('th');
    thB.style.cssText = 'text-align: center; padding: 6px 4px; color: #e0a060; font-weight: 600;';
    thB.textContent = 'B';

    headerRow.appendChild(thLabel);
    headerRow.appendChild(thA);
    headerRow.appendChild(thB);
    thead.appendChild(headerRow);
    table.appendChild(thead);

    this.tableBody = document.createElement('tbody');
    table.appendChild(this.tableBody);
    this.panel.appendChild(table);

    // Key hint
    const hint = document.createElement('div');
    hint.style.cssText = 'margin-top: 10px; font-size: 11px; color: #506070; text-align: center;';
    hint.textContent = 'K \uD0A4\uB85C \uD1A0\uAE00 | \uB0A0\uC9DC \uBCC0\uACBD \uC2DC \uC790\uB3D9 \uAC31\uC2E0';
    this.panel.appendChild(hint);

    container.appendChild(this.panel);

    // Listeners
    this.inputA.addEventListener('change', () => this.onDateChange?.());
    this.inputB.addEventListener('change', () => this.onDateChange?.());
  }

  private createDateInput(label: string): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'date';
    input.style.cssText = `
      flex: 1;
      background: rgba(20, 30, 50, 0.8);
      border: 1px solid rgba(100, 160, 255, 0.25);
      border-radius: 6px;
      color: #c0d0e0;
      font-size: 12px;
      padding: 5px 8px;
      outline: none;
      font-family: inherit;
    `;
    input.title = `\uB0A0\uC9DC ${label}`;
    return input;
  }

  private createLabel(text: string, input: HTMLInputElement): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'flex: 1; display: flex; flex-direction: column; gap: 4px;';

    const lbl = document.createElement('span');
    lbl.style.cssText = `font-size: 11px; font-weight: 600; color: ${text === 'A' ? '#60a0e0' : '#e0a060'};`;
    lbl.textContent = `\uB0A0\uC9DC ${text}`;

    wrapper.appendChild(lbl);
    wrapper.appendChild(input);
    return wrapper;
  }

  /** Set a callback invoked when either date input changes. */
  setDateChangeCallback(cb: () => void): void {
    this.onDateChange = cb;
  }

  /** Get the selected date A. */
  getDateA(): Date | null {
    return this.inputA.value ? new Date(this.inputA.value + 'T06:00') : null;
  }

  /** Get the selected date B. */
  getDateB(): Date | null {
    return this.inputB.value ? new Date(this.inputB.value + 'T06:00') : null;
  }

  /** Set date A input value programmatically. */
  setDateA(date: Date): void {
    this.inputA.value = formatDateInput(date);
  }

  /** Set date B input value programmatically. */
  setDateB(date: Date): void {
    this.inputB.value = formatDateInput(date);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.panel.style.display = this.visible ? 'block' : 'none';
  }

  isVisible(): boolean {
    return this.visible;
  }

  update(dateA: CompareData, dateB: CompareData): void {
    // Clear existing rows
    while (this.tableBody.firstChild) {
      this.tableBody.removeChild(this.tableBody.firstChild);
    }

    const rows: { label: string; valA: string; valB: string; betterA: boolean; betterB: boolean }[] = [
      {
        label: '\uBB3C\uB54C',
        valA: `${dateA.multtae}\uBB3C`,
        valB: `${dateB.multtae}\uBB3C`,
        betterA: isBetterMulttae(dateA.multtae, dateB.multtae),
        betterB: isBetterMulttae(dateB.multtae, dateA.multtae),
      },
      {
        label: '\uC0AC\uB9AC/\uC870\uAE08',
        valA: dateA.isSari ? '\uC0AC\uB9AC' : dateA.isJogeum ? '\uC870\uAE08' : '-',
        valB: dateB.isSari ? '\uC0AC\uB9AC' : dateB.isJogeum ? '\uC870\uAE08' : '-',
        betterA: dateA.isSari && !dateB.isSari,
        betterB: dateB.isSari && !dateA.isSari,
      },
      {
        label: '\uC218\uC628',
        valA: `${dateA.waterTemp.toFixed(1)}\u00B0C`,
        valB: `${dateB.waterTemp.toFixed(1)}\u00B0C`,
        betterA: false,
        betterB: false,
      },
      {
        label: '\uC77C\uCD9C',
        valA: formatHour(dateA.sunrise),
        valB: formatHour(dateB.sunrise),
        betterA: dateA.sunrise < dateB.sunrise,
        betterB: dateB.sunrise < dateA.sunrise,
      },
      {
        label: '\uC77C\uBAB0',
        valA: formatHour(dateA.sunset),
        valB: formatHour(dateB.sunset),
        betterA: dateA.sunset > dateB.sunset,
        betterB: dateB.sunset > dateA.sunset,
      },
    ];

    // Add top 5 species comparison
    const maxSpecies = Math.max(dateA.topSpecies.length, dateB.topSpecies.length);
    for (let i = 0; i < Math.min(maxSpecies, 5); i++) {
      const spA = dateA.topSpecies[i];
      const spB = dateB.topSpecies[i];
      rows.push({
        label: `TOP ${i + 1}`,
        valA: spA ? `${spA.name} (${spA.score})` : '-',
        valB: spB ? `${spB.name} (${spB.score})` : '-',
        betterA: (spA?.score ?? 0) > (spB?.score ?? 0),
        betterB: (spB?.score ?? 0) > (spA?.score ?? 0),
      });
    }

    for (const row of rows) {
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid rgba(60, 80, 100, 0.3)';

      const tdLabel = document.createElement('td');
      tdLabel.style.cssText = 'padding: 5px 4px; color: #8098b0;';
      tdLabel.textContent = row.label;

      const tdA = document.createElement('td');
      tdA.style.cssText = `padding: 5px 4px; text-align: center; color: ${row.betterA ? '#60e080' : '#c0d0e0'}; font-weight: ${row.betterA ? '700' : '400'};`;
      tdA.textContent = row.valA;

      const tdB = document.createElement('td');
      tdB.style.cssText = `padding: 5px 4px; text-align: center; color: ${row.betterB ? '#60e080' : '#c0d0e0'}; font-weight: ${row.betterB ? '700' : '400'};`;
      tdB.textContent = row.valB;

      tr.appendChild(tdLabel);
      tr.appendChild(tdA);
      tr.appendChild(tdB);
      this.tableBody.appendChild(tr);
    }
  }
}

/** Multtae closer to 7-8 (sari) is generally better for fishing. */
function isBetterMulttae(a: number, b: number): boolean {
  const distA = Math.min(Math.abs(a - 7), Math.abs(a - 8));
  const distB = Math.min(Math.abs(b - 7), Math.abs(b - 8));
  return distA < distB;
}

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Compute CompareData for a given date using existing simulation systems.
 */
export function computeCompareData(
  date: Date,
  weather: WeatherState,
  tidalProvider: TidalProvider,
  locationId: string,
  lat: number,
  lng: number,
): CompareData {
  const ms = date.getTime();
  const simTime = createSimTime(ms);
  const tSec = ms / 1000;

  const multtae = tidalProvider.getMulttae(simTime.lunarDay);
  const isSari = tidalProvider.isSari(multtae);
  const isJogeum = tidalProvider.isJogeum(multtae);

  const sunTimes = getSunTimes(date, lat, lng);

  const analyzer = new StrategyAnalyzer();
  const tidal = {
    waterLevel: tidalProvider.getWaterLevel(tSec),
    direction: tidalProvider.getTideDirection(tSec) as 'rising' | 'falling',
    currentForce: tidalProvider.getCurrentForce(tSec),
    multtae,
    isSari,
    isJogeum,
  };

  const forecasts = analyzer.analyze(simTime, weather, tidal, locationId);
  const topSpecies = forecasts
    .filter((f) => f.score > 0)
    .slice(0, 5)
    .map((f) => ({ name: f.nameKo, score: f.score }));

  return {
    date,
    multtae,
    isSari,
    isJogeum,
    waterTemp: weather.surfaceTemp,
    sunrise: sunTimes.rise,
    sunset: sunTimes.set,
    topSpecies,
  };
}
