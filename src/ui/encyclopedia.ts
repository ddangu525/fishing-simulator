import { SPECIES } from '../data/fish-species';
import type { CatchLog } from '../core/catch-log';

export class Encyclopedia {
  private overlay: HTMLElement;
  private visible = false;

  constructor(container: HTMLElement, private catchLog: CatchLog) {
    this.overlay = document.createElement('div');
    this.overlay.style.cssText = `
      position: absolute; top: 0; left: 0; width: 100%; height: 100%;
      background: rgba(0,0,0,0.85); z-index: 100; display: none;
      overflow-y: auto; padding: 20px; box-sizing: border-box;
      font: 12px monospace; color: #e0e0e0;
    `;
    container.appendChild(this.overlay);
  }

  toggle(): void {
    this.visible = !this.visible;
    if (this.visible) this.render();
    this.overlay.style.display = this.visible ? 'block' : 'none';
  }

  isVisible(): boolean { return this.visible; }

  private render(): void {
    const el = this.overlay;
    el.innerHTML = ''; // clear (safe: we control all content)

    const caughtIds = this.catchLog.getCaughtSpeciesIds();
    const stats = this.catchLog.getStats();

    // Header
    const header = document.createElement('div');
    header.style.cssText = 'text-align:center;margin-bottom:16px;';
    header.innerHTML = `
      <div style="font-size:18px;color:#ffee44;margin-bottom:4px;">어종 도감</div>
      <div style="color:#aaa;">수집률: ${caughtIds.size} / ${SPECIES.filter(s => s.mobile).length}종 | 총 ${stats.totalCaught}마리 | ${stats.totalWeight}kg</div>
      <div style="color:#666;margin-top:8px;font-size:10px;">E키로 닫기</div>
    `;
    el.appendChild(header);

    // Grid of species cards
    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px;max-width:900px;margin:0 auto;';

    for (const sp of SPECIES) {
      if (!sp.mobile) continue; // skip barnacles/mussels

      const caught = caughtIds.has(sp.id);
      const card = document.createElement('div');
      card.style.cssText = `
        background: ${caught ? 'rgba(68,170,255,0.1)' : 'rgba(50,50,50,0.5)'};
        border: 1px solid ${caught ? 'rgba(68,170,255,0.3)' : 'rgba(80,80,80,0.3)'};
        border-radius: 6px; padding: 10px;
      `;

      const icon = caught ? '\u{1F41F}' : '\u{1F512}';
      const nameColor = caught ? '#ffffff' : '#666666';
      const catLabel = sp.category === 'fish' ? '\uC5B4\uB958' : '\uBB34\uCC99\uCD94\uB3D9\uBB3C';

      let cardContent = `
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
          <span style="font-size:16px;">${icon}</span>
          <span style="color:${nameColor};font-size:13px;font-weight:bold;">${sp.nameKo}</span>
          <span style="color:#888;font-size:9px;">${sp.name}</span>
        </div>
      `;

      if (caught) {
        const seasons = sp.seasonMonths.map(m => `${m}\uC6D4`).join(', ');
        const terrains = sp.preferredTerrain.join(', ');
        const biggest = this.catchLog.getBiggestBySpecies(sp.id);
        const count = this.catchLog.getBySpecies(sp.id).length;

        cardContent += `
          <div style="font-size:9px;color:#aaa;line-height:15px;">
            <div>${catLabel} | \uC218\uC2EC ${sp.depthMin}-${sp.depthMax}m | ${sp.nocturnal ? '\uC57C\uD589\uC131' : '\uC8FC\uD589\uC131'}</div>
            <div>\uC11C\uC2DD: ${terrains} | \uC2DC\uC98C: ${seasons}</div>
            <div>\uC218\uC628: ${sp.tempMin}-${sp.tempMax}\u00B0C | \uC18D\uB3C4: ${sp.speed}</div>
            <div style="color:#44aaff;margin-top:4px;">
              \uC78A\uC740 \uC218: ${count}\uB9C8\uB9AC${biggest ? ` | \uCD5C\uB300: ${biggest.length}cm / ${biggest.weight}kg` : ''}
            </div>
          </div>
        `;
      } else {
        cardContent += `<div style="font-size:9px;color:#555;">\uC544\uC9C1 \uC78A\uC9C0 \uBABB\uD55C \uC5B4\uC885\uC785\uB2C8\uB2E4</div>`;
      }

      card.innerHTML = cardContent;
      grid.appendChild(card);
    }

    el.appendChild(grid);
  }
}
