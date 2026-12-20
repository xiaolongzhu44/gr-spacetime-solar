import { describe, expect, it } from 'vitest';
import {
  analyticalPerihelionPrecessionArcsecPerCentury,
  analyticalPerihelionPrecessionRad,
  computeChristoffelGeodesicTerms,
  computeGeodesicDeviation,
  einsteinDeflectionAngleArcsec,
  evaluateElevatorKinematics,
  evaluateGeodesicSurfacePoint,
  evaluateLatticeDisplacement,
  evaluateSpacetimeWell,
  flammParaboloidExact,
  flammWellDepth,
  freeFallHeightAtTime,
  freeFallTotalTime,
  gravitationalTimeDilation,
  integrateNullGeodesicRK4,
  integrateRelativisticOrbit,
  orbitalRelativisticGamma,
  orbitalTimeDilation,
  sampleFreeFallGeodesicWorldline,
  sampleGroundWorldline,
  schwarzschildMetric,
  schwarzschildRadius,
} from '../grMath';
import { PHYSICS_CONSTANTS, SOLAR_BODIES, SOLAR_BODY_MAP } from '../solarData';
import type { MassSource } from '../../types/simulation';

const { AU, C, M_SUN, R_SUN, M_EARTH, R_EARTH, G_EARTH } = PHYSICS_CONSTANTS;

describe('Schwarzschild Metric & Solar Data', () => {
  it('computes accurate Schwarzschild radius for the Sun (~2953 m) and Earth (~8.87 mm)', () => {
    const rsSun = schwarzschildRadius(M_SUN);
    expect(rsSun).toBeGreaterThan(2952);
    expect(rsSun).toBeLessThan(2955);
    expect(SOLAR_BODY_MAP.sun.schwarzschildRadiusMeters).toBeCloseTo(rsSun, 6);

    const rsEarth = schwarzschildRadius(M_EARTH);
    expect(rsEarth).toBeCloseTo(0.00887, 4);
  });

  it('satisfies Schwarzschild metric identities and time dilation monotonicity', () => {
    const mSurface = schwarzschildMetric(R_SUN, M_SUN);
    const mMercury = schwarzschildMetric(0.387098 * AU, M_SUN);
    const mEarth = schwarzschildMetric(1.0 * AU, M_SUN);
    const mNeptune = schwarzschildMetric(30.11 * AU, M_SUN);

    // g_tt * g_rr = -1 everywhere outside the event horizon
    expect(mSurface.g_tt * mSurface.g_rr).toBeCloseTo(-1, 12);
    expect(mEarth.g_tt * mEarth.g_rr).toBeCloseTo(-1, 12);
    expect(mSurface.outsideHorizon).toBe(true);

    // Clocks tick strictly slower deeper in the gravity well
    expect(mSurface.timeDilation).toBeLessThan(mMercury.timeDilation);
    expect(mMercury.timeDilation).toBeLessThan(mEarth.timeDilation);
    expect(mEarth.timeDilation).toBeLessThan(mNeptune.timeDilation);
    expect(mNeptune.timeDilation).toBeLessThan(1.0);

    // Solar surface gravitational redshift/dilation ~ 2.12e-6
    expect(1 - gravitationalTimeDilation(R_SUN, M_SUN)).toBeCloseTo(2.1225e-6, 9);

    // Moving orbital clock ticks slower than static clock at same radius
    const earthOrbitalClock = orbitalTimeDilation(AU, 29780, M_SUN);
    expect(earthOrbitalClock).toBeLessThan(mEarth.timeDilation);
  });

  it('orders planet visual distances monotonically without orbital overlap', () => {
    const planets = SOLAR_BODIES.filter((b) => b.id !== 'sun');
    expect(planets).toHaveLength(8);
    for (let i = 1; i < planets.length; i++) {
      const prev = planets[i - 1];
      const curr = planets[i];
      const prevAphelion = prev.visualSemiMajorAxis * (1 + prev.eccentricity);
      const currPerihelion = curr.visualSemiMajorAxis * (1 - curr.eccentricity);
      expect(currPerihelion).toBeGreaterThan(prevAphelion);
    }
  });
});

