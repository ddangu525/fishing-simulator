import { WeatherState, WeatherClass, CANVAS_WIDTH } from '../core/types';
import { CameraRegions } from './camera';

/** Simple deterministic pseudo-noise using sine harmonics */
function noise(x: number, y: number): number {
  return (
    Math.sin(x * 127.1 + y * 311.7) * 0.5 +
    Math.sin(x * 269.5 + y * 183.3) * 0.3 +
    Math.sin(x * 419.2 + y * 371.9) * 0.2
  );
}

export class SeaSurfaceRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
    time: number,
    weather: WeatherState,
    _waterLevel: number,
  ): void {
    const { horizonY, rockStartY } = regions;
    const seaHeight = rockStartY - horizonY;
    if (seaHeight <= 0) return;

    // ── Base sea gradient ────────────────────────────────────────────────────
    const isStorm =
      weather.weatherClass === WeatherClass.Storm ||
      weather.weatherClass === WeatherClass.Typhoon;

    const grad = ctx.createLinearGradient(0, horizonY, 0, rockStartY);
    if (isStorm) {
      grad.addColorStop(0, '#1a4060');
      grad.addColorStop(0.5, '#0f2d45');
      grad.addColorStop(1, '#071b2e');
    } else {
      grad.addColorStop(0, '#2a6a9a');
      grad.addColorStop(0.5, '#1a5a8a');
      grad.addColorStop(1, '#0e3a5e');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, horizonY, CANVAS_WIDTH, seaHeight);

    // ── Wave configuration based on weather ─────────────────────────────────
    const windFactor = Math.min(weather.windSpeed / 20, 1); // 0–1
    const waveDensityMult = isStorm ? 2.0 : 1.0 + windFactor * 0.5;
    const waveAmpMult = isStorm ? 2.5 : 1.0 + windFactor * 0.8;

    // ── Draw wave bands (horizon → rock edge) ────────────────────────────────
    // Divide sea into 3 zones: distant (0–0.33), mid (0.33–0.66), near (0.66–1.0)
    const zones = [
      { tStart: 0,    tEnd: 0.33, lineW: 1, opacity: isStorm ? 0.14 : 0.08, spacing: 6, foam: false },
      { tStart: 0.33, tEnd: 0.66, lineW: 2, opacity: isStorm ? 0.20 : 0.12, spacing: 9, foam: false },
      { tStart: 0.66, tEnd: 1.00, lineW: 3, opacity: isStorm ? 0.30 : 0.18, spacing: 14, foam: true  },
    ];

    for (const zone of zones) {
      const yTop    = horizonY + zone.tStart * seaHeight;
      const yBottom = horizonY + zone.tEnd   * seaHeight;
      const bandH   = yBottom - yTop;
      const spacing = Math.max(3, zone.spacing / waveDensityMult);

      // t in [0,1] within this zone represents depth fraction (0=near horizon, 1=near rock)
      for (let yOff = 0; yOff < bandH; yOff += spacing) {
        const screenY = yTop + yOff;
        const depthT  = (screenY - horizonY) / seaHeight; // 0=horizon, 1=rock

        // Amplitude grows toward the foreground
        const baseAmp = (4 + depthT * 10) * waveAmpMult;

        // Time-based phase shift — wind direction shifts the phase
        const windPhase = (weather.windDirection / 360) * Math.PI * 2;
        const phase = time * (0.0003 + depthT * 0.0002) + windPhase;

        ctx.beginPath();
        ctx.strokeStyle = `rgba(255,255,255,${zone.opacity})`;
        ctx.lineWidth = zone.lineW;

        const steps = Math.ceil(CANVAS_WIDTH / 4);
        for (let xi = 0; xi <= steps; xi++) {
          const px = (xi / steps) * CANVAS_WIDTH;
          const nx = px / 80;

          // Composite wave: dominant frequency + harmonic + noise
          const waveY =
            screenY +
            Math.sin(px * 0.012 + phase) * baseAmp * 0.6 +
            Math.sin(px * 0.025 + phase * 1.3 + 1.2) * baseAmp * 0.3 +
            noise(nx, phase * 0.1) * baseAmp * 0.1 * waveAmpMult;

          if (xi === 0) ctx.moveTo(px, waveY);
          else          ctx.lineTo(px, waveY);
        }
        ctx.stroke();

        // Foam dots on near-zone crests
        if (zone.foam) {
          ctx.fillStyle = `rgba(255,255,255,${zone.opacity * 0.6})`;
          const foamCount = Math.floor(CANVAS_WIDTH / 35);
          for (let fi = 0; fi < foamCount; fi++) {
            const fpx = (fi + 0.5) * (CANVAS_WIDTH / foamCount);
            const nx2 = fpx / 80;
            const foamY =
              screenY +
              Math.sin(fpx * 0.012 + phase) * baseAmp * 0.6 +
              Math.sin(fpx * 0.025 + phase * 1.3 + 1.2) * baseAmp * 0.3 +
              noise(nx2, phase * 0.1) * baseAmp * 0.1 * waveAmpMult -
              zone.lineW; // sit on top of wave crest

            const foamR = Math.max(0.5, 1.5 + noise(fpx * 0.05, phase * 0.05) * 0.8);
            ctx.beginPath();
            ctx.arc(fpx, foamY, foamR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // ── Foam line at water/rock boundary ────────────────────────────────────
    const foamPhase = time * 0.0005;
    const foamBaseY = rockStartY - 2;

    ctx.strokeStyle = `rgba(255,255,255,${isStorm ? 0.7 : 0.55})`;
    ctx.lineWidth = isStorm ? 4 : 2.5;
    ctx.beginPath();
    const foamSteps = Math.ceil(CANVAS_WIDTH / 3);
    for (let xi = 0; xi <= foamSteps; xi++) {
      const px = (xi / foamSteps) * CANVAS_WIDTH;
      const foamY =
        foamBaseY +
        Math.sin(px * 0.04 + foamPhase) * 2 +
        Math.sin(px * 0.09 + foamPhase * 1.5) * 1 +
        noise(px / 60, foamPhase * 0.2) * 1.5;

      if (xi === 0) ctx.moveTo(px, foamY);
      else          ctx.lineTo(px, foamY);
    }
    ctx.stroke();

    // Scattered white pixels along the foam edge (extra texture)
    ctx.fillStyle = `rgba(255,255,255,${isStorm ? 0.45 : 0.25})`;
    const foamDots = Math.floor(CANVAS_WIDTH / 8);
    for (let i = 0; i < foamDots; i++) {
      const fx = (i / foamDots) * CANVAS_WIDTH + Math.sin(i * 13.7 + foamPhase * 3) * 4;
      const fy =
        foamBaseY - 1 +
        Math.sin(fx * 0.04 + foamPhase) * 2 +
        Math.cos(fx * 0.07 + foamPhase * 0.8) * 1.5;
      ctx.fillRect(fx, fy, 1, 1);
    }
  }
}
