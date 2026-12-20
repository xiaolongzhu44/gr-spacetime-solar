import { PHYSICS_CONSTANTS, SOLAR_SCENE_BOUNDS } from './solarData';
import type {
  DeviationGeometry,
  ElevatorState,
  MassSource,
  Vec2,
  Vec3,
} from '../types/simulation';

const { G, C, M_SUN, M_EARTH, R_EARTH, G_EARTH, ARCSEC_PER_RAD, DEG_PER_RAD } = PHYSICS_CONSTANTS;

// ============================================================================
// 1. Schwarzschild Metric & Gravitational Time Dilation
// ============================================================================

export interface SchwarzschildMetricResult {
  /** Schwarzschild radius r_s = 2GM / c^2 [m] */
  rs: number;
  /** Metric component g_tt = -(1 - r_s / r) */
  g_tt: number;
  /** Metric component g_rr = 1 / (1 - r_s / r) */
  g_rr: number;
  /** Static gravitational time dilation factor dTau/dt = sqrt(1 - r_s / r) */
  timeDilation: number;
  /** Local escape velocity sqrt(2GM / r) [m/s] */
  escapeVelocity: number;
  /** True when r > r_s (outside event horizon) */
  outsideHorizon: boolean;
}

/**
 * Exact Schwarzschild radius r_s = 2GM / c^2 [m].
 */
export function schwarzschildRadius(massKg: number): number {
  return (2 * G * massKg) / (C * C);
}

/**
 * Evaluate Schwarzschild metric components g_tt, g_rr and gravitational time dilation at radius r.
 */
export function schwarzschildMetric(
  rMeters: number,
  massKg: number,
): SchwarzschildMetricResult {
  const rs = schwarzschildRadius(massKg);
  const outsideHorizon = rMeters > rs;
  const safeR = Math.max(rMeters, rs * 1.000001);
  const f = 1 - rs / safeR;
  return {
    rs,
    g_tt: -f,
    g_rr: 1 / f,
    timeDilation: Math.sqrt(f),
    escapeVelocity: Math.sqrt((2 * G * massKg) / safeR),
    outsideHorizon,
  };
}

/**
 * Pure static gravitational time dilation dTau/dt = sqrt(1 - r_s / r).
 */
export function gravitationalTimeDilation(rMeters: number, massKg: number): number {
  return schwarzschildMetric(rMeters, massKg).timeDilation;
}

/**
 * Combined gravitational + special-relativistic time dilation for a body moving at speed v
 * at Schwarzschild radial coordinate r: dTau/dt = sqrt(1 - r_s/r - v^2/c^2).
 */
export function orbitalTimeDilation(
  rMeters: number,
  speedMs: number,
  massKg: number,
): number {
  const rs = schwarzschildRadius(massKg);
  const safeR = Math.max(rMeters, rs * 1.000001);
  const term = 1 - rs / safeR - (speedMs * speedMs) / (C * C);
  return Math.sqrt(Math.max(1e-12, term));
}

// ============================================================================
// 2. Flamm's Paraboloid & 3D Volumetric Lattice Curvature Field
// ============================================================================

/**
 * Exact Flamm's paraboloid embedding height z(r) = 2 * sqrt(r_s * (r - r_s)) for r >= r_s.
 * Describes the equatorial (t = const, theta = pi/2) spatial slice of Schwarzschild spacetime.
 */
export function flammParaboloidExact(r: number, rs: number): number {
  if (rs <= 0 || r <= rs) return 0;
  return 2 * Math.sqrt(rs * (r - rs));
}

/**
 * Downward-shifted Flamm's paraboloid well depth z_well(r) <= 0, anchored so z_well(refRadius) = 0.
 * Uses a smooth C1 throat join inside r < r_soft so 3D meshes remain finite at r = 0.
 */
export function flammWellDepth(
  r: number,
  rs: number,
  refRadius: number,
  softeningRadius = rs * 1.15,
): number {
  const rRef = Math.max(refRadius, rs * 1.5);
  const zRef = flammParaboloidExact(rRef, rs);
  const rJoin = Math.max(softeningRadius, rs * 1.08);

  if (r >= rJoin) {
    return flammParaboloidExact(r, rs) - zRef;
  }

  // C1-continuous parabolic cap inside the throat (r < rJoin)
  const zJoin = flammParaboloidExact(rJoin, rs);
  const slopeJoin = Math.sqrt(rs / Math.max(1e-6, rJoin - rs));
  const capOffset = (slopeJoin * rJoin) / 2;
  const zCap = zJoin - capOffset * (1 - (r * r) / (rJoin * rJoin));
  return zCap - zRef;
}

export interface SpacetimeSurfaceSample {
  /** Vertical displacement y <= 0 (Three.js Y-up coordinate) */
  height: number;
  /** Normalized curvature intensity in [0, 1] for heatmap coloring */
  curvature: number;
}

/**
 * Multi-body spacetime curvature height & heatmap intensity for the 2D Flamm embedding sheet.
 * Combines a Flamm's paraboloid throat for the primary mass (Sun) with smooth secondary wells
 * for planets so both the global solar funnel and local planetary dimples are visible.
 */