describe("Flamm's Paraboloid & 3D Volumetric Lattice", () => {
  const sampleMasses: MassSource[] = [
    { id: 'sun', x: 0, z: 0, visualMass: 1.0, softeningRadius: 3.1, schwarzschildVisual: 1.4 },
    { id: 'jupiter', x: 36, z: 0, visualMass: 0.16, softeningRadius: 2.3, schwarzschildVisual: 0.25 },
  ];

  it("matches exact Flamm's paraboloid formula and produces smooth monotonic gravity well", () => {
    const rs = 1.4;
    expect(flammParaboloidExact(rs, rs)).toBe(0);
    expect(flammParaboloidExact(10, rs)).toBeCloseTo(2 * Math.sqrt(rs * (10 - rs)), 10);

    const depthCore = flammWellDepth(0, rs, 60);
    const depthMid = flammWellDepth(12, rs, 60);
    const depthRim = flammWellDepth(60, rs, 60);
    expect(depthCore).toBeLessThan(depthMid);
    expect(depthMid).toBeLessThan(depthRim);
    expect(depthRim).toBeCloseTo(0, 10);

    const sNear = evaluateSpacetimeWell(4, 0, sampleMasses, 1.0);
    const sFar = evaluateSpacetimeWell(55, 0, sampleMasses, 1.0);
    expect(sNear.height).toBeLessThan(sFar.height);
    expect(sNear.curvature).toBeGreaterThan(sFar.curvature);
  });

  it('pulls 3D lattice nodes radially inward without overshooting mass centers', () => {
    const pos = { x: 10, y: 6, z: -4 };
    const sample = evaluateLatticeDisplacement(pos, sampleMasses, 1.2);
    // Displacement points inward toward the Sun at origin
    expect(sample.displacement.x).toBeLessThan(0);
    expect(sample.displacement.y).toBeLessThan(0);
    expect(sample.displacement.z).toBeGreaterThan(0);

    const rOrig = Math.hypot(pos.x, pos.y, pos.z);
    const rDisp = Math.hypot(sample.displaced.x, sample.displaced.y, sample.displaced.z);
    expect(rDisp).toBeLessThan(rOrig);
    expect(rDisp).toBeGreaterThan(0);
  });
});

describe('Relativistic Orbit RK4 Integrator (Mercury Precession)', () => {
  const mercury = SOLAR_BODY_MAP.mercury;
  const aMercuryMeters = mercury.semiMajorAxisAU * AU;

  it('matches Einstein analytical Mercury perihelion precession (~42.98 arcsec/century)', () => {
    const arcsecPerCentury = analyticalPerihelionPrecessionArcsecPerCentury(
      aMercuryMeters,
      mercury.eccentricity,
      mercury.orbitalPeriodDays,
      M_SUN,
      1,
    );
    expect(arcsecPerCentury).toBeGreaterThan(42.5);
    expect(arcsecPerCentury).toBeLessThan(43.5);
  });

  it('produces zero precession for Newtonian gravity and accurate prograde precession with GR boost', () => {
    // Newtonian baseline (gamma = 0)
    const newtonian = integrateRelativisticOrbit({
      eccentricity: mercury.eccentricity,
      gamma: 0,
      orbits: 3,
      stepsPerOrbit: 1000,
    });
    expect(Math.abs(newtonian.measuredPrecessionPerOrbitRad)).toBeLessThan(1e-4);

    // Boosted GR (boost = 1e5 -> gamma ~ 0.00255, ~2.88 deg/orbit)
    const boost1 = 1e5;
    const gamma1 = orbitalRelativisticGamma(aMercuryMeters, M_SUN, boost1);
    const expected1 = analyticalPerihelionPrecessionRad(
      aMercuryMeters,
      mercury.eccentricity,
      M_SUN,
      boost1,
    );
    const gr1 = integrateRelativisticOrbit({
      eccentricity: mercury.eccentricity,
      gamma: gamma1,
      orbits: 4,
      stepsPerOrbit: 1200,
    });

    // Prograde (positive) advance matching Einstein formula within 3% (higher-order strong-field terms are ~O(gamma^2))
    expect(gr1.measuredPrecessionPerOrbitRad).toBeGreaterThan(0);
    expect(gr1.measuredPrecessionPerOrbitRad / expected1).toBeGreaterThan(0.97);
    expect(gr1.measuredPrecessionPerOrbitRad / expected1).toBeLessThan(1.04);

    // Scaling check: doubling boost approximately doubles precession per orbit
    const boost2 = 2e5;
    const gamma2 = orbitalRelativisticGamma(aMercuryMeters, M_SUN, boost2);
    const gr2 = integrateRelativisticOrbit({
      eccentricity: mercury.eccentricity,
      gamma: gamma2,
      orbits: 4,
      stepsPerOrbit: 1200,
    });
    const ratio = gr2.measuredPrecessionPerOrbitRad / gr1.measuredPrecessionPerOrbitRad;
    expect(ratio).toBeGreaterThan(1.95);
    expect(ratio).toBeLessThan(2.08);
  });
});

