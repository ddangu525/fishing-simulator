import * as THREE from 'three';
import { GRID_WIDTH, GRID_HEIGHT } from '../core/types';
import type { ViewMode } from '../core/types';
import type { TerrainFeature } from '../data/locations';

/**
 * TerrainLabels — HTML div overlays for terrain feature labels.
 *
 * Renders icons + Korean labels over terrain features (reef, channel, ledge, sand).
 * Only visible in omniscient mode. Shows tooltip on hover. Fades based on camera distance.
 *
 * Uses plain HTML divs projected from 3D world coordinates to screen space.
 * No CSS2DRenderer dependency.
 */

const FEATURE_ICONS: Record<TerrainFeature['type'], string> = {
  reef: '\uD83E\uDEA8',    // 🪨
  channel: '\uD83C\uDF0A',  // 🌊
  ledge: '\u2B07\uFE0F',    // ⬇️
  sand: '\uD83C\uDFD6\uFE0F', // 🏖️
};

const FEATURE_COLORS: Record<TerrainFeature['type'], string> = {
  reef: 'rgba(180, 120, 80, 0.85)',
  channel: 'rgba(60, 120, 200, 0.85)',
  ledge: 'rgba(160, 80, 160, 0.85)',
  sand: 'rgba(200, 180, 100, 0.85)',
};

/** Maximum distance (in world units) at which labels are visible. */
const MAX_VISIBLE_DISTANCE = 80;
/** Distance at which labels start fading. */
const FADE_START_DISTANCE = 40;

interface LabelEntry {
  el: HTMLElement;
  tooltip: HTMLElement;
  worldPos: THREE.Vector3;
}

export class TerrainLabels {
  private container: HTMLElement;
  private labels: LabelEntry[] = [];
  private visible = false;

  constructor(wrapper: HTMLElement) {
    this.container = document.createElement('div');
    this.container.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;z-index:10;';
    wrapper.appendChild(this.container);
  }

  /** Rebuild labels for a new set of terrain features. */
  setFeatures(features: TerrainFeature[]): void {
    // Remove old labels
    for (const entry of this.labels) {
      this.container.removeChild(entry.el);
    }
    this.labels = [];

    for (const feat of features) {
      // Convert grid coordinates to 3D world coordinates
      // worldX = (gridX / GRID_WIDTH) * 100 - 50
      // worldZ = (gridY / GRID_HEIGHT) * 50 - 25
      const worldX = (feat.gridX / GRID_WIDTH) * 100 - 50;
      const worldZ = (feat.gridY / GRID_HEIGHT) * 50 - 25;
      // Y placed slightly above water surface so labels float visibly
      const worldY = 1.5;
      const worldPos = new THREE.Vector3(worldX, worldY, worldZ);

      // Create label element
      const el = document.createElement('div');
      el.style.cssText = `
        position: absolute;
        pointer-events: auto;
        cursor: default;
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 6px;
        background: ${FEATURE_COLORS[feat.type]};
        border: 1px solid rgba(255,255,255,0.3);
        backdrop-filter: blur(4px);
        font-size: 11px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        color: #fff;
        white-space: nowrap;
        text-shadow: 0 1px 2px rgba(0,0,0,0.5);
        transform: translate(-50%, -100%);
        transition: opacity 0.15s ease;
        user-select: none;
      `.replace(/\n\s*/g, '');

      const icon = document.createElement('span');
      icon.textContent = FEATURE_ICONS[feat.type];
      icon.style.fontSize = '13px';
      el.appendChild(icon);

      const text = document.createElement('span');
      text.textContent = feat.label;
      el.appendChild(text);

      // Create tooltip (shown on hover)
      const tooltip = document.createElement('div');
      tooltip.style.cssText = `
        position: absolute;
        bottom: calc(100% + 6px);
        left: 50%;
        transform: translateX(-50%);
        padding: 6px 10px;
        border-radius: 6px;
        background: rgba(0,0,0,0.85);
        border: 1px solid rgba(255,255,255,0.2);
        font-size: 11px;
        color: #eee;
        white-space: nowrap;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.15s ease;
        text-shadow: none;
      `.replace(/\n\s*/g, '');
      tooltip.textContent = feat.description;
      el.appendChild(tooltip);

      // Hover events
      el.addEventListener('mouseenter', () => {
        tooltip.style.opacity = '1';
      });
      el.addEventListener('mouseleave', () => {
        tooltip.style.opacity = '0';
      });

      this.container.appendChild(el);
      this.labels.push({ el, tooltip, worldPos });
    }
  }

  /**
   * Update label positions by projecting world coordinates to screen.
   * Call every frame from the game loop.
   */
  update(camera: THREE.Camera, viewMode: ViewMode): void {
    const shouldShow = viewMode === 'omniscient';

    if (shouldShow !== this.visible) {
      this.visible = shouldShow;
      this.container.style.display = shouldShow ? '' : 'none';
    }

    if (!shouldShow) return;

    const screenW = window.innerWidth;
    const screenH = window.innerHeight;
    const camPos = camera.position;
    const projected = new THREE.Vector3();

    for (const entry of this.labels) {
      // Project 3D → screen
      projected.copy(entry.worldPos);
      projected.project(camera);

      // Behind camera check (z > 1 means behind)
      if (projected.z > 1) {
        entry.el.style.opacity = '0';
        continue;
      }

      // NDC to screen pixels
      const sx = (projected.x * 0.5 + 0.5) * screenW;
      const sy = (-projected.y * 0.5 + 0.5) * screenH;

      // Off-screen check
      if (sx < -100 || sx > screenW + 100 || sy < -100 || sy > screenH + 100) {
        entry.el.style.opacity = '0';
        continue;
      }

      // Distance-based fade
      const dist = camPos.distanceTo(entry.worldPos);
      if (dist > MAX_VISIBLE_DISTANCE) {
        entry.el.style.opacity = '0';
        continue;
      }

      let alpha = 1;
      if (dist > FADE_START_DISTANCE) {
        alpha = 1 - (dist - FADE_START_DISTANCE) / (MAX_VISIBLE_DISTANCE - FADE_START_DISTANCE);
      }

      entry.el.style.left = `${sx}px`;
      entry.el.style.top = `${sy}px`;
      entry.el.style.opacity = String(alpha);
    }
  }

  /** Clean up DOM elements. */
  dispose(): void {
    for (const entry of this.labels) {
      this.container.removeChild(entry.el);
    }
    this.labels = [];
    this.container.parentElement?.removeChild(this.container);
  }
}