export function evaluateSpacetimeWell(
  x: number,
  z: number,
  masses: readonly MassSource[],
  exaggeration = 1.0,
  refRadius = SOLAR_SCENE_BOUNDS.spacetimeSheetRadius,
): SpacetimeSurfaceSample {
  let height = 0;
  let curvatureAccum = 0;

  for (const m of masses) {
    const dx = x - m.x;
    const dz = z - m.z;
    const r = Math.hypot(dx, dz);

    if (m.id === 'sun' || m.visualMass >= 0.5) {
      // Exact Flamm's paraboloid profile for the dominant central mass
      const rsVis = Math.max(0.1, m.schwarzschildVisual);
      const rawWell = flammWellDepth(r, rsVis, refRadius, m.softeningRadius);
      // Scale depth gracefully so exaggeration=1 gives ~ -15 units at solar core
      height += rawWell * 0.72 * exaggeration;
      // Kretschmann-inspired curvature scalar K^(1/4) ~ sqrt(rs / r^3)
      const rEff = Math.hypot(r, m.softeningRadius * 1.05);
      curvatureAccum += (m.visualMass * 110) / Math.pow(rEff, 1.85);
    } else {
      // Smooth local Newtonian/Flamm potential dimple for planets
      const s = Math.max(0.5, m.softeningRadius);
      const rEff = Math.hypot(r, s);
      // Smoothly localized dimple decaying as 1/r with gentle outer rolloff
      const dimple = -((m.visualMass * 12.5) / rEff) * Math.exp(-r / 28);
      height += dimple * exaggeration;
      curvatureAccum += (m.visualMass * 26) / (rEff * rEff);
    }
  }

  // Smooth tone-map curvature scalar into [0, 1] for shader/vertex color heatmaps
  const curvature = 1 - Math.exp(-curvatureAccum * (0.45 + 0.55 * exaggeration));
  return { height, curvature: Math.min(1, Math.max(0, curvature)) };
}

export interface LatticeDisplacementSample {
  displaced: Vec3;
  displacement: Vec3;
  /** Normalized curvature intensity in [0, 1] */
  curvature: number;
}

/**
 * 3D Volumetric Spatial Lattice displacement vector field.
 * Pulls 3D space grid vertices radially inward toward each gravitating mass,
 * visualizing isotropic spatial contraction (g_rr > 1) in all three dimensions.
 */
export function evaluateLatticeDisplacement(
  pos: Vec3,
  masses: readonly MassSource[],
  exaggeration = 1.0,
): LatticeDisplacementSample {
  let dispX = 0;
  let dispY = 0;
  let dispZ = 0;
  let curvatureAccum = 0;

  for (const m of masses) {
    const mx = m.x;
    const my = m.y ?? 0;
    const mz = m.z;
    const dx = pos.x - mx;
    const dy = pos.y - my;
    const dz = pos.z - mz;
    const r = Math.hypot(dx, dy, dz);

    if (r < 1e-6) {
      curvatureAccum += m.visualMass * 5;
      continue;
    }

    const s = Math.max(0.6, m.softeningRadius);
    const rEff = Math.hypot(r, s);
    // Radial inward pull proportional to sqrt(r_s / r) with smooth core saturation
    const strength =
      m.id === 'sun' || m.visualMass >= 0.5
        ? (m.visualMass * 14.5 * exaggeration) / Math.pow(rEff, 1.15)
        : (m.visualMass * 12.0 * exaggeration) / Math.pow(rEff, 1.35);

    // Prevent node from overshooting past the mass center (cap at 72% of distance r)
    const pullMag = Math.min(strength, r * 0.72);
    const invR = 1 / r;

    dispX -= dx * invR * pullMag;
    dispY -= dy * invR * pullMag;
    dispZ -= dz * invR * pullMag;

    curvatureAccum += (m.visualMass * 95) / Math.pow(rEff, 2.0);
  }

  const curvature = Math.min(1, Math.max(0, 1 - Math.exp(-curvatureAccum * (0.4 + 0.6 * exaggeration))));

  return {
    displacement: { x: dispX, y: dispY, z: dispZ },
    displaced: {
      x: pos.x + dispX,
      y: pos.y + dispY,
      z: pos.z + dispZ,
    },
    curvature,
  };
}

// ============================================================================
// 3. Relativistic Orbit RK4 Integrator (Mercury Perihelion Precession)
// ============================================================================

export interface OrbitState2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Exact Einstein analytical perihelion precession per orbit [radians]:
 *   Delta_phi = boost * 6 * pi * G * M / (a * (1 - e^2) * c^2)
 */
export function analyticalPerihelionPrecessionRad(
  semiMajorAxisMeters: number,
  eccentricity: number,
  centralMassKg = M_SUN,
  boost = 1,
): number {
  const rs = schwarzschildRadius(centralMassKg);
  const p = semiMajorAxisMeters * (1 - eccentricity * eccentricity);
  return (boost * 3 * Math.PI * rs) / p;
}

/**
 * Analytical perihelion precession in arcseconds per Julian century.
 */
export function analyticalPerihelionPrecessionArcsecPerCentury(
  semiMajorAxisMeters: number,
  eccentricity: number,
  orbitalPeriodDays: number,
  centralMassKg = M_SUN,
  boost = 1,
): number {
  const radPerOrbit = analyticalPerihelionPrecessionRad(
    semiMajorAxisMeters,
    eccentricity,
    centralMassKg,
    boost,
  );
  const orbitsPerCentury = PHYSICS_CONSTANTS.DAYS_PER_CENTURY / orbitalPeriodDays;
  return radPerOrbit * orbitsPerCentury * ARCSEC_PER_RAD;
}

/**
 * Compute dimensionless relativistic compactness gamma = boost * G * M / (a * c^2) = boost * r_s / (2a).
 * Used by the normalized RK4 orbital integrator (GM = 1, a = 1).
 */
export function orbitalRelativisticGamma(
  semiMajorAxisMeters: number,
  centralMassKg = M_SUN,
  boost = 1,
): number {
  return (boost * schwarzschildRadius(centralMassKg)) / (2 * semiMajorAxisMeters);
}

/**
 * Initialize a normalized 2D orbit (GM = 1, semi-major axis a = 1) at perihelion:
 *   x0 = 1 - e, y0 = 0, vx0 = 0, vy0 = sqrt((1 + e) / (1 - e)) (counter-clockwise / prograde).
 */
export function createNormalizedOrbitState(eccentricity: number): OrbitState2D {
  const rPeri = 1 - eccentricity;
  const vPeri = Math.sqrt((1 + eccentricity) / (1 - eccentricity));
  return { x: rPeri, y: 0, vx: 0, vy: vPeri };
}