describe('Null Geodesic (Light Deflection) RK4 Integrator', () => {
  it('reproduces Einstein solar limb deflection (~1.75 arcsec) analytically and numerically via RK4', () => {
    const analyticArcsec = einsteinDeflectionAngleArcsec(R_SUN, M_SUN, 1);
    expect(analyticArcsec).toBeGreaterThan(1.74);
    expect(analyticArcsec).toBeLessThan(1.76);

    // Numerical RK4 integration at solar limb in exact physical meters
    const rsSun = schwarzschildRadius(M_SUN);
    const ray = integrateNullGeodesicRK4({
      impactParam: R_SUN,
      rsEffective: rsSun,
      startX: R_SUN * 120,
      captureRadius: R_SUN * 0.5,
      maxSteps: 4000,
    });

    expect(ray.captured).toBe(false);
    expect(ray.deflectionAngleArcsec).toBeGreaterThan(1.72);
    expect(ray.deflectionAngleArcsec).toBeLessThan(1.78);
  });

  it('captures photons inside the critical capture radius and bends closer rays more strongly', () => {
    const rayClose = integrateNullGeodesicRK4({
      impactParam: 6,
      rsEffective: 0.45,
      startX: 60,
      captureRadius: 3.2,
    });
    const rayFar = integrateNullGeodesicRK4({
      impactParam: 14,
      rsEffective: 0.45,
      startX: 60,
      captureRadius: 3.2,
    });
    expect(rayClose.captured).toBe(false);
    expect(rayFar.captured).toBe(false);
    expect(rayClose.deflectionAngleRad).toBeGreaterThan(rayFar.deflectionAngleRad);

    const rayCaptured = integrateNullGeodesicRK4({
      impactParam: 1.5,
      rsEffective: 0.45,
      startX: 60,
      captureRadius: 3.2,
    });
    expect(rayCaptured.captured).toBe(true);
  });
});

describe('Free-Fall Geodesic Lab & Christoffel Symbols', () => {
  const h0 = 10.0;

  it('renders free-fall geodesic as a straight 3D line at morph=0 and exact Newtonian parabola at morph=1', () => {
    const T = freeFallTotalTime(h0, G_EARTH);

    // At morph = 0 (curved spacetime manifold), free-fall worldline is strictly straight in 3D
    const curvedGeo = sampleFreeFallGeodesicWorldline(0, 40, { initialHeightMeters: h0 });
    const y0 = curvedGeo[0].y;
    const z0 = curvedGeo[0].z;
    for (const pt of curvedGeo) {
      expect(pt.y).toBeCloseTo(y0, 8);
      expect(pt.z).toBeCloseTo(z0, 8);
    }

    // At morph = 0, ground worldline curves upward and intersects the falling object at t = T
    const curvedGround = sampleGroundWorldline(0, 40, { initialHeightMeters: h0 });
    expect(curvedGround[0].y).toBeLessThan(curvedGround[20].y);
    expect(curvedGround[20].y).toBeLessThan(curvedGround[40].y);
    expect(curvedGround[40].y).toBeCloseTo(curvedGeo[40].y, 6);
    expect(curvedGround[40].z).toBeCloseTo(curvedGeo[40].z, 6);

    // At morph = 1 (flat projection), ground is flat horizontal and geodesic matches h(t) = h0 - 0.5*g*t^2
    const flatGround = sampleGroundWorldline(1, 20, { initialHeightMeters: h0 });
    for (const pt of flatGround) {
      expect(pt.y).toBeCloseTo(flatGround[0].y, 8);
      expect(pt.z).toBeCloseTo(0, 8);
    }

    const tMid = T * 0.5;
    const hExpected = freeFallHeightAtTime(tMid, h0, G_EARTH);
    expect(hExpected).toBeCloseTo(h0 * 0.75, 8);
    const pMidFlat = evaluateGeodesicSurfacePoint(tMid, hExpected, 1, {
      initialHeightMeters: h0,
      visualHeightSpan: 7.0,
    });
    expect(pMidFlat.z).toBeCloseTo(0, 8);
    expect(pMidFlat.y).toBeCloseTo((hExpected / h0 - 0.5) * 7.0, 8);
  });

  it('computes accurate Christoffel symbol Gamma^r_tt and gravitational time dilation gradient', () => {
    const info = computeChristoffelGeodesicTerms(100, M_EARTH, R_EARTH);
    expect(info.christoffelAccelMs2).toBeGreaterThan(9.7);
    expect(info.christoffelAccelMs2).toBeLessThan(9.9);
    expect(info.gammaRtt).toBeCloseTo(info.christoffelAccelMs2 / (C * C), 24);
    expect(info.d2rDtau2).toBeLessThan(-9.7);
    // Higher altitude clock ticks strictly faster than ground clock
    expect(info.properTimeRateAtHeight).toBeGreaterThan(info.properTimeRateAtGround);
  });
});

