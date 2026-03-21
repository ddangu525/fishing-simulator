/**
 * Solar & lunar position calculator.
 *
 * Given a date/time and geographic coordinates, returns altitude (elevation
 * above horizon) and azimuth (compass bearing from north, clockwise) for
 * the sun and moon.
 *
 * Uses standard astronomical formulas — accurate to ~1° for the sun,
 * ~5° for the moon (simplified model).
 */

const DEG = Math.PI / 180;

/** Default location: Geoje-do, South Korea */
export const DEFAULT_LAT = 34.88;
export const DEFAULT_LNG = 128.62;

export interface CelestialPosition {
  /** Altitude: angle above horizon in radians (negative = below horizon) */
  altitude: number;
  /** Azimuth: compass bearing from north, clockwise, in radians (0=N, PI/2=E) */
  azimuth: number;
}

/**
 * Day of year (1-366) from a Date object.
 */
function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  const diff = d.getTime() - start.getTime();
  return Math.floor(diff / 86_400_000);
}

/**
 * Solar declination angle (radians).
 * Approximation using the "simple" formula.
 */
function solarDeclination(dayNum: number): number {
  return 23.45 * DEG * Math.sin(((360 / 365) * (dayNum + 284)) * DEG);
}

/**
 * Equation of time correction (minutes).
 * Approximation for solar noon offset.
 */
function equationOfTime(dayNum: number): number {
  const b = ((360 / 365) * (dayNum - 81)) * DEG;
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
}

/**
 * Calculate sun position (altitude, azimuth) for a given time and location.
 */
export function getSunPosition(
  date: Date,
  lat: number = DEFAULT_LAT,
  lng: number = DEFAULT_LNG,
): CelestialPosition {
  const doy = dayOfYear(date);
  const decl = solarDeclination(doy);
  const latRad = lat * DEG;

  // Solar time
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60;
  const eot = equationOfTime(doy);
  // Time zone offset from longitude (not DST-aware, pure solar)
  const solarNoonOffset = lng / 15; // hours from UTC
  const solarTime = utcHours + solarNoonOffset + eot / 60;
  const hourAngle = ((solarTime - 12) * 15) * DEG; // 15° per hour

  // Altitude
  const sinAlt = Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  // Azimuth
  const cosAz = (Math.sin(decl) - Math.sin(altitude) * Math.sin(latRad)) /
    (Math.cos(altitude) * Math.cos(latRad));
  let azimuth = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  // Azimuth is measured from north; afternoon = west side
  if (hourAngle > 0) azimuth = 2 * Math.PI - azimuth;

  return { altitude, azimuth };
}

/**
 * Calculate moon position (simplified).
 *
 * Uses the moon phase to offset from the sun's position.
 * Full moon (phase=0.5) is roughly opposite the sun.
 * This is a rough approximation (~5° accuracy).
 */
export function getMoonPosition(
  date: Date,
  moonPhase: number,
  lat: number = DEFAULT_LAT,
  lng: number = DEFAULT_LNG,
): CelestialPosition {
  // Moon is offset from sun by ~phase * 360° in ecliptic longitude
  // Approximate by shifting the time used for calculation
  const phaseOffsetHours = moonPhase * 24; // 0=with sun, 0.5=12h behind
  const moonDate = new Date(date.getTime() + phaseOffsetHours * 3600_000);

  // Use sun formula with the shifted time (rough but effective)
  const pos = getSunPosition(moonDate, lat, lng);

  // Moon's orbit is inclined ~5° from ecliptic, add slight wobble
  const inclination = 5.14 * DEG;
  const wobble = Math.sin(moonPhase * 2 * Math.PI) * inclination;
  pos.altitude += wobble;

  return pos;
}