/**
 * Relativistic acceleration in normalized orbital units (GM = 1, a = 1):
 *   a(r, v) = -(r / |r|^3) * (1 + 3 * gamma * L^2 / |r|^2)
 * where L = |x*vy - y*vx| is specific angular momentum and gamma = boost * GM / (a * c^2).
 * Set gamma = 0 for exact Newtonian gravity.
 */
function orbitAccelerationNormalized(state: OrbitState2D, gamma: number): Vec2 {
  const r2 = state.x * state.x + state.y * state.y;
  const r = Math.sqrt(r2);
  const invR3 = 1 / (r2 * r);
  const L = state.x * state.vy - state.y * state.vx;
  const grFactor = gamma === 0 ? 1 : 1 + (3 * gamma * L * L) / r2;
  const coeff = -invR3 * grFactor;
  return {
    x: coeff * state.x,
    y: coeff * state.y,
  };
}

/**
 * Single 4th-order Runge-Kutta step for the relativistic (or Newtonian when gamma = 0) orbit.
 */
export function stepRelativisticOrbitRK4(
  state: OrbitState2D,
  dt: number,
  gamma: number,
): OrbitState2D {
  const a1 = orbitAccelerationNormalized(state, gamma);
  const k1x = state.vx;
  const k1y = state.vy;
  const k1vx = a1.x;
  const k1vy = a1.y;

  const s2: OrbitState2D = {
    x: state.x + 0.5 * dt * k1x,
    y: state.y + 0.5 * dt * k1y,
    vx: state.vx + 0.5 * dt * k1vx,
    vy: state.vy + 0.5 * dt * k1vy,
  };
  const a2 = orbitAccelerationNormalized(s2, gamma);
  const k2x = s2.vx;
  const k2y = s2.vy;
  const k2vx = a2.x;
  const k2vy = a2.y;

  const s3: OrbitState2D = {
    x: state.x + 0.5 * dt * k2x,
    y: state.y + 0.5 * dt * k2y,
    vx: state.vx + 0.5 * dt * k2vx,
    vy: state.vy + 0.5 * dt * k2vy,
  };
  const a3 = orbitAccelerationNormalized(s3, gamma);
  const k3x = s3.vx;
  const k3y = s3.vy;
  const k3vx = a3.x;
  const k3vy = a3.y;

  const s4: OrbitState2D = {
    x: state.x + dt * k3x,
    y: state.y + dt * k3y,
    vx: state.vx + dt * k3vx,
    vy: state.vy + dt * k3vy,
  };
  const a4 = orbitAccelerationNormalized(s4, gamma);
  const k4x = s4.vx;
  const k4y = s4.vy;
  const k4vx = a4.x;
  const k4vy = a4.y;

  return {
    x: state.x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x),
    y: state.y + (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y),
    vx: state.vx + (dt / 6) * (k1vx + 2 * k2vx + 2 * k3vx + k4vx),
    vy: state.vy + (dt / 6) * (k1vy + 2 * k2vy + 2 * k3vy + k4vy),
  };
}

export interface IntegratedOrbitResult {
  /** Sampled 2D points (scaled by visualScale, default 1) */
  points: Vec2[];
  /** Detected perihelion angles [rad] (unwrapped cumulative angle of each perihelion passage) */
  perihelionAnglesRad: number[];
  /** Measured mean perihelion advance per orbit [rad] */
  measuredPrecessionPerOrbitRad: number;
  /** Final state for continuous streaming */
  finalState: OrbitState2D;
}

/**
 * Integrate a relativistic (or Newtonian) orbit over a specified number of orbits via RK4,
 * tracking perihelion passages using quadratic interpolation of radial minima.
 */
export function integrateRelativisticOrbit(options: {
  eccentricity: number;
  gamma: number;
  orbits?: number;
  stepsPerOrbit?: number;
  visualScale?: number;
  sampleStride?: number;
}): IntegratedOrbitResult {
  const {
    eccentricity,
    gamma,
    orbits = 3,
    stepsPerOrbit = 800,
    visualScale = 1,
    sampleStride = 4,
  } = options;

  // Cap gamma so deeply boosted orbits remain numerically bound outside the ISCO
  const safeGamma = Math.max(0, Math.min(gamma, 0.04));
  const dt = (2 * Math.PI) / stepsPerOrbit;
  const totalSteps = Math.ceil(orbits * stepsPerOrbit);

  let state = createNormalizedOrbitState(eccentricity);
  const points: Vec2[] = [{ x: state.x * visualScale, y: state.y * visualScale }];
  const perihelionAnglesRad: number[] = [0];

  let prevR = Math.hypot(state.x, state.y);
  let prevPrevR = prevR;
  let prevAngle = Math.atan2(state.y, state.x);
  let prevUnwrappedAngle = 0;
  let lastPeriStep = 0;

  for (let step = 1; step <= totalSteps; step++) {
    const next = stepRelativisticOrbitRK4(state, dt, safeGamma);
    const currR = Math.hypot(next.x, next.y);
    const rawAngle = Math.atan2(next.y, next.x);

    // Unwrap angle continuously
    let dAngle = rawAngle - prevAngle;
    if (dAngle < -Math.PI) dAngle += 2 * Math.PI;
    if (dAngle > Math.PI) dAngle -= 2 * Math.PI;
    const currUnwrapped = prevUnwrappedAngle + dAngle;

    // Detect local radial minimum (perihelion) at step - 1
    if (step >= 3 && prevR < prevPrevR && prevR <= currR && step - lastPeriStep > stepsPerOrbit * 0.5) {
      // Quadratic vertex refinement for sub-step accuracy
      const denom = prevPrevR - 2 * prevR + currR;
      const frac = denom > 1e-14 ? 0.5 * (prevPrevR - currR) / denom : 0;
      const angleStep = currUnwrapped - prevUnwrappedAngle;
      const refinedAngle = prevUnwrappedAngle + frac * angleStep;
      perihelionAnglesRad.push(refinedAngle);
      lastPeriStep = step - 1;
    }

    if (step % sampleStride === 0 || step === totalSteps) {
      points.push({ x: next.x * visualScale, y: next.y * visualScale });
    }

    prevPrevR = prevR;
    prevR = currR;
    prevAngle = rawAngle;
    prevUnwrappedAngle = currUnwrapped;
    state = next;
  }

  let measuredPrecessionPerOrbitRad = 0;
  if (perihelionAnglesRad.length >= 2) {
    let totalAdvance = 0;
    for (let i = 1; i < perihelionAnglesRad.length; i++) {
      totalAdvance += perihelionAnglesRad[i] - perihelionAnglesRad[i - 1] - 2 * Math.PI;
    }
    measuredPrecessionPerOrbitRad = totalAdvance / (perihelionAnglesRad.length - 1);
  }

  return {
    points,
    perihelionAnglesRad,
    measuredPrecessionPerOrbitRad,
    finalState: state,
  };
}

