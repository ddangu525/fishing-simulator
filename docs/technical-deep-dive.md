# Technical Deep Dive: How the Fishing Simulator Works

*A detailed guide to every simulation system — written so you don't need a CS degree to understand it.*

---

## Table of Contents

1. [The Big Picture](#1-the-big-picture)
2. [Tides: Why the Water Moves](#2-tides-why-the-water-moves)
3. [Weather: Pressure Makes Everything Happen](#3-weather-pressure-makes-everything-happen)
4. [Astronomy: Where the Sun and Moon Actually Are](#4-astronomy-where-the-sun-and-moon-actually-are)
5. [The Lunar Calendar & 물때](#5-the-lunar-calendar--물때)
6. [Underwater Terrain: Building the Seabed](#6-underwater-terrain-building-the-seabed)
7. [Fish AI: Why Fish Do What They Do](#7-fish-ai-why-fish-do-what-they-do)
8. [The Ecosystem: Seaweed, Plankton, and the Food Web](#8-the-ecosystem-seaweed-plankton-and-the-food-web)
9. [Sound: Making an Ocean from Math](#9-sound-making-an-ocean-from-math)
10. [The Sky: 24 Hours of Color](#10-the-sky-24-hours-of-color)
11. [Strategy Scoring: When Should You Fish?](#11-strategy-scoring-when-should-you-fish)
12. [How Everything Connects](#12-how-everything-connects)
13. [Why These Technology Choices?](#13-why-these-technology-choices)

---

## 1. The Big Picture

This simulator doesn't use pre-recorded animations or scripted events. Instead, it models the **actual physics and biology** that drive a real ocean, and lets the results emerge naturally. The weather creates waves. The moon creates tides. The tides move plankton. The plankton attract fish. The fish behave according to their species. Everything is connected, just like in nature.

The simulation runs at ~60 frames per second. Every frame:
1. Weather evolves (pressure drifts, wind changes)
2. Tidal level is recalculated from harmonic analysis
3. Ecology updates (seaweed grows, plankton drifts with currents)
4. Each fish makes an individual decision about where to move
5. The 3D scene renders the result

Nothing is faked. If a fish is near a reef at dawn during spring tide, it's because the simulation put it there through the same forces that would in real life.

---

## 2. Tides: Why the Water Moves

### The Real Science

Tides are caused by the gravitational pull of the Moon and Sun on Earth's oceans. But the reality is complicated — the ocean doesn't just rise and fall uniformly. Different gravitational effects create overlapping waves with different periods. Oceanographers break these down into **harmonic constituents** — individual waves that, when added together, recreate the actual tidal pattern.

### How We Simulate It

We use the **five most important** tidal constituents:

| Name | What causes it | Period | Amplitude |
|------|---------------|--------|-----------|
| **M2** | Moon's gravity (main cycle) | 12h 25min | 0.95m |
| **S2** | Sun's gravity (main cycle) | 12h exactly | 0.35m |
| **K1** | Combined moon+sun (daily cycle) | 23h 56min | 0.20m |
| **O1** | Moon's gravity (daily cycle) | 25h 49min | 0.15m |
| **N2** | Moon's elliptical orbit | 12h 39min | 0.18m |

To get the water level at any moment, we simply add up all five waves:

```
Water Level = 0.95×cos(M2 wave) + 0.35×cos(S2 wave) + 0.20×cos(K1 wave) + ...
```

This produces a realistic tidal pattern where:
- Two high tides per day (~12.4 hours apart, because of M2)
- Spring tides occur when M2 and S2 align (full/new moon)
- Neap tides occur when they oppose each other (quarter moon)
- No two days are exactly the same

### Why This Is the Right Approach

Real tide prediction stations use the same method, just with 30+ constituents instead of 5. Our 5 constituents capture ~95% of the tidal variation. More importantly, this mathematical model means we can calculate the tide at **any point in time** — past, present, or future — with a single formula. No lookup tables needed.

### Regional Differences (A Critical Detail)

Korean seas have dramatically different tidal ranges:
- **West coast (서해)**: 9-meter range! (M2 amplitude: 0.95m)
- **South coast (남해)**: 3-meter range (M2 amplitude: 0.50m)
- **East coast (동해)**: 0.2-meter range (M2 amplitude: 0.07m — almost nothing!)

If we used the same tidal constants for all locations, Pohang (east coast) would show absurdly large tides. The simulator uses different constituent amplitudes for each coast, matching real oceanographic data.

### Code Location
`src/core/tidal.ts` — The `HarmonicTidalSystem` class, `REGIONAL_CONSTITUENTS` map, and `RealTidalSystem` (for real KHOA data when available).

---

## 3. Weather: Pressure Makes Everything Happen

### The Real Science

Weather is fundamentally driven by **atmospheric pressure**. Low pressure brings clouds and rain. High pressure brings clear skies. Wind is caused by pressure differences. Waves are caused by wind. Humidity rises when pressure drops. Everything cascades from pressure.

### How We Simulate It

We use an **Ornstein-Uhlenbeck process** — a fancy name for "random drift with a tendency to return to normal."

Think of it like a rubber band attached to "average" (1013 hPa). The pressure wanders randomly, but the further it drifts from average, the stronger the pull back. This creates realistic weather patterns that:
- Change gradually (no instant jumps from clear to typhoon)
- Tend toward normal conditions (most days are average)
- Occasionally produce extreme events (rare but possible low pressure = storms)

```
New Pressure = Old Pressure
             + pull toward 1013 hPa (slow)
             + random noise (small)
```

### How Weather Classification Works

Once we have pressure and humidity, we classify weather by severity:

| Condition | Triggers When |
|-----------|--------------|
| **Typhoon** | Pressure < 960 hPa AND wind > 20 m/s |
| **Storm** | Pressure < 1000 hPa AND humidity > 80% |
| **Rainy** | Humidity > 75% |
| **Cloudy** | Humidity > 60% |
| **Clear** | Default (everything else) |

Everything else derives from these:
- **Wind speed** = how far pressure is from normal × 0.15
- **Humidity** = pressure deviation × 0.005 + 0.6
- **Wave height** = 0.0016 × √(5000) × wind speed (simplified oceanographic formula)
- **Temperature** = 22°C + 5°C × daily sine cycle (warm at noon, cool at midnight)

### Why This Works Well

The Ornstein-Uhlenbeck process is used in real financial modeling and physics because it produces realistic "wandering" behavior. For our purposes, it means weather feels natural — you might get three cloudy days in a row, then a beautiful clear morning, then an afternoon storm. Each playthrough is different.

### Code Location
`src/core/weather.ts` — The `WeatherSystem` class with `update()` method and `classifyWeather()`.

---

## 4. Astronomy: Where the Sun and Moon Actually Are

### The Real Science

The Sun's position in the sky depends on:
1. Your **latitude** (how far north/south you are)
2. The **time of year** (Earth's axial tilt of 23.45° causes seasons)
3. The **time of day** (Earth's rotation)

The Moon's position also depends on its orbital phase and 5.14° orbital inclination.

### How We Simulate It

For the **Sun**, we calculate:

1. **Solar declination** (how high the sun gets) — This is 23.45° × sin(day of year), giving us the seasonal arc. In summer, the sun is high; in winter, low.

2. **Hour angle** — How far through its daily arc the sun is. At solar noon it's directly south. We convert this using the **equation of time** (a correction for Earth's elliptical orbit).

3. **Altitude and azimuth** — Using spherical trigonometry:
   ```
   sin(altitude) = sin(latitude) × sin(declination) + cos(latitude) × cos(declination) × cos(hour angle)
   ```

This means the simulator shows the correct sun position for **each of the 6 fishing locations**. Geoje Island (34.88°N) sees a higher sun than Ulleungdo (37.50°N). Sunrise is earlier at Pohang (east coast, 129.57°E) than at Jeju (126.57°E).

For the **Moon**, we use a simplified model based on the moon's phase offset from the sun's position. Full moon rises at sunset, new moon rises at sunrise, and everything in between is interpolated.

### Why This Matters for Fishing

This isn't just cosmetic. The astronomy system feeds into:
- **Fish behavior** (many species are more active at dawn/dusk)
- **Tidal calculations** (spring tides align with full/new moon)
- **Lighting** (affects what the fisherman can see)
- **Strategy scoring** ("best time to fish" depends on sunrise)

### Code Location
`src/core/astronomy.ts` — Solar/lunar position formulas, `getSunTimes()`, `getMoonTimes()`.

---

## 5. The Lunar Calendar & 물때

### Why Korean Fishing Needs the Lunar Calendar

Korean fishermen don't think in terms of "high tide at 3:47 PM." They think in terms of **물때 (multtae)** — a 15-phase tidal calendar that repeats twice per lunar month. This system is deeply embedded in Korean fishing culture because it predicts tidal current strength, which directly affects fish behavior.

### How 물때 Works

The lunar month (~29.5 days) is divided into two 15-day cycles:

| 물때 | Days 1-7 | Days 7-8 | Days 9-13 | Days 14-15 |
|------|----------|----------|-----------|------------|
| Phase | Building current | **사리 (Spring tide)** | Weakening | **조금 (Neap tide)** |
| Current | Increasing | **Strongest** | Decreasing | **Weakest** |
| Fishing | Getting better | **Peak fishing** | Getting quieter | Slow fishing |

**사리 (sari)** at phases 7-8 = maximum tidal range, strongest currents, most fish activity
**조금 (jogeum)** at phases 14-15 = minimum tidal range, weakest currents, slow fishing

### How We Simulate It

1. **Solar-to-lunar conversion**: We know that January 11, 2024 was a new moon. From any given date, we count days since that reference point and divide by the synodic month (29.53059 days) to find the current lunar day.

2. **물때 calculation**: `multtae = ((lunarDay - 1) mod 15) + 1` — simply maps lunar day 1-30 to multtae 1-15 (repeating twice).

3. **Moon phase**: `phase = (days since new moon mod 29.53059) / 29.53059` — gives 0.0 (new) to 0.5 (full) to 1.0 (new again).

### Why This Is Important

Every experienced Korean fisherman checks 물때 before deciding when to go fishing. By including this in the simulator, we're teaching the same decision-making framework that real fishermen use. The strategy panel shows how 물때 affects each species' score.

### Code Location
`src/core/lunar.ts` — `solarToLunar()`, `getMoonPhase()`, `createSimTime()`.

---

## 6. Underwater Terrain: Building the Seabed

### The Real Geology

Each of our 6 fishing locations has distinctive geology:
- **Geoje Island**: Sedimentary rock (sandstone/mudstone), gradual slopes, developed reef systems
- **Jeju Seogwipo**: Basalt from volcanic activity, steep drop-offs (like a cliff underwater)
- **Ulleungdo**: Volcanic island — the seafloor drops to 40 meters almost immediately

### How We Build It

The terrain is a **grid** (1000×500 cells, each representing 0.1m = total area 100m × 50m). Each cell stores:
- **Depth** (meters below sea level, negative numbers)
- **Cell type** (fluid = water, solid = rock, sand)

We build each location's terrain using:

1. **Base slope**: Each location has a characteristic depth profile. Jeju uses an exponential curve (steep cliff), Pohang uses a linear slope (gradual), Ulleungdo uses cubic (extreme cliff).

2. **Rocky coastline generator**: A function called `buildRockShore()` creates irregular peninsulas jutting into the sea — this is what 갯바위 looks like. It generates 3-5 rocky outcrops with parabolic shapes and scatters boulders near shore.

3. **Underwater features**:
   - **수중여 (Submerged reefs)**: Dome-shaped elevations on the seafloor. Fish congregate in the current shadow behind these.
   - **골 (Channels)**: Narrow gullies with faster current flow. Fish wait at channel mouths.
   - **턱 (Ledges)**: Sudden depth changes — flat shelves that drop off sharply.
   - **모래밭 (Sand patches)**: Flat sandy areas between rock formations.

4. **Noise functions**: Fractal brownian motion (multi-octave noise) adds natural-looking variation. No two rocks look identical.

### Why Grid-Based

A grid is computationally simple — checking "what's at position X,Y?" is instant (just an array lookup). This matters when 200+ fish agents each need to query the terrain multiple times per frame.

### Code Location
`src/core/terrain.ts` — `TerrainGrid` class. `src/data/locations.ts` — All 6 location terrain builders.

---

## 7. Fish AI: Why Fish Do What They Do

### The Core: Boids Algorithm

Each fish is an independent **agent** that makes its own decisions every frame. The base behavior uses the **Boids algorithm** (invented by Craig Reynolds in 1986), which creates realistic flocking from three simple rules:

1. **Cohesion**: Steer toward the average position of nearby fish of the same species. "Stay with the group."
2. **Separation**: Steer away from fish that are too close. "Don't bump into anyone."
3. **Wander**: Add a bit of randomness. "Explore a little."

With just these three rules, you get schools of mackerel moving in coordinated waves, pairs of black bream patrolling a reef, and solitary sea bass cruising through open water.

### Layered on Top: Real Fish Behavior

#### Predator-Prey Dynamics
- **Carnivores** (sea bass, red bream) detect smaller/slower fish within 2× their sensing range and **chase them**
- **Prey** detect faster predators within 1.5× their sensing range and **flee**
- This creates emergent scenes: a sea bass charges into a school of halfbeak, they scatter, reform, and the bass circles back

#### Food Tracking
- **Herbivores** (mullet, girella) sense seaweed density in 4 directions and steer toward the densest patch
- **Filter feeders** (surf perch) track plankton concentration on a 3-cell radius and swim toward blooms
- **Omnivores** do both
- This means fish naturally concentrate where food is — near reefs (seaweed) and in current-fed areas (plankton)

#### Weather Response
Each weather condition triggers different behaviors:

| Weather | Behavior |
|---------|----------|
| **Clear** | Normal activity (1.0× speed) |
| **Cloudy** | Slightly more active (1.2×) — less light = less cautious |
| **Rain** | Predators get aggressive (1.5×), prey hide (0.8×) |
| **Storm** | Only 60% of fish stay active, rest hide in reef shelter |
| **Typhoon** | ALL fish go inactive, seek deep water (-8m) or reef shelter |

#### Day/Night Cycle
- **Diurnal species** (most fish): Active 06:00-20:00, rest at night
- **Nocturnal species** (rockfish, octopus): Active 20:00-06:00, hide during day
- **Dawn/dusk**: Both types overlap — this is why experienced fishermen target these windows

#### Terrain Preference
Fish actively seek terrain matching their species preference:
- Reef-lovers (rockfish, black bream) steer toward shallow rocky areas
- Open-water fish (mackerel, horse mackerel) prefer deeper, unobstructed water
- If a fish touches solid ground, it gets pushed back toward water

### Why This Creates Realism

None of these behaviors are scripted. A fish doesn't "decide" to go to a reef at 6 AM — it goes because:
1. It's dawn, so the diurnal activity kicks in
2. Its species prefers reef terrain
3. Seaweed grows on reefs, attracting herbivores
4. Herbivores attract the carnivore (predator-prey chase)

The result is the same pattern a real fisherman observes, but emerging from rules rather than scripts.

### Species Parameters

Each of the 23 species has 15+ parameters:

| Parameter | Example: Black Bream | Example: Rockfish |
|-----------|---------------------|-------------------|
| Speed | 5 (moderate) | 4 (slow) |
| School size | 3 (small groups) | 10 (large schools) |
| Sensing radius | 8m | 7m |
| Depth range | 2-50m | 3-40m |
| Temperature | 15-23°C | 10-20°C |
| Season | Mar-Jun, Sep-Dec | Jan-Apr, Oct-Dec |
| Active at night | No | **Yes** |
| Food type | Omnivore | Carnivore |
| Terrain preference | Reef, rocky | Reef, crevice |
| Initial population | 80 | 120 |

### Code Location
`src/core/fish.ts` — `AgentSystem` class with Boids, predator-prey, and food-tracking logic.
`src/data/fish-species.ts` — All 23 species with parameters.

---

## 8. The Ecosystem: Seaweed, Plankton, and the Food Web

### Seaweed (해조류)

Seaweed grows on rocky surfaces using a **logistic growth model** — the same equation used in ecology textbooks:

```
Growth = rate × current_density × (1 - current_density / capacity)
```

This means:
- Small amounts of seaweed grow quickly (plenty of room)
- Dense seaweed grows slowly (running out of space)
- Maximum density is capped (carrying capacity = 0.8)

Seaweed starts on solid rock surfaces and adjacent cells, then grows outward over time. It never appears in open water or sand.

### Plankton (플랑크톤)

Plankton is more dynamic:

1. **Production**: Seaweed releases plankton into the water (rate: 0.002 per second per unit of seaweed)
2. **Advection**: Plankton drifts with ocean currents — we use **semi-Lagrangian advection**, which traces each plankton cell backward along the current to find where its concentration came from
3. **Decay**: Plankton slowly dies off (0.001 per second) if not replenished

This creates a realistic pattern: plankton is densest near reefs (where seaweed produces it) and stretches out in the direction of the current, forming plankton "plumes."

### Why This Matters

The ecosystem isn't just visual — it drives fish behavior:
- Herbivorous fish (mullet, girella) navigate toward seaweed
- Filter feeders (surf perch, barnacles) navigate toward plankton
- Predators follow the herbivores
- The whole food web concentrates around productive reefs

### Code Location
`src/core/ecology.ts` — `EcologySystem` class with seaweed growth and plankton advection.

---

## 9. Sound: Making an Ocean from Math

### Zero Audio Files

The entire soundscape — waves crashing, wind howling, reels clicking, fish splashing — is generated mathematically using the **Web Audio API**. No sound files are loaded. Everything is created from basic building blocks:

### Wave Sounds
- Start with **white noise** (random numbers, like TV static)
- Apply a **brown noise filter** (each sample = 98% of previous + 2% of new noise) — this removes high frequencies, creating a deep rumbling sound
- Add a **low-pass filter** at 250 Hz — only deep sounds pass through
- Modulate volume with a **sine wave at 0.15 Hz** (one cycle every 7 seconds) — this creates the rhythm of waves rolling in and out
- Volume scales with wave height and wind speed — calm days are quieter

### Wind Sounds
- White noise through a **bandpass filter** at 1200 Hz — creates a whistling/whooshing sound
- Volume proportional to wind speed — typhoon wind is very loud, calm day is nearly silent

### Sound Effects

| Sound | How It's Made |
|-------|---------------|
| **Bite alert** | A pure sine wave at 880 Hz (high A), lasting 150ms, with rapid volume decay |
| **Splash** | Burst of white noise, 200ms, volume drops as a square curve (loud start, fast fade) |
| **Reel click** | Square wave at 2000 Hz, just 50ms — a sharp "tick" sound |
| **Catch fanfare** | Four sine waves played in sequence: C5→E5→G5→C6 (a C major arpeggio), each 250ms, staggered by 120ms |

### Why Procedural Audio

1. **Bundle size**: Zero audio files means the entire simulator is one JavaScript bundle. No loading screens for sounds.
2. **Dynamic**: Wave volume responds to actual weather conditions in real-time. You can't do that with pre-recorded loops.
3. **Simplicity**: The Web Audio API is built into every browser — no libraries needed.

### Code Location
`src/audio/sound-system.ts` — `SoundSystem` class with ambient generation and event triggers.

---

## 10. The Sky: 24 Hours of Color

### The Challenge

A realistic sky changes color continuously throughout the day. Dawn isn't just "orange" — it transitions through deep indigo, purple-blue, orange-pink, warm gold, and finally bright blue. Each transition takes 30-60 minutes.

### How We Do It

We define **9 color stages** and smoothly blend between them:

| Time | Stage | Color | What's Happening |
|------|-------|-------|-----------------|
| 00:00-04:30 | Deep night | Dark navy (#080e1a) | Stars visible, moon dominant |
| 04:30-05:30 | Pre-dawn | Purple-blue (#2a2040) | First hint of light on horizon |
| 05:30-06:30 | Sunrise | Orange (#cc6633) | Sun breaks the horizon |
| 06:30-08:00 | Morning | Sky blue (#6699cc) | Color settles into daytime |
| 08:00-16:00 | Full day | Bright blue (#5599dd) | Peak daylight |
| 16:00-17:00 | Pre-sunset | Warm blue | Starting to shift |
| 17:00-18:00 | Sunset | Orange-red (#dd7733) | Sun descends |
| 18:00-19:00 | Twilight | Purple (#553355) | Sun below horizon, afterglow |
| 19:00-20:00 | Dusk | Dark blue (#1a1830) | Fading to night |

Between each stage, colors are **linearly interpolated** — each RGB channel transitions smoothly:
```
blended_red = start_red + (end_red - start_red) × progress
```

### Weather Overlay

Bad weather darkens and desaturates the sky:
- **Cloudy**: 30% blend toward gray
- **Rainy**: 50% blend toward dark gray
- **Storm**: 70% blend toward very dark
- **Typhoon**: 80% blend toward near-black

### Sun Rendering
- A yellow sphere (5m radius) positioned using the astronomy calculations
- A larger transparent glow sphere (12m radius) for the halo effect
- Color shifts to orange when altitude is low (sunrise/sunset)

### Moon Rendering
This was the hardest visual element — we went through **4 iterations** to get it right:
1. ~~SVG path~~ (too blocky)
2. ~~Canvas arc~~ (wrong crescent shape)
3. ~~Pixel-by-pixel~~ (correct but slow)
4. **Canvas Sprite texture** (correct AND fast)

The moon is drawn on a 64×64 pixel canvas. For each pixel, we calculate whether it's on the lit or dark side using an **elliptical terminator**:
```
terminator_x = cos(phase × 2π) × disk_half_width
```
This correctly produces every phase from thin crescent to full moon.

### Stars
200 points scattered on the upper hemisphere, visible only at night (20:00-05:00) with smooth fade at dusk and dawn.

### Code Location
`src/render3d/sky-system.ts` — `SkySystem` class with all sky, sun, moon, star, and cloud rendering.

---

## 11. Strategy Scoring: When Should You Fish?

### The Scoring System

The strategy analyzer calculates a **0-100 score** for each species based on current conditions. It considers 6 factors:

| Factor | Max Points | What It Measures |
|--------|-----------|-----------------|
| **Season** | +30 | Is this species active this month? (0 if not) |
| **Water temperature** | +20 | How close is the water to this species' ideal range? |
| **Time of day** | +20 | Dawn/dusk bonus for diurnal species, night bonus for nocturnal |
| **Tidal conditions** | +15 | 사리 (spring tide) = bonus, 조금 (neap) = penalty |
| **Weather** | -30 to +5 | Storm = huge penalty, clear = small bonus |
| **Moon phase** | +8 | Near full/new moon = bonus (stronger currents) |

### 24-Hour Forecast

The new forecast panel (P key) runs this scoring for **every hour of the day**, for all 23 species. That's 552 calculations (23 × 24), but since it's just arithmetic, it takes less than 10 milliseconds.

The result shows:
- **Best time highlight**: "★ Best: 05:00 감성돔 82점"
- **Top 5 species**: Each with a mini timeline bar showing activity across 24 hours
- **Peak factors**: Why that species scores high at that time

### The Disclaimer

The scoring coefficients (how much weight each factor gets) are based on fishing knowledge but haven't been validated against real catch data. That's why the panel shows "⚠ 참고용 추정치" (reference estimate). The educational value is in showing **which factors matter**, not the exact numbers.

### Code Location
`src/core/strategy.ts` — `StrategyAnalyzer` class with `analyze()` and `analyze24h()`.

---

## 12. How Everything Connects

Here's the full dependency map — every arrow means "this system's output feeds into that system's input":

```
                    ┌─────────────┐
                    │  ASTRONOMY   │ (sun/moon position from date + coordinates)
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌──────────┐
        │   SKY    │ │ LIGHTING │ │  LUNAR   │
        │ (colors) │ │(shadows) │ │(calendar)│
        └──────────┘ └──────────┘ └────┬─────┘
                                       │
                                       ▼
        ┌──────────┐            ┌──────────┐
        │ WEATHER  │            │  TIDES   │ (물때, water level, currents)
        │(pressure,│            └────┬─────┘
        │ wind,    │                 │
        │ waves)   │    ┌────────────┼────────────┐
        └────┬─────┘    ▼            ▼            ▼
             │    ┌──────────┐ ┌──────────┐ ┌──────────┐
             │    │  WATER   │ │ ECOLOGY  │ │  FISH    │
             │    │ (surface │ │(seaweed, │ │  (AI     │
             │    │  height) │ │ plankton)│ │ behavior)│
             │    └──────────┘ └────┬─────┘ └────┬─────┘
             │                      │            │
             └──────────┬───────────┘            │
                        ▼                        ▼
                  ┌──────────┐            ┌──────────┐
                  │  SOUND   │            │ STRATEGY │
                  │ (ambient │            │ (scoring,│
                  │  levels) │            │ forecast)│
                  └──────────┘            └──────────┘
```

### Example Chain: Why Fishing Is Good at Dawn During Spring Tide

1. **Astronomy** → It's 5:30 AM, sun is just below the horizon
2. **Sky** → Orange sunrise colors, increasing light
3. **Lunar** → It's lunar day 7 → **물때 = 7물 (사리/spring tide)**
4. **Tides** → All 5 harmonics are near-aligned → strong tidal current, high water level
5. **Ecology** → Strong current carries plankton from reefs into open water
6. **Fish** → Dawn activates diurnal species + strong current concentrates baitfish + predators become active
7. **Strategy** → Season(+30) + Temperature(+15) + Dawn(+20) + Sari(+15) + Clear(+5) = **85 points**

Every link in this chain is simulated, not hardcoded.

---

## 13. Why These Technology Choices?

### TypeScript (Language)

**What**: A stricter version of JavaScript with type checking.
**Why**: When you have 10+ interconnected systems (tides feeding into fish feeding into ecology), bugs in one system cascade everywhere. TypeScript catches "you're passing wind speed where water level was expected" at compile time, not at runtime when a fish flies into the sky.

### Three.js (3D Rendering)

**What**: A JavaScript library that talks to the GPU (graphics card) through WebGL.
**Why**: We need to render 200+ fish meshes, animated water, sky with stars, weather particles, and terrain — all at 60fps. Three.js handles the GPU communication so we can focus on *what* to render, not *how*.

### Vite (Build Tool)

**What**: A fast JavaScript bundler and development server.
**Why**: During development, code changes appear in the browser in <100ms. When building for production, it compresses everything into a single optimized file. The entire simulator is one 657KB JavaScript file.

### Web Audio API (Sound)

**What**: Browser-native audio synthesis — generate sound from math.
**Why**: No audio files to load = instant startup, zero download overhead, and dynamic sounds that respond to real-time conditions. The wave sound actually gets louder when waves get bigger.

### Vercel (Deployment)

**What**: A hosting platform that deploys automatically when code is pushed.
**Why**: Push code → site updates in ~30 seconds. No servers to maintain. The live demo at fishing-simulator-flax.vercel.app is always the latest version.

### Vitest (Testing)

**What**: A fast test runner for TypeScript.
**Why**: 99 automated tests verify that tides oscillate correctly, fish stay in water, lunar calculations match known dates, etc. When we change one system, tests catch if it breaks another.

### LBM D2Q9 in Web Worker (Fluid Simulation)

**What**: Lattice Boltzmann Method — a particle-based fluid simulation running on a separate CPU thread.
**Why**: Ocean currents aren't just "water flows left." They interact with underwater terrain, creating eddies behind reefs and acceleration through channels. LBM simulates this physically. Running it in a Web Worker means it doesn't slow down the main 60fps rendering.

### No External Audio/Image Files

**What**: Everything is generated programmatically — no `.mp3`, `.png`, or `.jpg` files.
**Why**: The entire simulator is a single HTML file + one JS bundle. It loads in seconds, works offline after first visit, and has no CDN dependencies. The moon texture is drawn with Canvas. The sounds are synthesized with oscillators. The terrain is built from noise functions.

---

## Closing Thoughts

This simulator's philosophy is **"simulate the cause, render the effect."** We don't animate fish swimming in pre-designed patterns — we simulate water temperature, currents, food distribution, and predator threats, then let each fish decide for itself where to go. We don't script weather transitions — we simulate atmospheric pressure and derive everything else.

The result is a system where every playthrough is unique, where the connections between systems create emergent realism, and where the educational value comes not from text explanations but from *seeing the ocean work*.

---

*Built by [Sangwoo Park](https://github.com/ddangu525) from an idea by [Cyan Jo](https://github.com/KUcyans), with [Claude](https://anthropic.com) as co-developer.*
