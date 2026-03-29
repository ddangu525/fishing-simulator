import { WeatherClass, WeatherState } from './types';

export interface WeatherInitParams {
  pressure?: number;
  temperature?: number;
  windDirection?: number;
  windSpeed?: number;
  humidity?: number;
  surfaceTemp?: number;
  bottomTemp?: number;
}

const SW_DIRECTION = (Math.PI * 5) / 4; // ~225 degrees, southwest

export class WeatherSystem {
  private pressure: number;
  private temperature: number;
  private windDirection: number;
  private windSpeed: number;
  private humidity: number;
  private surfaceTemp: number;
  private bottomTemp: number;
  private time: number = 0;

  constructor(init: WeatherInitParams = {}) {
    this.pressure = init.pressure ?? 1015;
    this.temperature = init.temperature ?? 22;
    this.windDirection = init.windDirection ?? SW_DIRECTION;
    this.windSpeed = init.windSpeed ?? 3;
    this.humidity = init.humidity ?? 0.6;
    this.surfaceTemp = init.surfaceTemp ?? 22;
    this.bottomTemp = init.bottomTemp ?? 17;
  }

  /**
   * Update weather state by dt seconds.
   * - Pressure: random walk with mean reversion to 1013 hPa
   * - Wind: derived from pressure deviation
   * - Humidity: coupled to pressure (low pressure -> higher humidity)
   * - Temperature: daily cycle
   */
  update(dt: number): void {
    this.time += dt;

    // If weather is forced, don't change parameters (only update time for temperature cycle)
    if (this.forcedClass !== null) {
      const dailyCycle = Math.sin((2 * Math.PI * this.time) / 86400);
      this.temperature = 22 + 5 * dailyCycle;
      return;
    }

    // Pressure: use externally managed value or random walk
    const meanPressure = 1013;
    if (this.externalPressure !== null) {
      this.pressure = this.externalPressure;
    } else {
      // Pressure random walk with mean reversion (Ornstein-Uhlenbeck style)
      const reversionRate = 0.0001; // per second
      const noiseAmplitude = 0.002; // hPa per second

      const pressureNoise = (Math.random() - 0.5) * 2 * noiseAmplitude * dt;
      const reversion = reversionRate * (meanPressure - this.pressure) * dt;
      this.pressure += reversion + pressureNoise;
      this.pressure = Math.max(900, Math.min(1100, this.pressure));
    }

    // Wind derived from pressure deviation
    const pressureDev = this.pressure - meanPressure;
    // Higher deviation from mean -> higher wind speed
    const baseWindSpeed = Math.max(0, Math.abs(pressureDev) * 0.15);
    const windNoise = (Math.random() - 0.5) * 0.5;
    this.windSpeed = Math.max(0, baseWindSpeed + windNoise);

    // Wind direction shifts based on pressure deviation
    const directionShift = pressureDev * 0.001;
    this.windDirection = ((this.windDirection + directionShift) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);

    // Humidity coupled to pressure: low pressure -> higher humidity
    const targetHumidity = Math.max(0, Math.min(1, 0.6 + (meanPressure - this.pressure) * 0.005));
    const humidityLag = 0.00005;
    this.humidity += humidityLag * (targetHumidity - this.humidity) * dt;
    this.humidity = Math.max(0, Math.min(1, this.humidity));

    // Daily temperature cycle (period = 86400s)
    const dailyCycle = Math.sin((2 * Math.PI * this.time) / 86400);
    this.temperature = 22 + 5 * dailyCycle;
  }

  /**
   * Classify weather from current pressure and humidity.
   * Priority (highest first): Typhoon -> Storm -> Rainy -> Cloudy -> Clear
   */
  private classifyWeather(): WeatherClass {
    if (this.forcedClass !== null) return this.forcedClass;
    if (this.pressure < 960 && this.windSpeed > 20) {
      return WeatherClass.Typhoon;
    }
    if (this.pressure < 1000 && this.humidity > 0.8) {
      return WeatherClass.Storm;
    }
    if (this.humidity > 0.75) {
      return WeatherClass.Rainy;
    }
    if (this.humidity > 0.6) {
      return WeatherClass.Cloudy;
    }
    return WeatherClass.Clear;
  }

  /**
   * Significant wave height (simplified):
   * Hs ≈ 0.0016 * sqrt(fetchLength) * windSpeed
   * Using fetchLength = 5000 m
   */
  private calculateWaveHeight(): number {
    return 0.0016 * Math.sqrt(5000) * this.windSpeed;
  }

  private externalPressure: number | null = null;
  private forcedClass: WeatherClass | null = null;

  /** Force weather to a specific class. Locks until a different class is forced or cleared. */
  forceWeather(wc: WeatherClass): void {
    this.forcedClass = wc;
    switch (wc) {
      case WeatherClass.Clear:
        this.pressure = 1020; this.humidity = 0.4; this.windSpeed = 2; break;
      case WeatherClass.Cloudy:
        this.pressure = 1010; this.humidity = 0.65; this.windSpeed = 5; break;
      case WeatherClass.Rainy:
        this.pressure = 1005; this.humidity = 0.8; this.windSpeed = 8; break;
      case WeatherClass.Storm:
        this.pressure = 990; this.humidity = 0.9; this.windSpeed = 15; break;
      case WeatherClass.Typhoon:
        this.pressure = 950; this.humidity = 0.95; this.windSpeed = 25; break;
    }
  }

  /** Set external pressure (e.g., from PressureSystem). Locks pressure to this value during update(). */
  setPressure(p: number): void {
    this.externalPressure = p;
    this.pressure = p;
  }

  /** Override surface temperature with real data (e.g., KHOA). Bottom = surface - 4°C. */
  setWaterTemp(surfaceTemp: number): void {
    this.surfaceTemp = surfaceTemp;
    this.bottomTemp = surfaceTemp - 4;
  }

  getState(): WeatherState {
    return {
      pressure: this.pressure,
      temperature: this.temperature,
      windDirection: this.windDirection,
      windSpeed: this.windSpeed,
      humidity: this.humidity,
      weatherClass: this.classifyWeather(),
      waveHeight: this.calculateWaveHeight(),
      surfaceTemp: this.surfaceTemp,
      bottomTemp: this.bottomTemp,
    };
  }
}