/**
 * Evaluate closed analytical Keplerian ellipse point at eccentric anomaly E.
 */
export function keplerEllipsePoint(
  semiMajorAxis: number,
  eccentricity: number,
  eccentricAnomalyRad: number,
): Vec2 {
  return {
    x: semiMajorAxis * (Math.cos(eccentricAnomalyRad) - eccentricity),
    y: semiMajorAxis * Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomalyRad),
  };
}

// ============================================================================
// 4. Null Geodesic (Photon Light Ray) RK4 Integrator & Einstein Deflection
// ============================================================================

/**
 * Exact Einstein weak-field light deflection angle [radians]:
 *   Delta_theta = boost * 4 * G * M / (b * c^2) = boost * 2 * r_s / b
 */
export function einsteinDeflectionAngleRad(
  impactParamMeters: number,
  centralMassKg = M_SUN,
  boost = 1,
): number {
  const rs = schwarzschildRadius(centralMassKg);
  return (boost * 2 * rs) / Math.max(impactParamMeters, rs * 1.5);
}

/**
 * Exact Einstein light deflection angle in arcseconds.
 */
export function einsteinDeflectionAngleArcsec(
  impactParamMeters: number,
  centralMassKg = M_SUN,
  boost = 1,
): number {
  return einsteinDeflectionAngleRad(impactParamMeters, centralMassKg, boost) * ARCSEC_PER_RAD;
}

export interface NullGeodesicResult {
  points: Vec2[];
  /** Deflection angle in radians (positive = bent toward the central mass) */
  deflectionAngleRad: number;
  /** Deflection angle in degrees */
  deflectionAngleDeg: number;
  /** Deflection angle in arcseconds */
  deflectionAngleArcsec: number;
  /** True if the photon plunged into the capture radius / star surface */
  captured: boolean;
  /** Closest approach radius reached along the ray */
  minRadius: number;
}

function nullGeodesicAccel(state: OrbitState2D, rsEffective: number): Vec2 {
  const r2 = state.x * state.x + state.y * state.y;
  const r = Math.sqrt(r2);
  const L = state.x * state.vy - state.y * state.vx;
  // Exact Schwarzschild null geodesic equation: d^2 r / d lambda^2 = -(3/2) * r_s * L^2 / r^5 * r
  const coeff = (-1.5 * rsEffective * L * L) / (r2 * r2 * r);
  return {
    x: coeff * state.x,
    y: coeff * state.y,
  };
}

function stepNullGeodesicRK4(
  state: OrbitState2D,
  dLambda: number,
  rsEffective: number,
): OrbitState2D {
  const a1 = nullGeodesicAccel(state, rsEffective);
  const s2: OrbitState2D = {
    x: state.x + 0.5 * dLambda * state.vx,
    y: state.y + 0.5 * dLambda * state.vy,
    vx: state.vx + 0.5 * dLambda * a1.x,
    vy: state.vy + 0.5 * dLambda * a1.y,
  };
  const a2 = nullGeodesicAccel(s2, rsEffective);
  const s3: OrbitState2D = {
    x: state.x + 0.5 * dLambda * s2.vx,
    y: state.y + 0.5 * dLambda * s2.vy,
    vx: state.vx + 0.5 * dLambda * a2.x,
    vy: state.vy + 0.5 * dLambda * a2.y,
  };
  const a3 = nullGeodesicAccel(s3, rsEffective);
  const s4: OrbitState2D = {
    x: state.x + dLambda * s3.vx,
    y: state.y + dLambda * s3.vy,
    vx: state.vx + dLambda * a3.x,
    vy: state.vy + dLambda * a3.y,
  };
  const a4 = nullGeodesicAccel(s4, rsEffective);

  return {
    x: state.x + (dLambda / 6) * (state.vx + 2 * s2.vx + 2 * s3.vx + s4.vx),
    y: state.y + (dLambda / 6) * (state.vy + 2 * s2.vy + 2 * s3.vy + s4.vy),
    vx: state.vx + (dLambda / 6) * (a1.x + 2 * a2.x + 2 * a3.x + a4.x),
    vy: state.vy + (dLambda / 6) * (a1.y + 2 * a2.y + 2 * a3.y + a4.y),
  };
}

/**
 * Integrate a Schwarzschild null geodesic (photon trajectory) via RK4.
 * Works identically in SI meters or visual scene units (all lengths in consistent units).
 * Ray starts at (-startX, impactParam) moving in +x direction with unit speed.
 */