describe('Einstein Elevator & Geodesic Deviation', () => {
  it('demonstrates local indistinguishability between Earth gravity and 1g rocket acceleration', () => {
    const earth = evaluateElevatorKinematics('earth_gravity', 0.5);
    const rocket = evaluateElevatorKinematics('rocket_accel', 0.5);
    const freeFall = evaluateElevatorKinematics('free_fall', 0.5);
    const tidal = evaluateElevatorKinematics('tidal', 0.8);

    // Equivalence Principle: Earth gravity === 1g rocket inside cabin
    expect(earth.ballPos.y).toBeCloseTo(rocket.ballPos.y, 10);
    expect(earth.featherPos.y).toBeCloseTo(rocket.featherPos.y, 10);
    expect(earth.ballPos.y).toBeCloseTo(earth.featherPos.y, 10); // Weak Equivalence Principle
    expect(earth.laserDeflectionMeters).toBeCloseTo(rocket.laserDeflectionMeters, 10);
    expect(earth.cabinProperAccelG).toBe(1.0);
    expect(rocket.cabinProperAccelG).toBe(1.0);

    // Free fall: 0g accelerometer, straight laser
    expect(freeFall.cabinProperAccelG).toBe(0);
    expect(freeFall.laserDeflectionMeters).toBe(0);

    // Tidal: horizontal convergence + nonzero differential acceleration
    const tidalStart = evaluateElevatorKinematics('tidal', 0.0);
    expect(Math.abs(tidal.ballPos.x)).toBeLessThan(Math.abs(tidalStart.ballPos.x));
    expect(tidal.tidalDifferentialAccelMs2).toBeGreaterThan(0);
  });

  it('converges parallel geodesics to the North Pole on a sphere, keeps flat parallel, and diverges on a saddle', () => {
    const radius = 3.2;
    const sphereStart = computeGeodesicDeviation('sphere', 0, 64, radius);
    const spherePole = computeGeodesicDeviation('sphere', 1, 64, radius);

    expect(sphereStart.gaussianCurvatureK).toBeGreaterThan(0);
    expect(sphereStart.separation).toBeGreaterThan(0);
    // At progress = 1 (North Pole), both geodesics meet at (0, radius, 0)
    expect(spherePole.separation).toBeCloseTo(0, 6);
    expect(spherePole.head1.x).toBeCloseTo(0, 6);
    expect(spherePole.head1.y).toBeCloseTo(radius, 6);
    expect(spherePole.head1.z).toBeCloseTo(0, 6);
    expect(spherePole.head2.x).toBeCloseTo(0, 6);
    expect(spherePole.head2.y).toBeCloseTo(radius, 6);
    expect(spherePole.head2.z).toBeCloseTo(0, 6);
    expect(spherePole.convergenceAngleDeg).toBeGreaterThan(35);

    const flatEnd = computeGeodesicDeviation('flat', 1, 64, radius);
    expect(flatEnd.gaussianCurvatureK).toBe(0);
    expect(flatEnd.separation).toBeCloseTo(flatEnd.initialSeparation, 8);
    expect(flatEnd.convergenceAngleDeg).toBe(0);

    const saddleEnd = computeGeodesicDeviation('saddle', 1, 64, radius);
    expect(saddleEnd.gaussianCurvatureK).toBeLessThan(0);
    expect(saddleEnd.separation).toBeGreaterThan(saddleEnd.initialSeparation);
    expect(saddleEnd.convergenceAngleDeg).toBeLessThan(0);
    expect(saddleEnd.tidalAcceleration).toBeGreaterThan(0);
  });
});
