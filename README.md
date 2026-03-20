# Rock Fishing Environment Simulator

**Browser-based ocean environment simulator** built with TypeScript + HTML5 Canvas.

Simulates realistic ocean conditions near a rocky fishing spot (Geoje Island, South Korea) — tidal currents via **Lattice Boltzmann Method (LBM)**, marine ecology (seaweed, plankton, 23 species), weather, and tidal systems.

This is **not a game** — it's a pure environment simulator where you observe how ocean currents, marine life, and weather interact naturally.

---

## Screenshots

### Normal Mode

What a fisherman actually sees: sky, sea surface, waves, and observable weather data.

![Normal Mode](docs/screenshots/normal-mode.png)

### Omniscient Mode

Reveals everything hidden beneath the surface: underwater terrain, current vectors, fish positions, plankton density, and seaweed.

![Omniscient Mode](docs/screenshots/omniscient-mode.png)

### Dawn Scene

Time-of-day lighting with dynamic sky gradients, sun position, and cloud movement.

![Dawn](docs/screenshots/daytime.png)

---

## Features

### Simulation Engine
- **LBM Fluid Dynamics** (D2Q9) — ocean currents simulated on a 1000x500 grid (10cm resolution) via Web Worker
- **Tidal System** — harmonic analysis with 5 constituents (M2, S2, K1, O1, N2), realistic water level oscillation
- **Weather System** — pressure, wind, waves, temperature with natural variation
- **Lunar Calendar** — solar-to-lunar conversion for tidal phase (multtae) calculation

### Marine Ecology
- **23 species** (15 fish + 8 invertebrates) with agent-based behavior
- **Food chain**: seaweed → plankton → small fish → predators
- **Plankton advection** driven by LBM velocity field (semi-Lagrangian)
- **Boids flocking** for schooling fish
- **Day/night activity** cycles (nocturnal species like rockfish)

### Underwater Terrain (Geoje Island)
- **Submerged reefs** (수중여), channels (골), ledges (턱)
- Sand/rock zones affecting fish habitat preferences
- Intertidal zone dynamics with water level changes

### Rendering
- **Pixel art** style with 4px grid
- **Dynamic sky**: dawn/day/dusk/night gradients, sun/moon, clouds
- **Animated waves** with foam and wind response
- **HUD**: weather panel, tide chart, speed controls
- **Two view modes**: Normal (observable only) vs Omniscient (full simulation data)
- **Adjustable camera** angle (30-60 degrees)

---

## Getting Started

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run tests
npm test

# Build for production
npm run build
```

Open `http://localhost:5173` in your browser.

---

## Controls

| Key | Action |
|-----|--------|
| `Tab` | Toggle Normal / Omniscient mode |
| `1` / `2` / `3` | Speed: x0.1 / x1 / x10 |
| `Space` | Pause / Resume |
| `Q` / `E` or Mouse Wheel | Camera angle (30-60 degrees) |

---

## Architecture

```
src/
├── core/               # Simulation engine (frame-independent)
│   ├── terrain.ts          # Underwater terrain grid
│   ├── ocean.ts            # LBM ocean current (main thread API)
│   ├── tidal.ts            # Tidal harmonic analysis
│   ├── weather.ts          # Weather system
│   ├── lunar.ts            # Solar-to-lunar calendar
│   ├── ecology.ts          # Seaweed + plankton system
│   ├── fish.ts             # Agent system (fish + invertebrates)
│   ├── spatial-hash.ts     # Spatial indexing for agent queries
│   ├── depth-profile.ts    # 2D LBM → 3D velocity profile
│   └── simulation.ts       # Orchestrator
├── render/             # Pixel art renderers
│   ├── camera.ts           # Trapezoid projection
│   ├── sky.ts              # Sky / clouds / sun / moon
│   ├── sea-surface.ts      # Waves / foam
│   ├── rock.ts             # Rock terrain
│   ├── fisherman.ts        # Fisherman sprite
│   ├── underwater.ts       # Omniscient overlay
│   ├── hud.ts              # HUD panels
│   └── renderer.ts         # Render pipeline
├── worker/             # Web Worker
│   ├── lbm-kernel.ts       # D2Q9 LBM core
│   └── ocean-worker.ts     # Worker wrapper
└── data/               # Static data
    ├── geoje-terrain.ts    # Geoje Island terrain
    └── fish-species.ts     # 23 species parameters
```

### Key Technical Decisions

- **LBM D2Q9 + Depth Profile**: 2D fluid sim with vertical velocity correction — achieves 3D-like behavior without 3D computational cost
- **Web Worker + Backpressure**: LBM runs off main thread; accuracy prioritized over real-time (never skips physics steps)
- **Unified Agent System**: Fish and invertebrates share the same behavior model with species-specific parameters

---

## Tech Stack

| | |
|---|---|
| Language | TypeScript (strict) |
| Build | Vite |
| Rendering | HTML5 Canvas 2D |
| Compute | Web Worker (LBM) |
| Testing | Vitest (65 tests) |

---

## Species List

### Fish (15)
감성돔, 참돔, 볼락, 우럭, 농어, 벵에돔, 돌돔, 숭어, 학꽁치, 고등어, 전갱이, 쥐노래미, 망상어, 까칠복, 넙치

### Invertebrates (8)
무늬오징어, 문어, 꽃게, 성게, 따개비, 홍합, 소라, 불가사리

---

## License

MIT