export function integrateNullGeodesicRK4(options: {
  impactParam: number;
  rsEffective: number;
  startX?: number;
  captureRadius?: number;
  maxSteps?: number;
  stepSize?: number;
}): NullGeodesicResult {
  const {
    impactParam,
    rsEffective,
    startX = Math.max(Math.abs(impactParam) * 16, 40),
    captureRadius = Math.max(rsEffective * 1.5, 0.5),
    maxSteps = 900,
  } = options;

  const stepSize = options.stepSize ?? (2.4 * startX) / maxSteps;
  const signY = impactParam >= 0 ? 1 : -1;

  let state: OrbitState2D = {
    x: -Math.abs(startX),
    y: impactParam,
    vx: 1,
    vy: 0,
  };

  const points: Vec2[] = [{ x: state.x, y: state.y }];
  let minRadius = Math.hypot(state.x, state.y);
  let captured = false;

  for (let i = 0; i < maxSteps; i++) {
    // Adaptive step refinement near closest approach for high precision
    const r = Math.hypot(state.x, state.y);
    const localStep = Math.min(stepSize, Math.max(stepSize * 0.12, r * 0.08));
    state = stepNullGeodesicRK4(state, localStep, rsEffective);
    const nextR = Math.hypot(state.x, state.y);
    if (nextR < minRadius) minRadius = nextR;

    points.push({ x: state.x, y: state.y });

    if (nextR <= captureRadius) {
      captured = true;
      break;
    }

    if (state.x > Math.abs(startX) && nextR > Math.abs(startX) * 1.02) {
      break;
    }
  }

  // Deflection angle toward central mass: ray enters with angle 0, exits with atan2(vy, vx)
  const exitAngle = Math.atan2(state.vy, state.vx);
  const deflectionAngleRad = -signY * exitAngle;

  return {
    points,
    deflectionAngleRad,
    deflectionAngleDeg: deflectionAngleRad * DEG_PER_RAD,
    deflectionAngleArcsec: deflectionAngleRad * ARCSEC_PER_RAD,
    captured,
    minRadius,
  };
}

// ============================================================================
// 5. Free-Fall Geodesic Lab: Curved (h, t) Spacetime Embedding & Christoffel Symbols
// ============================================================================

export interface GeodesicSurfaceConfig {
  /** Initial drop height h0 [meters] */
  initialHeightMeters?: number;
  /** Physical gravity g [m/s^2] */
  gravityMs2?: number;
  /** Scene width along time axis */
  visualTimeSpan?: number;
  /** Scene height along altitude axis */
  visualHeightSpan?: number;
}

const DEFAULT_GEODESIC_SURFACE: Required<GeodesicSurfaceConfig> = {
  initialHeightMeters: 10.0,
  gravityMs2: G_EARTH,
  visualTimeSpan: 12.0,
  visualHeightSpan: 7.0,
};

/**
 * Total free-fall duration T = sqrt(2 * h0 / g) [seconds].
 */
export function freeFallTotalTime(
  initialHeightMeters = DEFAULT_GEODESIC_SURFACE.initialHeightMeters,
  gravityMs2 = DEFAULT_GEODESIC_SURFACE.gravityMs2,
): number {
  return Math.sqrt((2 * initialHeightMeters) / gravityMs2);
}

/**
 * Weak-field free-fall altitude h(t) = h0 - 0.5 * g * t^2.
 */
export function freeFallHeightAtTime(
  tSec: number,
  initialHeightMeters = DEFAULT_GEODESIC_SURFACE.initialHeightMeters,
  gravityMs2 = DEFAULT_GEODESIC_SURFACE.gravityMs2,
): number {
  return initialHeightMeters - 0.5 * gravityMs2 * tSec * tSec;
}

/**
 * Compute 3D coordinates of a point (tSec, hMeters) on the Free-Fall Spacetime Surface,
 * smoothly interpolating via `morph` in [0, 1]:
 *
 * - morph = 0 (Curved Spacetime Manifold):
 *     * The spacetime sheet curves in 3D (Z depth) and flares in X (gravitational time dilation).
 *     * The free-fall worldline h = h0 - 0.5*g*t^2 is an EXACT 3D STRAIGHT LINE!
 *     * The ground worldline h = 0 curves UPWARD with proper acceleration +g to meet the falling object!
 * - morph = 1 (Flat Coordinate Projection):
 *     * The spacetime sheet becomes a flat (t, h) Cartesian plane (Z = 0).
 *     * The ground worldline h = 0 is a straight horizontal line.
 *     * The free-fall worldline becomes the familiar downward parabola h(t) = h0 - 0.5*g*t^2!
 */
export function evaluateGeodesicSurfacePoint(
  tSec: number,
  hMeters: number,
  morph: number,
  config: GeodesicSurfaceConfig = {},
): Vec3 {
  const cfg = { ...DEFAULT_GEODESIC_SURFACE, ...config };
  const T = freeFallTotalTime(cfg.initialHeightMeters, cfg.gravityMs2);
  const H = cfg.initialHeightMeters;
  const m = Math.min(1, Math.max(0, morph));

  const u = tSec / T; // [0, 1]
  const uCentered = u - 0.5; // [-0.5, 0.5]
  const hGeo = freeFallHeightAtTime(tSec, H, cfg.gravityMs2);
  const deltaNorm = (hMeters - hGeo) / H; // 0 identically along the free-fall geodesic!

  // Flat coordinate projection (morph = 1)
  const xFlat = uCentered * cfg.visualTimeSpan;
  const yFlat = (hMeters / H - 0.5) * cfg.visualHeightSpan;
  const zFlat = 0;

  // Curved spacetime manifold (morph = 0):
  // Along deltaNorm = 0 (free-fall geodesic): x = uCentered * span, y = +0.18 * heightSpan, z = 0 -> exact straight line!
  const flareFactor = 1 + 0.28 * deltaNorm;
  const xCurved = uCentered * cfg.visualTimeSpan * flareFactor;
  const yCurved = (deltaNorm + 0.18) * cfg.visualHeightSpan;
  const zCurved =
    -2.6 * deltaNorm * deltaNorm - 1.35 * deltaNorm * (0.25 + uCentered * uCentered);

  return {
    x: (1 - m) * xCurved + m * xFlat,
    y: (1 - m) * yCurved + m * yFlat,
    z: (1 - m) * zCurved + m * zFlat,
  };
}

