# Rock Fishing Simulator

> **Live Demo:** https://fishing-simulator-flax.vercel.app/
>
> **[Technical Deep Dive](docs/technical-deep-dive.md)** | **[Project History & Decisions](docs/project-history.md)**

**Browser-based 3D rock fishing simulator** — TypeScript + Three.js

Experience *gaetbawi* (rock fishing) at 6 real Korean fishing spots along the south coast, east coast, and Jeju Island. Features real-time astronomy (sun/moon), tidal harmonics, weather simulation, 23 marine species with AI behavior, predator-prey ecology, and full fishing mechanics.

---

## Screenshots

### Normal Mode (Daytime)
Fisherman, rocky shore, equipment, HUD (weather/tides/multtae/coordinates/sunrise-sunset), location selector.

![Normal Mode](docs/screenshots/normal-mode.png)

### Omniscient Mode
Transparent water revealing all 23 marine species, species legend, seaweed/plankton visualization.
Fish, squid, crab, sea urchin, starfish — each with unique 3D meshes.

![Omniscient Mode](docs/screenshots/omniscient-mode.png)

### Night (Full Moon + Lantern)
Lunar phase rendering from new moon to full moon (elliptical terminator), 200 stars, adjustable lantern.

![Night](docs/screenshots/night-mode.png)

### Sunset
9-stage sky color transition — pre-sunset orange, purple twilight, deep indigo night.

![Sunset](docs/screenshots/sunset.png)

---

## Key Features

### Fishing Mechanics
- **Full fishing flow**: Cast, wait for bite, strike, fight, land
- **Bite probability**: Affected by tidal current (spring/neap tide), time of day (dawn/dusk), weather, moon phase
- **Fighting system**: Tension/progress gauges, fish lunges, line snap/escape mechanics
- **Caught fish**: Species-specific size ranges (normal distribution), basket drop animation
- **Fisherman arm animation**: Casting, striking, reeling (left arm cranking), fighting, celebration

### Environment Simulation
- **Tides**: 5 harmonic constituents (M2/S2/K1/O1/N2), water surface physically rises/falls +/-2m
- **Weather**: Pressure-based probabilistic model, wind speed/wave height/temperature coupling, **click to force weather** (clear, cloudy, rain, storm, typhoon)
- **Astronomy**: Latitude/longitude-based sun & moon altitude/azimuth, sunrise/sunset/moonrise/moonset times
- **Moon phase**: Canvas Sprite texture with elliptical terminator for accurate crescent-to-full rendering
- **Sky**: 9-stage color transitions (dawn, day, sunset, twilight, night), drifting clouds
- **Lunar calendar**: Solar-to-lunar date conversion, *multtae* (1-15 tidal phase cycle), *sari* (spring tide) / *jogeum* (neap tide)

### Marine Ecosystem
- **23 species** (15 fish + 8 invertebrates), 10 unique 3D mesh types
- **Boids AI**: Flocking behavior, terrain-based hiding, day/night activity cycles
- **Predator-prey**: Carnivorous fish (sea bass, red bream) chase slower species; prey flee
- **Food tracking**: Herbivores seek seaweed, filter feeders seek plankton, omnivores seek high-density vegetation
- **Weather response**: Typhoon = all species hide & dive deep; Storm = weak species hide; Rain = predators activate; Cloudy = all active
- **Seaweed/plankton visualization**: Green seaweed strips + yellow-green plankton particles in omniscient mode
- **Surface activity**: Fish jumping near surface creates splash particles
- **Individual size variation**: Same species vary +/-30% in size

### Sound
- **Web Audio API** procedural synthesis (no audio files)
- **Ambient**: Waves (brown noise), wind (bandpass filter), coupled to wind speed/wave height
- **Effects**: Bite alert, splash, reel click, catch arpeggio

### Strategy & Records
- **Strategy Analyzer** (F key): Condition-based species suitability score 0-100 with factor breakdown
- **Species Encyclopedia** (E key): Details for all 23 species, catch records (localStorage), collection progress
- **Session Stats** (I key): Cast/bite/catch/escape counts, hit rate, biggest fish

### Fishing Spots (6 Locations)

| Location | Coordinates | Rock Type | Features |
|----------|------------|-----------|----------|
| Geoje Island | 34.88N, 128.62E | Sedimentary | Reefs + channels, black bream hotspot |
| Jeju Seogwipo | 33.25N, 126.57E | Basalt | Volcanic cliffs, parrotfish & rock bream |
| Tongyeong Saryangdo | 34.85N, 128.43E | Andesite | Archipelago channel, strong currents |
| Pohang Homigot | 36.08N, 129.57E | Breccia | East coast sand/rock, lighthouse |
| Yeosu Geumodo | 34.50N, 127.73E | Andesite porphyry | Ria coastline, red bream & sea bass |
| Ulleungdo | 37.50N, 130.87E | Trachyte | Volcanic island cliffs, -40m ultra-deep |

---

## Getting Started

```bash
npm install
npm run dev     # http://localhost:3006
npm test        # 99 tests
npm run build   # production build
```

---

## Controls

### Fishing
| Key | Action |
|-----|--------|
| `C` | Cast (throw bobber) |
| `Space` | Strike (on bite) / Hold to reel (during fight) |
| `Esc` | Cancel fishing |

### Simulation
| Key | Action |
|-----|--------|
| `1`-`4` | Speed: x0.1 / x1 / x10 / x100 |
| `Space` | Pause (when not fishing) |
| `Tab` | Toggle normal / omniscient mode |
| Top bar | Select fishing spot (6 locations) |
| Click time | Edit date/time (arrow keys to adjust) |
| Click weather | Force weather change |

