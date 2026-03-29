import type { Forecast24h } from '../core/strategy';
import { getSunTimes, formatHour } from '../core/astronomy';

/**
 * ForecastPanel — 24-hour fishing forecast overlay.
 *
 * Shows top 5 species with peak times, best overall time,
 * sunrise/sunset, and tidal extremes. Toggled via HUD button.
 */
export class ForecastPanel {
  private panel: HTMLElement;
  private content: HTMLElement;
  private visible = false;

  constructor(container: HTMLElement) {
    this.panel = document.createElement('div');
    Object.assign(this.panel.style, {
      position: 'absolute',
      left: '8px',
      top: '180px',
      background: 'rgba(0,0,0,0.7)',
      borderRadius: '8px',
      padding: '10px 12px',
      font: '10px monospace',
      color: '#e0e0e0',
      pointerEvents: 'none',
      zIndex: '10',
      display: 'none',
      maxHeight: '400px',
      overflowY: 'auto',
      width: '230px',
    });

    this.content = document.createElement('div');
    this.panel.appendChild(this.content);
    container.appendChild(this.panel);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.panel.style.display = this.visible ? 'block' : 'none';
  }

  isVisible(): boolean { return this.visible; }

  update(
    forecast: Forecast24h,
    date: Date,
    lat: number,
    lng: number,
    highTideHours: number[],
    lowTideHours: number[],
  ): void {
    if (!this.visible) return;

    while (this.content.firstChild) this.content.removeChild(this.content.firstChild);

    // Title
    const title = this.el('div', '\uD83D\uDCC5 \uC624\uB298\uC758 \uC870\uD669 \uC608\uBCF4', {
      fontWeight: 'bold', fontSize: '11px', color: '#ffee88', marginBottom: '6px',
    });
    this.content.appendChild(title);

    // Disclaimer
    const disclaimer = this.el('div', '\u26A0 \uCC38\uACE0\uC6A9 \uCD94\uC815\uCE58 (\uB0A0\uC528: \uD604\uC7AC \uC870\uAC74 \uAE30\uC900)', {
      fontSize: '8px', color: 'rgba(255,200,100,0.6)', marginBottom: '6px',
    });
    this.content.appendChild(disclaimer);

    // Best time highlight
    if (forecast.bestScore > 0) {
      const best = this.el('div',
        `\u2B50 Best: ${String(forecast.bestHour).padStart(2, '0')}:00 ${forecast.bestSpecies} ${forecast.bestScore}\uC810`, {
          color: '#44ff88', fontSize: '10px', marginBottom: '4px', padding: '3px 6px',
          background: 'rgba(68,255,136,0.1)', borderRadius: '4px',
        });
      this.content.appendChild(best);
    }

    // Sun/tide info row
    const sun = getSunTimes(date, lat, lng);
    const infoLine = this.el('div',
      `\u2600 ${formatHour(sun.rise)}-${formatHour(sun.set)}` +
      (highTideHours.length ? `  \u2191${highTideHours.map(h => `${h}:00`).join(',')}` : '') +
      (lowTideHours.length ? `  \u2193${lowTideHours.map(h => `${h}:00`).join(',')}` : ''), {
        fontSize: '8px', color: 'rgba(180,180,180,0.6)', marginBottom: '8px',
      });
    this.content.appendChild(infoLine);

    // Separator
    this.content.appendChild(this.el('div', '', {
      borderTop: '1px solid rgba(255,255,255,0.1)', marginBottom: '6px',
    }));

    // Top 5 species
    const top5 = forecast.forecasts.filter(f => f.peakScore > 0).slice(0, 5);
    for (const f of top5) {
      const row = document.createElement('div');
      row.style.cssText = 'margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.06);';

      // Name + peak score
      const header = this.el('div', '', { display: 'flex', justifyContent: 'space-between', alignItems: 'center' });
      header.appendChild(this.el('span', f.nameKo, { fontSize: '10px', color: '#e0e0e0' }));
      const scoreBadge = this.el('span', `${f.peakScore}`, {
        fontSize: '10px', fontWeight: 'bold',
        color: f.peakScore >= 70 ? '#44ff88' : f.peakScore >= 40 ? '#ffcc44' : '#aaaaaa',
      });
      header.appendChild(scoreBadge);
      row.appendChild(header);

      // Peak time + mini timeline
      const peakLine = this.el('div',
        `\uD83D\uDD5B ${String(f.peakHour).padStart(2, '0')}:00 \uD53C\uD06C`, {
          fontSize: '8px', color: 'rgba(180,180,180,0.6)', marginTop: '2px',
        });
      row.appendChild(peakLine);

      // Mini 24h bar
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;gap:1px;margin-top:2px;height:6px;';
      for (let h = 0; h < 24; h++) {
        const hourData = f.scores.find(s => s.hour === h);
        const score = hourData?.score ?? 0;
        const seg = document.createElement('div');
        const intensity = Math.round((score / 100) * 255);
        const r = score >= 50 ? 255 : Math.round(intensity * 2);
        const g = score >= 50 ? Math.round(255 - (score - 50) * 3) : intensity;
        seg.style.cssText = `flex:1;background:rgba(${r},${g},60,${score > 0 ? 0.3 + (score / 100) * 0.7 : 0.05});border-radius:1px;`;
        if (h === f.peakHour) seg.style.border = '1px solid rgba(255,255,255,0.5)';
        bar.appendChild(seg);
      }
      row.appendChild(bar);

      // Hour labels
      const labels = this.el('div', '', {
        display: 'flex', justifyContent: 'space-between', fontSize: '7px', color: 'rgba(150,150,150,0.4)', marginTop: '1px',
      });
      labels.appendChild(this.el('span', '0', {}));
      labels.appendChild(this.el('span', '6', {}));
      labels.appendChild(this.el('span', '12', {}));
      labels.appendChild(this.el('span', '18', {}));
      labels.appendChild(this.el('span', '24', {}));
      row.appendChild(labels);

      // Factors at peak
      if (f.scores[f.peakHour]) {
        const factors = this.el('div', f.scores[f.peakHour].factors.join(' \u00B7 '), {
          fontSize: '8px', color: 'rgba(200,200,200,0.45)', marginTop: '2px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        });
        row.appendChild(factors);
      }

      this.content.appendChild(row);
    }

    if (top5.length === 0) {
      this.content.appendChild(this.el('div', '\uD65C\uB3D9 \uC5B4\uC885 \uC5C6\uC74C (\uBE44\uC2DC\uC98C)', {
        color: 'rgba(180,180,180,0.5)', textAlign: 'center', padding: '20px 0',
      }));
    }
  }

  private el(tag: string, text: string, styles: Record<string, string>): HTMLElement {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    Object.assign(el.style, styles);
    return el;
  }
}