/**
 * Sample the free-falling geodesic worldline across [0, T] at a given morph value.
 */
export function sampleFreeFallGeodesicWorldline(
  morph: number,
  segments = 64,
  config: GeodesicSurfaceConfig = {},
): Vec3[] {
  const cfg = { ...DEFAULT_GEODESIC_SURFACE, ...config };
  const T = freeFallTotalTime(cfg.initialHeightMeters, cfg.gravityMs2);
  const pts: Vec3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * T;
    const h = freeFallHeightAtTime(t, cfg.initialHeightMeters, cfg.gravityMs2);
    pts.push(evaluateGeodesicSurfacePoint(t, h, morph, cfg));
  }
  return pts;
}

/**
 * Sample the ground observer's worldline (h = 0) across [0, T] at a given morph value.
 */
export function sampleGroundWorldline(
  morph: number,
  segments = 64,
  config: GeodesicSurfaceConfig = {},
): Vec3[] {
  const cfg = { ...DEFAULT_GEODESIC_SURFACE, ...config };
  const T = freeFallTotalTime(cfg.initialHeightMeters, cfg.gravityMs2);
  const pts: Vec3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * T;
    pts.push(evaluateGeodesicSurfacePoint(t, 0, morph, cfg));
  }
  return pts;
}

export interface ChristoffelGeodesicInfo {
  /** Radial Christoffel symbol Gamma^r_tt = GM / (c^2 r^2) [m^-1] */
  gammaRtt: number;
  /** Effective gravitational acceleration c^2 * Gamma^r_tt [m/s^2] */
  christoffelAccelMs2: number;
  /** Radial geodesic acceleration d^2r/dtau^2 = -c^2 * Gamma^r_tt * (dt/dtau)^2 [m/s^2] */
  d2rDtau2: number;
  /** Connection term -c^2 * Gamma^r_tt * (dt/dtau)^2 [m/s^2] */
  connectionTerm: number;
  /** Gravitational time dilation dTau/dt at height h above radius R */
  properTimeRateAtHeight: number;
  /** Gravitational time dilation dTau/dt at ground (h = 0) */
  properTimeRateAtGround: number;
}

/**
 * Compute exact Schwarzschild Christoffel symbol Gamma^r_tt and geodesic equation terms
 * at altitude h above a spherical body (defaults to Earth).
 *
 * Exact Schwarzschild expression:
 *   Gamma^r_tt = (G M / (c^2 r^2)) * (1 - r_s / r)
 */
export function computeChristoffelGeodesicTerms(
  altitudeMeters: number,
  massKg = M_EARTH,
  bodyRadiusMeters = R_EARTH,
): ChristoffelGeodesicInfo {
  const r = bodyRadiusMeters + Math.max(0, altitudeMeters);
  const rs = schwarzschildRadius(massKg);
  const f = Math.max(1e-9, 1 - rs / r);

  // Exact Schwarzschild Gamma^r_tt in [m^-1] (using x^0 = c*t)
  const gammaRtt = ((G * massKg) / (C * C * r * r)) * f;
  const christoffelAccelMs2 = C * C * gammaRtt;

  // For a particle instantaneously at rest (dr/dtau = 0), dt/dtau = 1 / sqrt(f)
  const dtDtauSq = 1 / f;
  const connectionTerm = -C * C * gammaRtt * dtDtauSq; // Equals -GM/r^2 exactly!
  const d2rDtau2 = connectionTerm;

  return {
    gammaRtt,
    christoffelAccelMs2,
    d2rDtau2,
    connectionTerm,
    properTimeRateAtHeight: gravitationalTimeDilation(r, massKg),
    properTimeRateAtGround: gravitationalTimeDilation(bodyRadiusMeters, massKg),
  };
}

// ============================================================================
// 6. Einstein Elevator Kinematics
// ============================================================================

export interface ElevatorKinematics {
  /** Ball 2D position inside cabin (x in meters from center, y in meters from floor) */
  ballPos: Vec2;
  /** Feather 2D position inside cabin */
  featherPos: Vec2;
  /** Additional vertical test pair (used in tidal mode to show vertical stretching) */
  tidalTopPos: Vec2;
  tidalBottomPos: Vec2;
  /** Laser beam polyline inside cabin from left wall to right wall */
  laserPoints: Vec2[];
  /** Vertical sag of laser beam at right wall (visual meters) */
  laserDeflectionMeters: number;
  /** Accelerometer reading on cabin floor [g] */
  cabinProperAccelG: number;
  /** Accelerometer reading on cabin floor [m/s^2] */
  cabinProperAccelMs2: number;
  /** Coordinate acceleration of dropped test objects in cabin frame [m/s^2] */
  objectCoordinateAccelMs2: number;
  /** Accelerometer reading on the free-falling ball [g] */
  ballProperAccelG: number;
  /** Tidal differential acceleration across cabin [m/s^2] */
  tidalDifferentialAccelMs2: number;
}

/**
 * Evaluate exact Einstein Elevator experiment kinematics for progress in [0, 1].
 * Cabin interior: width = 4.0 m (x in [-2, 2]), height = 4.0 m (y in [0, 4]).
 */
