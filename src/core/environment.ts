import { WaterTempSystem } from './water-temp';
import { CurrentField } from './current-field';
import { PressureSystem } from './pressure';
import { getSunTimes } from './astronomy';
import { TerrainGrid } from './terrain';

function seaweedTempMultiplier(surfaceTemp: number): number {
  if (surfaceTemp < 5) return 0.1;
  if (surfaceTemp < 10) return 0.3;
  if (surfaceTemp < 15) return 0.7;
  if (surfaceTemp < 22) return 1.0;
  if (surfaceTemp < 26) return 0.6;
  return 0.2;
}

export class EnvironmentSystem {
  private waterTemp: WaterTempSystem;
  private currentField: CurrentField;
  private pressure: PressureSystem;
  private lat: number;
  private lng: number;
  private cachedSunTimes: { rise: number; set: number; dawn: number; dusk: number };
  private cachedSeaweedMult = 1.0;

  constructor(
    monthlyTemp: number[],
    terrain: TerrainGrid,
    floodDirection: number,
    lat: number,
    lng: number,
    gridWidth: number,
    gridHeight: number,
  ) {
    this.waterTemp = new WaterTempSystem(monthlyTemp, terrain);
    this.currentField = new CurrentField(terrain, floodDirection, gridWidth, gridHeight);
    this.pressure = new PressureSystem(Math.floor(Date.now() / 86400000));
    this.lat = lat;
    this.lng = lng;
    this.cachedSunTimes = { rise: 6, set: 18, dawn: 5.5, dusk: 18.5 };
  }

  onDateChange(date: Date): void {
    this.waterTemp.setDate(date);
    const sun = getSunTimes(date, this.lat, this.lng);
    this.cachedSunTimes = {
      rise: sun.rise,
      set: sun.set,
      dawn: sun.rise - 0.5,
      dusk: sun.set + 0.5,
    };
    const daysSinceEpoch = Math.floor(date.getTime() / 86400000);
    this.pressure = new PressureSystem(daysSinceEpoch);
    this.cachedSeaweedMult = seaweedTempMultiplier(this.waterTemp.getSurfaceTemp());
  }

  onWeatherUpdate(windSpeed: number, _pressure: number): void {
    this.waterTemp.setWindSpeed(windSpeed);
    this.cachedSeaweedMult = seaweedTempMultiplier(this.waterTemp.getSurfaceTemp());
  }

  updateCurrentField(tidalRate: number, direction: 'rising' | 'falling'): void {
    this.currentField.update(tidalRate, direction);
  }

  getWaterTemp(gridX: number, gridZ: number, depthM: number): number {
    return this.waterTemp.getTemp(gridX, gridZ, depthM);
  }

  getSurfaceTemp(): number {
    return this.waterTemp.getSurfaceTemp();
  }

  getCurrentVector(gridX: number, gridZ: number): { vx: number; vz: number } {
    return this.currentField.getVector(gridX, gridZ);
  }

  getVelocityArrays(): { vx: Float32Array; vz: Float32Array } {
    return this.currentField.getVelocityArrays();
  }

  getPressureTrend(epochSec: number): { current: number; delta24h: number } {
    return this.pressure.getTrend(epochSec);
  }

  getSunTimes(): { rise: number; set: number; dawn: number; dusk: number } {
    return this.cachedSunTimes;
  }

  getSeaweedTempMultiplier(): number {
    return this.cachedSeaweedMult;
  }
}
