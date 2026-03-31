import { describe, it, expect } from 'vitest';
import { FishingSystem } from '../src/core/fishing';
import { WeatherClass, GrowthStage } from '../src/core/types';
import type { FishAgent, SimTime, WeatherState, TidalInfo } from '../src/core/types';

const mockAgent = (x: number, y: number, speciesId = 'black_bream'): FishAgent => ({
  id: 1,
  speciesId,
  position: { x, y, z: -3 },
  velocity: { x: 0, y: 0 },
  growthStage: GrowthStage.Adult,
  energy: 1,
  isActive: true,
});

const baseTime: SimTime = {
  timestamp: Date.now(),
  year: 2026,
  month: 3,
  day: 21,
  hour: 14,
  minute: 0,
  lunarMonth: 3,
  lunarDay: 3,
  moonPhase: 0.1,
};

const baseWeather: WeatherState = {
  pressure: 1013,
  temperature: 22,
  windDirection: 0,
  windSpeed: 3,
  humidity: 0.5,
  weatherClass: WeatherClass.Clear,
  waveHeight: 0.3,
  surfaceTemp: 22,
  bottomTemp: 17,
};

const baseTidal: TidalInfo = {
  waterLevel: 0.5,
  multtae: 3,
  isSari: false,
  isJogeum: false,
  direction: 'rising',
  currentForce: { x: 0, y: 0 },
};

describe('FishingSystem', () => {
  it('starts in idle state', () => {
    const fs = new FishingSystem();
    expect(fs.getState()).toBe('idle');
  });

  it('transitions idle -> casting -> waiting', () => {
    const fs = new FishingSystem();
    fs.cast(0, 0, 1000, 500);
    expect(fs.getState()).toBe('casting');
    // Advance past casting duration
    fs.update(0.6, [], baseTime, baseWeather, baseTidal, 1000, 500);
    expect(fs.getState()).toBe('waiting');
  });

  it('cancel returns to idle', () => {
    const fs = new FishingSystem();
    fs.cast(0, 0, 1000, 500);
    fs.cancel();
    expect(fs.getState()).toBe('idle');
  });

  it('strike during nibble -> hooked', () => {
    const fs = new FishingSystem();
    fs.cast(0, 0, 1000, 500);
    fs.update(0.6, [], baseTime, baseWeather, baseTidal, 1000, 500); // -> waiting
    // Simulate nibble by forcing state
    const agent = mockAgent(500, 250);
    // Access private fields for testing
    (fs as unknown as Record<string, unknown>)['state'] = 'nibble';
    (fs as unknown as Record<string, unknown>)['targetAgent'] = agent;
    (fs as unknown as Record<string, unknown>)['nibbleWindow'] = 2;
    fs.strike();
    expect(fs.getState()).toBe('hooked');
  });

  it('caught fish has valid species and size', () => {
    const fs = new FishingSystem();
    fs.cast(0, 0, 1000, 500);
    fs.update(0.6, [], baseTime, baseWeather, baseTidal, 1000, 500);
    const agent = mockAgent(500, 250, 'black_bream');
    (fs as unknown as Record<string, unknown>)['state'] = 'landing';
    (fs as unknown as Record<string, unknown>)['targetAgent'] = agent;
    (fs as unknown as Record<string, unknown>)['stateTimer'] = 0;
    fs.update(1.1, [], baseTime, baseWeather, baseTidal, 1000, 500);
    expect(fs.getState()).toBe('caught');
    const fish = fs.getCaughtFish();
    expect(fish).not.toBeNull();
    expect(fish!.speciesId).toBe('black_bream');
    expect(fish!.nameKo).toBe('\uAC10\uC131\uB3D4');
    expect(fish!.length).toBeGreaterThan(0);
    expect(fish!.weight).toBeGreaterThan(0);
  });

  it('hooked transitions to fighting after brief pause', () => {
    const fs = new FishingSystem();
    const agent = mockAgent(500, 250);
    (fs as unknown as Record<string, unknown>)['state'] = 'hooked';
    (fs as unknown as Record<string, unknown>)['stateTimer'] = 0;
    (fs as unknown as Record<string, unknown>)['targetAgent'] = agent;
    fs.update(0.4, [], baseTime, baseWeather, baseTidal, 1000, 500);
    expect(fs.getState()).toBe('fighting');
  });

  it('escaped transitions back to idle', () => {
    const fs = new FishingSystem();
    (fs as unknown as Record<string, unknown>)['state'] = 'escaped';
    (fs as unknown as Record<string, unknown>)['stateTimer'] = 0;
    fs.update(2.1, [], baseTime, baseWeather, baseTidal, 1000, 500);
    expect(fs.getState()).toBe('idle');
  });

  it('caught transitions back to idle', () => {
    const fs = new FishingSystem();
    (fs as unknown as Record<string, unknown>)['state'] = 'caught';
    (fs as unknown as Record<string, unknown>)['stateTimer'] = 0;
    fs.update(3.1, [], baseTime, baseWeather, baseTidal, 1000, 500);
    expect(fs.getState()).toBe('idle');
  });

  it('cast is ignored when not idle', () => {
    const fs = new FishingSystem();
    fs.cast(0, 0, 1000, 500);
    expect(fs.getState()).toBe('casting');
    fs.cast(10, 10, 1000, 500); // should be ignored
    expect(fs.getState()).toBe('casting');
  });

  it('low-energy fish have reduced bite rate compared to high-energy fish', () => {
    // Hook at world (0, 0) maps to grid (500, 250) in a 1000x500 grid
    const hookWorldX = 0;
    const hookWorldZ = 0;
    const gridW = 1000;
    const gridH = 500;
    // Hook grid position: floor((0 + 50) / 100 * 1000) = 500, floor((0 + 25) / 50 * 500) = 250

    // Test with low energy fish (1000 trials)
    let lowEnergyBites = 0;
    for (let i = 0; i < 1000; i++) {
      const fs1 = new FishingSystem();
      fs1.cast(hookWorldX, hookWorldZ, gridW, gridH);
      fs1.update(0.6, [], baseTime, baseWeather, baseTidal, gridW, gridH);
      const lowEnergyAgent = mockAgent(500, 250);
      lowEnergyAgent.energy = 0.1; // very low energy
      fs1.update(0.01, [lowEnergyAgent], baseTime, baseWeather, baseTidal, gridW, gridH);
      if (fs1.getState() === 'nibble') lowEnergyBites++;
    }

    // Test with high energy fish (1000 trials)
    let highEnergyBites = 0;
    for (let i = 0; i < 1000; i++) {
      const fs2 = new FishingSystem();
      fs2.cast(hookWorldX, hookWorldZ, gridW, gridH);
      fs2.update(0.6, [], baseTime, baseWeather, baseTidal, gridW, gridH);
      const highEnergyAgent = mockAgent(500, 250);
      highEnergyAgent.energy = 0.9; // very high energy
      fs2.update(0.01, [highEnergyAgent], baseTime, baseWeather, baseTidal, gridW, gridH);
      if (fs2.getState() === 'nibble') highEnergyBites++;
    }

    // High energy should have significantly more bites than low energy
    // With energy 0.9: 1.5x multiplier, with energy 0.1: 0.3x multiplier
    // Ratio should be roughly 5x (1.5 / 0.3)
    expect(highEnergyBites).toBeGreaterThan(lowEnergyBites * 2);
  });
});