### Info Panels
| Key | Action |
|-----|--------|
| `F` | Fishing strategy panel |
| `E` | Species encyclopedia |
| `I` | Session statistics |

### Camera & Environment
| Input | Action |
|-------|--------|
| Drag | Rotate camera |
| Right-click drag | Pan camera |
| Scroll | Zoom in/out |
| `R` | Reset camera |
| `L` | Lantern brightness (off, low, medium, high) |
| `M` | Mute toggle |

---

## Architecture

```
src/
├── core/                  # Simulation engine
│   ├── simulation.ts         # Orchestrator
│   ├── fishing.ts            # Fishing state machine
│   ├── strategy.ts           # Fishing strategy analyzer
│   ├── catch-log.ts          # Catch records (localStorage)
│   ├── session-stats.ts      # Session statistics
│   ├── astronomy.ts          # Sun/moon position (lat/lng)
│   ├── tidal.ts              # Tidal harmonic analysis
│   ├── weather.ts            # Weather system (force override)
│   ├── lunar.ts              # Solar-to-lunar calendar conversion
│   ├── ecology.ts            # Seaweed + plankton
│   ├── fish.ts               # Boids + predator-prey + food tracking
│   ├── terrain.ts            # Seabed terrain grid
│   └── spatial-hash.ts       # Spatial indexing
├── render3d/              # Three.js 3D renderer
│   ├── sky-system.ts         # Sky/sun/moon(Sprite+phase)/stars/clouds
│   ├── water-system.ts       # Water waves + tidal level
│   ├── terrain-builder.ts    # Terrain mesh + marching squares contours
│   ├── fish-builder.ts       # Species-specific meshes (10 types, cached)
│   ├── fisherman-builder.ts  # Fisherman(arms) + equipment + lantern + env
│   ├── fishing-visuals.ts    # Fishing animations (bobber/fish/motion)
│   ├── surface-activity.ts   # Surface splash particles
│   ├── ecology-overlay.ts    # Seaweed/plankton visualization
│   ├── hud-overlay.ts        # HUD (info/strategy/stats/legend/time/weather)
│   ├── compass.ts            # Compass
│   └── weather-fx.ts         # Rain/lightning particles
├── audio/                 # Sound
│   └── sound-system.ts       # Web Audio procedural synthesis
├── ui/                    # UI overlays
│   └── encyclopedia.ts       # Species encyclopedia (fullscreen)
├── data/                  # Static data
│   ├── locations.ts          # 6 fishing spots (terrain + env + coords)
│   └── fish-species.ts       # 23 species parameters
└── main.ts                # Entry point + game loop
```

---

## Tech Stack

| | |
|---|---|
| Language | TypeScript (strict) |
| Build | Vite |
| 3D Rendering | Three.js (WebGL) |
| Audio | Web Audio API (procedural) |
| Fluid Simulation | Web Worker (LBM D2Q9) |
| Deploy | Vercel |
| Testing | Vitest (99 tests, 15 files) |

---

## Species List

### Fish (15 species)
Black bream (*Acanthopagrus schlegelii*), Red bream (*Pagrus major*), Rockfish (*Sebastes inermis*), Black rockfish (*Sebastes schlegelii*), Sea bass (*Lateolabrax japonicus*), Girella (*Girella punctata*), Rock bream (*Oplegnathus fasciatus*), Mullet (*Mugil cephalus*), Halfbeak (*Hyporhamphus sajori*), Mackerel (*Scomber japonicus*), Horse mackerel (*Trachurus japonicus*), Greenling (*Hexagrammos otakii*), Surf perch (*Ditrema temminckii*), Puffer (*Takifugu niphobles*), Flounder (*Paralichthys olivaceus*)

### Invertebrates (8 species)
Bigfin reef squid (*Sepioteuthis lessoniana*), Octopus (*Octopus vulgaris*), Blue swimming crab (*Portunus trituberculatus*), Sea urchin, Starfish, Barnacle, Mussel, Turban shell (*Turbo cornutus*)

---

## Glossary of Korean Fishing Terms

Understanding Korean rock fishing terminology enhances the simulation experience:

| Korean | Romanization | English | Description |
|--------|-------------|---------|-------------|
| 갯바위 | *gaetbawi* | Rocky shore | Natural rock formations along the coast used as fishing platforms |
| 물때 | *multtae* | Tidal phase (1-15) | Korean tidal calendar dividing the lunar month into 15 phases; critical for fishing strategy |
| 사리 | *sari* | Spring tide | Phases 7-8 of multtae; strongest tidal currents, often best fishing |
| 조금 | *jogeum* | Neap tide | Phases 14-15 of multtae; weakest currents |
| 밀물 | *milmul* | Flood tide (rising) | Incoming tide pushing water toward shore |
| 썰물 | *sseolmul* | Ebb tide (falling) | Outgoing tide pulling water from shore |
| 수중여 | *sujungyeo* | Submerged reef | Underwater rock formation; fish congregation point |
| 골 | *gol* | Channel/gully | Underwater channel with faster currents |
| 턱 | *teok* | Ledge/drop-off | Underwater cliff edge where depth changes abruptly |
| 입질 | *ipjil* | Bite/nibble | Fish biting the bait |
| 챔질 | *chaemjil* | Hook set/strike | Sharp rod motion to set the hook when a bite is detected |
| 채비 | *chaebi* | Rig/tackle | Fishing line setup including hooks, sinkers, and bobber |

---

## License

MIT
