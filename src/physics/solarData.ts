import type { BodyId, PlanetId, SolarBodyData } from '../types/simulation';

/**
 * Exact SI physical constants (CODATA 2018 / IAU 2015).
 */
export const PHYSICS_CONSTANTS = {
  /** Newtonian gravitational constant G [m^3 kg^-1 s^-2] */
  G: 6.6743e-11,
  /** Speed of light in vacuum c [m/s] */
  C: 299792458,
  /** Astronomical Unit [m] */
  AU: 1.495978707e11,
  /** Solar mass [kg] */
  M_SUN: 1.98847e30,
  /** Solar nominal equatorial radius [m] */
  R_SUN: 6.957e8,
  /** Earth mass [kg] */
  M_EARTH: 5.97219e24,
  /** Earth mean radius [m] */
  R_EARTH: 6.371e6,
  /** Standard Earth surface gravity [m/s^2] */
  G_EARTH: 9.80665,
  /** Julian day [s] */
  SECONDS_PER_DAY: 86400,
  /** Days per Julian century */
  DAYS_PER_CENTURY: 36525,
  /** Arcseconds per radian */
  ARCSEC_PER_RAD: (180 / Math.PI) * 3600,
  /** Degrees per radian */
  DEG_PER_RAD: 180 / Math.PI,
} as const;

/**
 * Compute exact Schwarzschild radius r_s = 2GM / c^2 in meters.
 */
export function computeSchwarzschildRadius(massKg: number): number {
  return (2 * PHYSICS_CONSTANTS.G * massKg) / (PHYSICS_CONSTANTS.C * PHYSICS_CONSTANTS.C);
}

/**
 * Compute static gravitational time dilation dTau/dt = sqrt(1 - r_s / r).
 */
export function computeSurfaceTimeDilation(massKg: number, radiusMeters: number): number {
  const rs = computeSchwarzschildRadius(massKg);
  const ratio = Math.min(0.999999999, Math.max(0, rs / radiusMeters));
  return Math.sqrt(1 - ratio);
}

/**
 * Smooth logarithmic visual scaling from AU to 3D scene units.
 * Guarantees non-overlapping orbits (even with Mercury's e=0.2056, Earth's Moon, and Saturn's rings)
 * while keeping Neptune comfortably visible inside radius ~60 units.
 */
export function auToVisualDistance(au: number): number {
  if (au <= 0) return 0;
  return 6.0 + 13.5 * Math.log1p(au * 1.6);
}

/**
 * Power-law visual orbital period in seconds (at timeScale = 1)
 * preserving Keplerian ordering while keeping outer planets visibly animated.
 */
export function daysToVisualPeriodSec(periodDays: number): number {
  if (periodDays <= 0) return 0;
  return 8.0 * Math.pow(periodDays / 87.9691, 0.42);
}

function buildBody(params: {
  id: BodyId;
  nameZh: string;
  nameEn: string;
  massKg: number;
  radiusMeters: number;
  semiMajorAxisAU: number;
  eccentricity: number;
  inclinationDeg: number;
  orbitalPeriodDays: number;
  axialTiltDeg: number;
  meanOrbitalSpeedMs: number;
  visualRadius: number;
  visualMassWeight: number;
  visualSofteningRadius: number;
  color: string;
  accentColor: string;
  descriptionZh: string;
  moon?: SolarBodyData['moon'];
  rings?: SolarBodyData['rings'];
}): SolarBodyData {
  return {
    ...params,
    schwarzschildRadiusMeters: computeSchwarzschildRadius(params.massKg),
    surfaceTimeDilation: computeSurfaceTimeDilation(params.massKg, params.radiusMeters),
    visualSemiMajorAxis: auToVisualDistance(params.semiMajorAxisAU),
    visualOrbitalPeriodSec: daysToVisualPeriodSec(params.orbitalPeriodDays),
  };
}

/**
 * Complete Solar System dataset (Sun + 8 planets, Earth's Moon, Saturn's rings).
 */
