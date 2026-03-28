# Project History & Decision Timeline

This document traces the evolution of the Rock Fishing Simulator — from a casual Discord conversation to a full 3D marine ecosystem simulator with real-data integration plans.

---

## Origin Story

The original idea came from **[Cyan Jo (@KUcyans)](https://github.com/KUcyans)**, a friend who is passionate about fishing and wanted to see a truly detailed fishing simulation. Through a series of Discord conversations, Cyan and Sangwoo discussed what such a simulator should look like — leading to a project that grew far beyond the initial concept.

> *"정말 진심으로 제대로 해보고 싶어하는 것 같아 정말 정교하게"*
> — The driving motivation: when someone genuinely wants something done right, you build it right.

---

## Timeline

### Phase 0: The Discord Brainstorm (Pre-March 20, 2026)

**Key decisions from the original conversation:**

1. **Environmental Variables First**
   - Rather than starting with fishing gameplay, the team decided to model the *environment* correctly first: water temperature, atmospheric pressure, wind, waves, underwater topography, lunar cycles, tidal currents, vegetation, plankton distribution, and fish behavior patterns.
   - *Why:* "If the ocean doesn't feel real, the fishing won't either."

2. **Scope: Single Location, Deep Detail**
   - Instead of a full Korean coastline map, focus on one detailed location (Geoje Island initially) and get it right.
   - This later expanded to 6 locations, each with geologically accurate terrain and rock types.

3. **Pure Observation Mode First ("순수 관찰형")**
   - Priority: (1) underwater terrain + current simulation, (2) marine ecosystem implementation. Actual fishing mechanics come later.
   - *Why:* The goal is educational — understanding *why* fish behave the way they do under different conditions.

4. **Time Scale: Real-Time with Speed Control**
   - 1:1 base time with x0.1 to x100 speed multipliers, because the purpose is observing phenomena unfold.

5. **Two Visual Modes**
   - **Normal mode**: Only what a real fisherman would see — weather, waves, water level.
   - **Omniscient mode**: Reveals all underlying systems — currents, temperatures, underwater terrain, fish locations, plankton.
   - *Why:* The educational value comes from toggling between "what you see" and "what's really happening."

6. **Art Direction Evolution**
   - Initially discussed as pixel art (2D top-down), but evolved into 3D with Three.js for better spatial understanding of underwater terrain and fish behavior.

---

### Day 1: Foundation (March 20, 2026)

**16 commits** — From zero to a working simulation engine.

| Decision | What | Why |
|----------|------|-----|
| Tech stack | Vite + TypeScript + Three.js | Fast iteration, strong typing, WebGL for 3D |
| Tidal model | 5 harmonic constituents (M2/S2/K1/O1/N2) | Standard oceanographic approach, sufficient for visual accuracy |
| Lunar calendar | Custom solar-to-lunar conversion | Korean fishing culture uses *multtae* (물때), which requires lunar dates |
| Weather model | Ornstein-Uhlenbeck pressure random walk | Realistic pressure drift with mean reversion, drives all weather |
| Fluid simulation | LBM D2Q9 in Web Worker | Lattice Boltzmann for realistic current patterns, offloaded to worker thread |
| Species count | 23 (15 fish + 8 invertebrates) | Covers all major species found at Korean rocky shores |
| Terrain | Grid-based with noise functions | Procedural generation matching each location's real geological character |

**Notable:** The entire simulation engine (terrain, tides, weather, astronomy, ecology, fish AI) was built *before* any fishing gameplay. This was a deliberate choice from the Discord conversation — get the ocean right first.

---

### Day 2: Visuals & Polish (March 21, 2026)

**30+ commits** — From engine to experience.

| Decision | What | Why |
|----------|------|-----|
| 6 locations | Geoje, Jeju, Tongyeong, Pohang, Yeosu, Ulleungdo | Covers south coast, east coast, and volcanic islands — diverse geology |
| Location-specific rock | Each spot has real rock type and color | Geoje (sedimentary gray-brown), Jeju (basalt black), Ulleungdo (trachyte light gray) |
| Astronomy engine | Latitude/longitude-based sun/moon calculation | Accurate sunrise/sunset for each location, not just cosmetic |
| Moon phase | Canvas texture with elliptical terminator | Pixel-accurate crescent rendering — went through 4 iterations to get right |
| Fishing mechanics | Full state machine (cast→wait→bite→strike→fight→land) | Added after observation mode was solid |
| Sound system | Web Audio API procedural synthesis | Zero external audio files — everything generated from noise + oscillators |
| Predator-prey | Carnivores chase, prey flee | Sea bass chasing halfbeak, rockfish fleeing — emergent behavior |
| Weather-dependent fish | Species-specific weather responses | Typhoon: all hide. Storm: weak hide. Rain: predators active. Based on real behavior |

**Key iteration:** Moon phase rendering took 4 attempts (SVG → Canvas arc → pixel-by-pixel → Sprite texture) before achieving accurate crescent shapes. This level of astronomical correctness was deemed important because lunar phases directly affect tidal patterns and fish behavior in Korean fishing culture.

---

### The KHOA Integration Plan (March 27-28, 2026)

The project's next major evolution: connecting to real oceanographic data.

| Event | Date | Description |
|-------|------|-------------|
| Design document | Mar 27 | "출조 리허설 도구" — rehearsal tool for real fishing trips using KHOA data |
| CEO Review | Mar 28 | SCOPE EXPANSION: 7 additional features accepted (multtae HUD, current visualization, screenshots, time machine, best time highlight, terrain labels, date comparison) |
| Eng Review | Mar 28 | 2 critical gaps identified (silent fallback indicator, date change race condition) |
| Research spike | Mar 28 | KHOA API endpoints documented, 6 observation stations mapped |
| Lane B implementation | Mar 28 | TidalProvider interface, regional constituents, RealTidalSystem, Simulation DI |

**The vision:** "Friday night. Your friend opens the simulator. Types 'tomorrow morning, Geoje Island.' The screen shows tomorrow's actual tidal curve, water temperature 18.5°C, spring tide phase 7. Current arrows flow across the 3D ocean. A submerged reef is labeled 'Black bream point.' The forecast panel highlights 'Peak: 5-7 AM, Black bream 82 points.' They practice casting for that time window. Next day, they go for real. The conditions match. They catch a black bream."

---

## Key Architectural Decisions

### Why Harmonic Tidal Analysis (Not Lookup Tables)
The tidal system uses 5 harmonic constituents because it allows continuous interpolation at any time `t`. Lookup tables would require pre-computed data for every timestamp. The harmonic approach means time-lapse at x100 speed works smoothly.

### Why Regional Tidal Constituents Matter
East coast Korea (Pohang, Ulleungdo) has tidal amplitudes 1/13th of the west coast. Using a single set of constituents for all locations would make Pohang's ocean look like the Yellow Sea. The `HarmonicTidalSystem` now accepts a `locationId` to select the correct regional amplitudes.

### Why Boids + Predator-Prey (Not Scripted Paths)
Fish use emergent behavior (flocking, terrain hiding, food seeking, predator avoidance) rather than scripted animation paths. This means the ecosystem produces realistic patterns without hand-tuning: fish naturally congregate near reefs, scatter during storms, and form feeding aggregations near plankton blooms.

### Why Web Audio Procedural Synthesis (Not Audio Files)
Zero external dependencies. The entire soundscape (waves, wind, splash, reel, bite alert, catch fanfare) is generated from noise generators and oscillators. This keeps the project self-contained and the bundle small.

### Why Vercel Serverless for KHOA Proxy
Korean government APIs (data.khoa.go.kr) don't support CORS headers. A serverless proxy is the simplest solution — no dedicated server to maintain, and the API key stays server-side.

---

## Contributors

- **[Cyan Jo (@KUcyans)](https://github.com/KUcyans)** — Original idea, domain expertise (fishing knowledge), ongoing feedback
- **[Sangwoo Park (@ddangu525)](https://github.com/ddangu525)** — Implementation, architecture, simulation engine
- **Claude (Anthropic)** — Co-development partner, code generation, documentation

---

## What's Next

See the [implementation plan](superpowers/plans/2026-03-28-khoa-rehearsal-tool.md) for the KHOA real-data integration roadmap (11 tasks, 3 parallel lanes).