export function evaluateElevatorKinematics(
  state: ElevatorState,
  progress: number,
  cabinWidth = 4.0,
  cabinHeight = 4.0,
): ElevatorKinematics {
  const p = Math.min(1, Math.max(0, progress));
  const releaseY = cabinHeight * 0.8; // 3.2 m
  const floorStopY = 0.25;
  const dropDist = releaseY - floorStopY;
  const tFall = Math.sqrt((2 * dropDist) / G_EARTH);
  const t = p * tFall;

  const halfW = cabinWidth / 2;
  const laserStartY = cabinHeight * 0.65;
  const laserSegments = 32;
  const laserPoints: Vec2[] = [];

  if (state === 'earth_gravity' || state === 'rocket_accel') {
    // Equivalence Principle: Earth gravity (1g) and 1g rocket acceleration produce IDENTICAL physics!
    const y = Math.max(floorStopY, releaseY - 0.5 * G_EARTH * t * t);
    const visualSagMax = 0.72; // Exaggerated from physical 0.5*g*(W/c)^2 so curvature is unmistakably visible
    const laserBeamProgress = Math.min(1, p * 1.35);

    for (let i = 0; i <= laserSegments; i++) {
      const s = (i / laserSegments) * laserBeamProgress;
      const lx = -halfW + s * cabinWidth;
      const ly = laserStartY - visualSagMax * s * s;
      laserPoints.push({ x: lx, y: ly });
    }

    return {
      ballPos: { x: -0.75, y },
      featherPos: { x: 0.75, y },
      tidalTopPos: { x: 0, y: Math.min(cabinHeight - 0.3, releaseY + 0.35) },
      tidalBottomPos: { x: 0, y: Math.max(floorStopY, releaseY - 1.2) },
      laserPoints,
      laserDeflectionMeters: visualSagMax * laserBeamProgress * laserBeamProgress,
      cabinProperAccelG: 1.0,
      cabinProperAccelMs2: G_EARTH,
      objectCoordinateAccelMs2: -G_EARTH,
      ballProperAccelG: 0.0,
      tidalDifferentialAccelMs2: 0.0,
    };
  }

  if (state === 'free_fall') {
    // Local inertial frame: zero proper acceleration, floating ball & feather, straight laser!
    const laserBeamProgress = Math.min(1, p * 1.35);
    for (let i = 0; i <= laserSegments; i++) {
      const s = (i / laserSegments) * laserBeamProgress;
      laserPoints.push({ x: -halfW + s * cabinWidth, y: laserStartY });
    }

    return {
      ballPos: { x: -0.75, y: releaseY * 0.75 },
      featherPos: { x: 0.75, y: releaseY * 0.75 },
      tidalTopPos: { x: 0, y: releaseY * 0.9 },
      tidalBottomPos: { x: 0, y: releaseY * 0.45 },
      laserPoints,
      laserDeflectionMeters: 0,
      cabinProperAccelG: 0.0,
      cabinProperAccelMs2: 0.0,
      objectCoordinateAccelMs2: 0.0,
      ballProperAccelG: 0.0,
      tidalDifferentialAccelMs2: 0.0,
    };
  }

  // 'tidal': Large free-falling cabin in a strongly inhomogeneous field (Riemann curvature!)
  // Horizontal pair converges inward (compression: d^2x/dt^2 = -w^2 x)
  // Vertical pair drifts apart (radial stretching: d^2y/dt^2 = +2 w^2 y)
  const omega = 1.15;
  const midY = cabinHeight * 0.52;
  const x0 = 1.25;
  const y0Offset = 0.55;
  const horizX = x0 * Math.cos(omega * p * 1.05);
  const vertOffset = Math.min(cabinHeight * 0.42, y0Offset * Math.cosh(Math.SQRT2 * omega * p * 0.78));

  const laserBeamProgress = Math.min(1, p * 1.35);
  for (let i = 0; i <= laserSegments; i++) {
    const s = (i / laserSegments) * laserBeamProgress;
    // Slight S-like/arch tidal distortion in non-uniform field
    const lx = -halfW + s * cabinWidth;
    const ly = laserStartY - 0.14 * Math.sin(Math.PI * s);
    laserPoints.push({ x: lx, y: ly });
  }

  // Representative strong tidal differential acceleration across 4m near a compact star
  const tidalAccel = 2.45;

  return {
    ballPos: { x: -horizX, y: midY },
    featherPos: { x: horizX, y: midY },
    tidalTopPos: { x: 0, y: Math.min(cabinHeight - 0.25, midY + vertOffset) },
    tidalBottomPos: { x: 0, y: Math.max(0.25, midY - vertOffset) },
    laserPoints,
    laserDeflectionMeters: 0.14,
    cabinProperAccelG: 0.0,
    cabinProperAccelMs2: 0.0,
    objectCoordinateAccelMs2: 0.0,
    ballProperAccelG: 0.0,
    tidalDifferentialAccelMs2: tidalAccel,
  };
}

// ============================================================================
// 7. Geodesic Deviation Solver (Sphere / Flat / Saddle Curvature Manifolds)
// ============================================================================

export interface GeodesicDeviationResult {
  geometry: DeviationGeometry;
  /** Gaussian curvature K at origin (+1/R^2, 0, -1/R^2) */
  gaussianCurvatureK: number;
  /** Full path of geodesic 1 from start to current progress */
  geodesic1: Vec3[];
  /** Full path of geodesic 2 from start to current progress */
  geodesic2: Vec3[];
  /** Current endpoint of geodesic 1 */
  head1: Vec3;
  /** Current endpoint of geodesic 2 */
  head2: Vec3;
  /** Deviation vector pointing from head1 to head2 */
  deviationVector: Vec3;
  /** Scalar separation distance xi = |head2 - head1| (intrinsic arc separation) */
  separation: number;
  /** Initial separation xi_0 at progress = 0 */
  initialSeparation: number;
  /** Convergence/divergence angle in degrees (positive = converging, negative = diverging) */
  convergenceAngleDeg: number;
  /** Jacobi tidal acceleration d^2 xi / ds^2 = -K * xi */
  tidalAcceleration: number;
}

/**
 * Evaluate a point on the 3D manifold surface for rendering meshes in the Geodesic Deviation Visualizer.
 * u, v in [-1, 1] for flat/saddle, or spherical angles for sphere.
 */