export const SOLAR_BODIES: readonly SolarBodyData[] = [
  buildBody({
    id: 'sun',
    nameZh: '太阳',
    nameEn: 'Sun',
    massKg: PHYSICS_CONSTANTS.M_SUN,
    radiusMeters: PHYSICS_CONSTANTS.R_SUN,
    semiMajorAxisAU: 0,
    eccentricity: 0,
    inclinationDeg: 0,
    orbitalPeriodDays: 0,
    axialTiltDeg: 7.25,
    meanOrbitalSpeedMs: 0,
    visualRadius: 3.2,
    visualMassWeight: 1.0,
    visualSofteningRadius: 3.1,
    color: '#ffb347',
    accentColor: '#ff6b1a',
    descriptionZh: '太阳占太阳系总质量的99.86%，其史瓦西半径约2953米，主导着太阳系的时空弯曲漏斗。',
  }),
  buildBody({
    id: 'mercury',
    nameZh: '水星',
    nameEn: 'Mercury',
    massKg: 3.3011e23,
    radiusMeters: 2.4397e6,
    semiMajorAxisAU: 0.387098,
    eccentricity: 0.20563,
    inclinationDeg: 7.005,
    orbitalPeriodDays: 87.9691,
    axialTiltDeg: 0.034,
    meanOrbitalSpeedMs: 47360,
    visualRadius: 0.45,
    visualMassWeight: 0.015,
    visualSofteningRadius: 1.0,
    color: '#b8b0a6',
    accentColor: '#8d8378',
    descriptionZh: '最靠近太阳且偏心率最大（0.2056），其近日点每世纪额外进动42.98角秒，是广义相对论的经典验证。',
  }),
  buildBody({
    id: 'venus',
    nameZh: '金星',
    nameEn: 'Venus',
    massKg: 4.8675e24,
    radiusMeters: 6.0518e6,
    semiMajorAxisAU: 0.723332,
    eccentricity: 0.006772,
    inclinationDeg: 3.3947,
    orbitalPeriodDays: 224.701,
    axialTiltDeg: 177.36,
    meanOrbitalSpeedMs: 35020,
    visualRadius: 0.68,
    visualMassWeight: 0.03,
    visualSofteningRadius: 1.2,
    color: '#e8c98e',
    accentColor: '#c9974c',
    descriptionZh: '轨道几乎为正圆，处在太阳引力势阱较深区域，其近日点广义相对论进动约8.6角秒/世纪。',
  }),
  buildBody({
    id: 'earth',
    nameZh: '地球',
    nameEn: 'Earth',
    massKg: PHYSICS_CONSTANTS.M_EARTH,
    radiusMeters: PHYSICS_CONSTANTS.R_EARTH,
    semiMajorAxisAU: 1.0,
    eccentricity: 0.0167086,
    inclinationDeg: 0.0,
    orbitalPeriodDays: 365.25636,
    axialTiltDeg: 23.439,
    meanOrbitalSpeedMs: 29780,
    visualRadius: 0.72,
    visualMassWeight: 0.038,
    visualSofteningRadius: 1.25,
    color: '#3b82f6',
    accentColor: '#22c55e',
    descriptionZh: '地球史瓦西半径约8.87毫米。GPS卫星必须同时修正狭义与广义相对论时间膨胀（每日约+38微秒）。',
    moon: {
      id: 'moon',
      nameZh: '月球',
      nameEn: 'Moon',
      massKg: 7.342e22,
      radiusMeters: 1.7374e6,
      orbitalRadiusMeters: 3.844e8,
      orbitalPeriodDays: 27.32166,
      visualRadius: 0.2,
      visualOrbitRadius: 1.45,
      visualOrbitPeriodSec: 3.2,
      color: '#cbd5e1',
    },
  }),
  buildBody({
    id: 'mars',
    nameZh: '火星',
    nameEn: 'Mars',
    massKg: 6.4171e23,
    radiusMeters: 3.3895e6,
    semiMajorAxisAU: 1.523679,
    eccentricity: 0.0934,
    inclinationDeg: 1.85,
    orbitalPeriodDays: 686.98,
    axialTiltDeg: 25.19,
    meanOrbitalSpeedMs: 24070,
    visualRadius: 0.56,
    visualMassWeight: 0.02,
    visualSofteningRadius: 1.1,
    color: '#e06b42',
    accentColor: '#9c3a1d',
    descriptionZh: '火星轨道偏心率仅次于水星，引力势较浅，表面时钟比地球表面略快。',
  }),
  buildBody({
    id: 'jupiter',
    nameZh: '木星',
    nameEn: 'Jupiter',
    massKg: 1.8982e27,
    radiusMeters: 6.9911e7,
    semiMajorAxisAU: 5.2044,
    eccentricity: 0.0489,
    inclinationDeg: 1.303,
    orbitalPeriodDays: 4332.59,
    axialTiltDeg: 3.13,
    meanOrbitalSpeedMs: 13070,
    visualRadius: 1.85,
    visualMassWeight: 0.16,
    visualSofteningRadius: 2.3,
    color: '#d9a473',
    accentColor: '#b86b3a',
    descriptionZh: '太阳系质量最大的行星，史瓦西半径约2.82米，在太阳系时空网格上形成次级引力凹陷。',
  }),
  buildBody({
    id: 'saturn',
    nameZh: '土星',
    nameEn: 'Saturn',
    massKg: 5.6834e26,
    radiusMeters: 5.8232e7,
    semiMajorAxisAU: 9.5826,
    eccentricity: 0.0565,
    inclinationDeg: 2.485,
    orbitalPeriodDays: 10759.22,
    axialTiltDeg: 26.73,
    meanOrbitalSpeedMs: 9680,
    visualRadius: 1.55,
    visualMassWeight: 0.105,
    visualSofteningRadius: 2.0,
    color: '#e8d094',
    accentColor: '#c29f59',
    descriptionZh: '标志性光环由无数遵循局部引力测地线的冰岩粒子组成，卡西尼号曾高精度检验过太阳引力时间延迟。',
    rings: {
      innerRadiusVisual: 1.95,
      outerRadiusVisual: 3.35,
      tiltDeg: 26.73,
      innerColor: '#d9c28b',
      outerColor: '#8f7a53',
      opacity: 0.78,
    },
  }),
  buildBody({
    id: 'uranus',
    nameZh: '天王星',
    nameEn: 'Uranus',
    massKg: 8.681e25,
    radiusMeters: 2.5362e7,
    semiMajorAxisAU: 19.2184,
    eccentricity: 0.04717,
    inclinationDeg: 0.773,
    orbitalPeriodDays: 30688.5,
    axialTiltDeg: 97.77,
    meanOrbitalSpeedMs: 6800,
    visualRadius: 1.05,
    visualMassWeight: 0.06,
    visualSofteningRadius: 1.6,
    color: '#7dd3fc',
    accentColor: '#38bdf8',
    descriptionZh: '位于太阳引力势阱外缘，太阳造成的引力时间膨胀已减弱至10^-10量级。',
  }),
  buildBody({
    id: 'neptune',
    nameZh: '海王星',
    nameEn: 'Neptune',
    massKg: 1.02413e26,
    radiusMeters: 2.4622e7,
    semiMajorAxisAU: 30.11,
    eccentricity: 0.008678,
    inclinationDeg: 1.77,
    orbitalPeriodDays: 60195.0,
    axialTiltDeg: 28.32,
    meanOrbitalSpeedMs: 5430,
    visualRadius: 1.02,
    visualMassWeight: 0.065,
    visualSofteningRadius: 1.6,
    color: '#3b82f6',
    accentColor: '#1d4ed8',
    descriptionZh: '距离太阳约30天文单位，处在近乎平坦的渐近闵可夫斯基时空区域。',
  }),
] as const;

export const SOLAR_BODY_MAP: Record<BodyId, SolarBodyData> = SOLAR_BODIES.reduce(
  (acc, body) => {
    acc[body.id] = body;
    return acc;
  },
  {} as Record<BodyId, SolarBodyData>,
);

export const PLANET_BODIES: readonly SolarBodyData[] = SOLAR_BODIES.filter(
  (b): b is SolarBodyData & { id: PlanetId } => b.id !== 'sun',
);

export const SOLAR_SCENE_BOUNDS = {
  /** Outer radius of the 2D Flamm spacetime sheet in scene units */
  spacetimeSheetRadius: 68,
  /** Half-extent of the 3D volumetric spatial lattice cube */
  latticeHalfExtent: 46,
  /** Solar visual Schwarzschild throat parameter for Flamm's paraboloid */
  sunVisualSchwarzschild: 1.4,
} as const;