export function evaluateDeviationSurface(
  geometry: DeviationGeometry,
  u: number,
  v: number,
  radius = 3.2,
): Vec3 {
  if (geometry === 'sphere') {
    // u in [-1, 1] -> longitude [-pi, pi], v in [-1, 1] -> latitude [-pi/2, pi/2]
    const lon = u * Math.PI;
    const lat = v * (Math.PI / 2);
    return {
      x: radius * Math.cos(lat) * Math.sin(lon),
      y: radius * Math.sin(lat),
      z: radius * Math.cos(lat) * Math.cos(lon),
    };
  }

  const extent = radius * 1.45;
  const x = u * extent;
  const z = v * extent;
  if (geometry === 'flat') {
    return { x, y: 0, z };
  }

  // Saddle (hyperbolic paraboloid): y = (z^2 - x^2) / (2 * R_s) -> Gaussian curvature K = -1 / R_s^2 at origin
  const rs = radius * 1.45;
  const y = (z * z - x * x) / (2 * rs);
  return { x, y, z };
}

/**
 * Compute two initially parallel geodesics and their live geodesic deviation vector
 * across positive (sphere), zero (flat), and negative (saddle) curvature manifolds.
 */
export function computeGeodesicDeviation(
  geometry: DeviationGeometry,
  progress: number,
  segments = 64,
  radius = 3.2,
): GeodesicDeviationResult {
  const p = Math.min(1, Math.max(0, progress));
  const geodesic1: Vec3[] = [];
  const geodesic2: Vec3[] = [];
  const steps = Math.max(2, Math.round(segments * Math.max(0.02, p)));

  if (geometry === 'sphere') {
    // Two meridians starting at Equator (lat = 0) at longitudes +/- dLon/2, both heading due North!
    const dLon = 0.7; // radians (~40.1 deg longitude separation at equator)
    const lon1 = -dLon / 2;
    const lon2 = +dLon / 2;
    const maxLat = Math.PI / 2; // North Pole!
    const currentLat = p * maxLat;

    for (let i = 0; i <= steps; i++) {
      const lat = (i / steps) * currentLat;
      geodesic1.push({
        x: radius * Math.cos(lat) * Math.sin(lon1),
        y: radius * Math.sin(lat),
        z: radius * Math.cos(lat) * Math.cos(lon1),
      });
      geodesic2.push({
        x: radius * Math.cos(lat) * Math.sin(lon2),
        y: radius * Math.sin(lat),
        z: radius * Math.cos(lat) * Math.cos(lon2),
      });
    }

    const head1 = geodesic1[geodesic1.length - 1];
    const head2 = geodesic2[geodesic2.length - 1];
    const K = 1 / (radius * radius);
    const initialSeparation = radius * dLon;
    // Exact Jacobi solution on sphere of curvature K = 1/R^2: xi(lat) = xi_0 * cos(lat)
    const separation = initialSeparation * Math.cos(currentLat);
    // Relative angle between the two tangent vectors as they converge toward North Pole
    const convergenceAngleDeg = dLon * Math.sin(currentLat) * DEG_PER_RAD;

    return {
      geometry,
      gaussianCurvatureK: K,
      geodesic1,
      geodesic2,
      head1,
      head2,
      deviationVector: {
        x: head2.x - head1.x,
        y: head2.y - head1.y,
        z: head2.z - head1.z,
      },
      separation,
      initialSeparation,
      convergenceAngleDeg,
      tidalAcceleration: -K * separation,
    };
  }

  if (geometry === 'flat') {
    const halfSep = radius * 0.35;
    const length = radius * 2.2;
    const zStart = -length * 0.5;
    const zEnd = zStart + p * length;

    for (let i = 0; i <= steps; i++) {
      const z = zStart + (i / steps) * (zEnd - zStart);
      geodesic1.push({ x: -halfSep, y: 0.02, z });
      geodesic2.push({ x: +halfSep, y: 0.02, z });
    }

    const head1 = geodesic1[geodesic1.length - 1];
    const head2 = geodesic2[geodesic2.length - 1];
    const initialSeparation = 2 * halfSep;

    return {
      geometry,
      gaussianCurvatureK: 0,
      geodesic1,
      geodesic2,
      head1,
      head2,
      deviationVector: {
        x: head2.x - head1.x,
        y: head2.y - head1.y,
        z: head2.z - head1.z,
      },
      separation: initialSeparation,
      initialSeparation,
      convergenceAngleDeg: 0,
      tidalAcceleration: 0,
    };
  }

  // 'saddle' (negative Gaussian curvature K = -1 / rs^2):
  // Initially parallel geodesics at z = 0 (x = +/- x0, dx/dz = 0) diverge as x(s) = x0 * cosh(s / rs)
  const rs = radius * 1.45;
  const K = -1 / (rs * rs);
  const x0 = radius * 0.24;
  const zMax = radius * 1.32;
  const currentZ = p * zMax;

  for (let i = 0; i <= steps; i++) {
    const z = (i / steps) * currentZ;
    // Exact Jacobi divergence profile projected onto the saddle y = (z^2 - x^2)/(2*rs)
    const xMag = x0 * Math.cosh(z / rs);
    const y = (z * z - xMag * xMag) / (2 * rs) + 0.03;
    geodesic1.push({ x: -xMag, y, z });
    geodesic2.push({ x: +xMag, y, z });
  }

  const head1 = geodesic1[geodesic1.length - 1];
  const head2 = geodesic2[geodesic2.length - 1];
  const initialSeparation = 2 * x0;
  const separation = initialSeparation * Math.cosh(currentZ / rs);
  const slope = (x0 / rs) * Math.sinh(currentZ / rs);
  // Negative convergence angle denotes divergence
  const convergenceAngleDeg = -2 * Math.atan(slope) * DEG_PER_RAD;

  return {
    geometry,
    gaussianCurvatureK: K,
    geodesic1,
    geodesic2,
    head1,
    head2,
    deviationVector: {
      x: head2.x - head1.x,
      y: head2.y - head1.y,
      z: head2.z - head1.z,
    },
    separation,
    initialSeparation,
    convergenceAngleDeg,
    tidalAcceleration: -K * separation, // Positive! Geodesics accelerate apart
  };
}
