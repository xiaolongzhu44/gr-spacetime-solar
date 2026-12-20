/**
 * Shared TypeScript interfaces, enums, and default configurations
 * for the General Relativity Spacetime Lab (广义相对论时空实验室).
 */

export type AppMode = 'solar' | 'equivalence';

export type SpacetimeVisMode = 'flamm2d' | 'lattice3d' | 'both';

export type BodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export type PlanetId = Exclude<BodyId, 'sun'>;

export type SolarFocusBody = 'overview' | BodyId;

export type EquivalenceSubMode = 'elevator' | 'geodesic' | 'deviation';

export type ElevatorState = 'earth_gravity' | 'rocket_accel' | 'free_fall' | 'tidal';

export type ElevatorExperiment = 'drop' | 'laser' | 'both';

export type DeviationGeometry = 'sphere' | 'flat' | 'saddle';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Configuration for Mode 1: Solar System Spacetime Curvature Simulation.
 */
export interface SolarSystemConfig {
  /** Curvature visualization mode: 2D Flamm paraboloid sheet, 3D volumetric lattice, or both */
  visMode: SpacetimeVisMode;
  /** Visual depth/contraction multiplier (0.2 – 3.0) */
  curvatureExaggeration: number;
  /** Relativistic effect multiplier (1 – 1e5) for visible Mercury precession & light deflection */
  relativisticBoost: number;
  /** Simulation playback speed multiplier */
  timeScale: number;
  /** Pause/resume orbital evolution */
  paused: boolean;
  /** Active camera focus target */
  focusBody: SolarFocusBody;
  /** Overlay Newtonian closed ellipse alongside GR precessing Mercury orbit */
  showNewtonianComparison: boolean;
  /** Show gravitational time-dilation comparison clocks */
  showClocks: boolean;
  /** Show planetary orbital paths */
  showOrbits: boolean;
  /** Show Simplified Chinese floating labels */
  showLabels: boolean;
  /** Show null geodesic photon rays deflected by the Sun */
  showLightRays: boolean;
  /** Color spacetime sheet/lattice by curvature intensity heatmap */
  showCurvatureHeatmap: boolean;
}

/**
 * Configuration for Mode 2: Equivalence Principle & Geodesic Lab.
 */
export interface EquivalenceConfig {
  /** Active sub-experiment */
  subMode: EquivalenceSubMode;
  /** Einstein elevator physical scenario */
  elevatorState: ElevatorState;
  /** Experiment active inside the elevator */
  elevatorExperiment: ElevatorExperiment;
  /**
   * Free-fall geodesic surface morph parameter in [0, 1]:
   * 0 = Curved spacetime manifold (free-fall geodesic is straight, ground accelerates upward)
   * 1 = Flat coordinate projection (ground is flat horizontal, free-fall is parabolic h(t)=h0-0.5gt^2)
   */
  geodesicMorph: number;
  /** Normalized progress of the free-fall object along its worldline in [0, 1] */
  geodesicProgress: number;
  /** Render the ground observer's worldline (proper acceleration +g) */
  showGroundWorldline: boolean;
  /** Display live accelerometer readouts on objects and ground/cabin */
  showAccelerometers: boolean;
  /** Render Christoffel connection / geodesic equation tangent & deviation vectors */
  showChristoffelVectors: boolean;
  /** Geometry manifold for geodesic deviation visualizer */
  deviationGeometry: DeviationGeometry;
  /** Normalized propagation distance along the pair of geodesics in [0, 1] */
  deviationProgress: number;
  /** Play/pause animated evolution */
  playing: boolean;
}

/**
 * Per-body gravitational clock telemetry entry.
 */
export interface ClockTelemetry {
  bodyId: BodyId;
  nameZh: string;
  /** Proper time rate dTau/dt at surface (for Sun) or orbital position (for planets) */
  properTimeRate: number;
  /** Fractional slowdown relative to distant flat-space clock: (1 - dTau/dt) * 1e6 (ppm) */
  timeDilationOffsetPpm: number;
  /** Accumulated coordinate time in simulation seconds */
  coordinateTimeSec: number;
  /** Accumulated proper time in simulation seconds */
  properTimeSec: number;
  /** Lag behind distant coordinate clock (coordinateTimeSec - properTimeSec) */
  lagSec: number;
}

/**
 * Real-time physics telemetry snapshot for Mode 1 (Solar System).
 */
export interface SolarTelemetry {
  /** Elapsed simulation coordinate time in Earth days */
  coordinateTimeDays: number;
  /** Currently inspected body */
  selectedBodyId: SolarFocusBody;
  selectedBodyNameZh: string;
  /** Schwarzschild radius r_s = 2GM/c^2 of selected body (or Sun if overview), in meters */
  schwarzschildRadiusMeters: number;
  /** Sun's exact Schwarzschild radius (~2953.3 m) */
  sunSchwarzschildRadiusMeters: number;
  /** Orbital distance in AU (0 for Sun/overview) */
  orbitalRadiusAU: number;
  /** Schwarzschild metric component g_tt = -(1 - r_s/r) */
  metricGtt: number;
  /** Schwarzschild metric component g_rr = 1 / (1 - r_s/r) */
  metricGrr: number;
  /** Local gravitational time dilation factor dTau/dt */
  timeDilationFactor: number;
  /** Fractional difference 1 - dTau/dt */
  timeDilationFractionalDiff: number;
  /** Exact physical Mercury perihelion precession (~42.98 arcsec/century) */
  mercuryPrecessionArcsecPerCenturyReal: number;
  /** Current boosted precession per orbit in degrees */
  mercuryPrecessionDegPerOrbitVisual: number;
  /** Accumulated Mercury perihelion precession angle in degrees */
  mercuryAccumulatedPrecessionDeg: number;
  /** Exact Einstein light deflection at solar limb (~1.751 arcsec) */
  lightDeflectionArcsecReal: number;
  /** Boosted visual grazing light deflection in degrees */
  lightDeflectionDegVisual: number;
  /** Comparison clock readouts */
  clocks: ClockTelemetry[];
}

/**
 * Real-time physics telemetry snapshot for Mode 2 (Equivalence Principle & Geodesic Lab).
 */
export interface EquivalenceTelemetry {
  subMode: EquivalenceSubMode;
  elevatorState: ElevatorState;
  /** Proper acceleration measured by an accelerometer attached to the cabin/ground (in g) */
  properAccelerationG: number;
  /** Proper acceleration in m/s^2 */
  properAccelerationMs2: number;
  /** Coordinate acceleration of a dropped test mass inside the cabin (in m/s^2) */
  coordinateAccelerationMs2: number;
  /** Proper acceleration measured by an accelerometer attached to the free-falling ball (in g) */
  freeFallProperAccelerationG: number;
  /** Differential tidal acceleration across the cabin in m/s^2 (nonzero in tidal mode) */
  tidalDifferentialAccelMs2: number;
  /** Ball & feather heights in meters (identical in vacuum!) */
  ballHeightMeters: number;
  featherHeightMeters: number;
  /** Visual laser vertical sag across the cabin in meters */
  laserDeflectionMeters: number;
  /** Current geodesic morph [0, 1] and progress [0, 1] */
  geodesicMorph: number;
  geodesicProgress: number;
  /** Free-fall physical kinematics in weak-field projection */
  freeFallTimeSec: number;
  freeFallHeightMeters: number;
  freeFallVelocityMs: number;
  /** Christoffel symbol Gamma^r_tt = GM / (c^2 r^2) at Earth surface (m^-1) */
  christoffelGammaRtt: number;
  /** Effective coordinate gravitational acceleration c^2 * Gamma^r_tt (m/s^2) */
  christoffelAccelMs2: number;
  /** Geodesic equation term d^2r/dtau^2 (m/s^2) */
  geodesicTermD2rDtau2: number;
  /** Geodesic equation connection term -c^2 * Gamma^r_tt * (dt/dtau)^2 (m/s^2) */
  geodesicTermConnection: number;
  /** Gravitational time dilation dTau/dt at release height vs ground */
  properTimeAtTopRate: number;
  properTimeAtBottomRate: number;
  /** Geodesic deviation manifold metrics */
  deviationGeometry: DeviationGeometry;
  /** Gaussian curvature K of the active manifold (1/R^2, 0, or -1/R^2) */
  gaussianCurvatureK: number;
  /** Current separation distance xi between the two initially parallel geodesics */
  geodesicSeparation: number;
  /** Convergence/divergence angle between the two geodesics in degrees */
  geodesicConvergenceAngleDeg: number;
  /** Tidal acceleration norm d^2 xi / ds^2 = -K * xi */
  tidalAccelerationNorm: number;
}

/**
 * Physical & visual properties of a celestial body in the Solar System.
 */
export interface MoonData {
  id: string;
  nameZh: string;
  nameEn: string;
  massKg: number;
  radiusMeters: number;
  orbitalRadiusMeters: number;
  orbitalPeriodDays: number;
  visualRadius: number;
  visualOrbitRadius: number;
  visualOrbitPeriodSec: number;
  color: string;
}

export interface RingData {
  innerRadiusVisual: number;
  outerRadiusVisual: number;
  tiltDeg: number;
  innerColor: string;
  outerColor: string;
  opacity: number;
}

export interface SolarBodyData {
  id: BodyId;
  nameZh: string;
  nameEn: string;
  /** Real mass in kg */
  massKg: number;
  /** Real mean radius in meters */
  radiusMeters: number;
  /** Exact Schwarzschild radius r_s = 2GM/c^2 in meters */
  schwarzschildRadiusMeters: number;
  /** Surface gravitational time dilation dTau/dt = sqrt(1 - r_s/R) */
  surfaceTimeDilation: number;
  /** Real semi-major axis in AU (0 for Sun) */
  semiMajorAxisAU: number;
  /** Real orbital eccentricity (0 for Sun) */
  eccentricity: number;
  /** Real orbital inclination relative to ecliptic in degrees */
  inclinationDeg: number;
  /** Real orbital period in Earth days (0 for Sun) */
  orbitalPeriodDays: number;
  /** Axial tilt in degrees */
  axialTiltDeg: number;
  /** Real mean orbital speed in m/s (0 for Sun) */
  meanOrbitalSpeedMs: number;
  /** Visual display radius in 3D scene units */
  visualRadius: number;
  /** Visual semi-major axis in 3D scene units (0 for Sun) */
  visualSemiMajorAxis: number;
  /** Visual orbital period in seconds at timeScale = 1 (0 for Sun) */
  visualOrbitalPeriodSec: number;
  /** Normalized visual mass weight for spacetime well / lattice perturbation */
  visualMassWeight: number;
  /** Softening radius in scene units for smooth potential well */
  visualSofteningRadius: number;
  /** Base display hex color */
  color: string;
  /** Optional accent/emissive hex color */
  accentColor: string;
  /** Brief Simplified Chinese physics note */
  descriptionZh: string;
  /** Optional major moon (e.g. Earth's Moon) */
  moon?: MoonData;
  /** Optional planetary ring system (e.g. Saturn) */
  rings?: RingData;
}

/**
 * Mass source descriptor passed into spacetime curvature & 3D lattice evaluators.
 */
export interface MassSource {
  id: string;
  x: number;
  y?: number;
  z: number;
  /** Visual mass weight (Sun = 1.0, planets scaled visibly) */
  visualMass: number;
  /** Softening radius in scene units to avoid numerical singularity at r = 0 */
  softeningRadius: number;
  /** Effective visual Schwarzschild throat radius */
  schwarzschildVisual: number;
}

export const DEFAULT_SOLAR_CONFIG: SolarSystemConfig = {
  visMode: 'flamm2d',
  curvatureExaggeration: 1.0,
  relativisticBoost: 25000,
  timeScale: 1.0,
  paused: false,
  focusBody: 'overview',
  showNewtonianComparison: true,
  showClocks: true,
  showOrbits: true,
  showLabels: true,
  showLightRays: true,
  showCurvatureHeatmap: true,
};

export const DEFAULT_EQUIVALENCE_CONFIG: EquivalenceConfig = {
  subMode: 'elevator',
  elevatorState: 'earth_gravity',
  elevatorExperiment: 'both',
  geodesicMorph: 0.0,
  geodesicProgress: 0.0,
  showGroundWorldline: true,
  showAccelerometers: true,
  showChristoffelVectors: true,
  deviationGeometry: 'sphere',
  deviationProgress: 0.0,
  playing: true,
};

export const INITIAL_SOLAR_TELEMETRY: SolarTelemetry = {
  coordinateTimeDays: 0,
  selectedBodyId: 'overview',
  selectedBodyNameZh: '太阳系全景',
  schwarzschildRadiusMeters: 2953.339,
  sunSchwarzschildRadiusMeters: 2953.339,
  orbitalRadiusAU: 0,
  metricGtt: -(1 - 2953.339 / 6.957e8),
  metricGrr: 1 / (1 - 2953.339 / 6.957e8),
  timeDilationFactor: Math.sqrt(1 - 2953.339 / 6.957e8),
  timeDilationFractionalDiff: 1 - Math.sqrt(1 - 2953.339 / 6.957e8),
  mercuryPrecessionArcsecPerCenturyReal: 42.98,
  mercuryPrecessionDegPerOrbitVisual: 0,
  mercuryAccumulatedPrecessionDeg: 0,
  lightDeflectionArcsecReal: 1.751,
  lightDeflectionDegVisual: 0,
  clocks: [],
};

export const INITIAL_EQUIVALENCE_TELEMETRY: EquivalenceTelemetry = {
  subMode: 'elevator',
  elevatorState: 'earth_gravity',
  properAccelerationG: 1.0,
  properAccelerationMs2: 9.80665,
  coordinateAccelerationMs2: -9.80665,
  freeFallProperAccelerationG: 0.0,
  tidalDifferentialAccelMs2: 0.0,
  ballHeightMeters: 3.2,
  featherHeightMeters: 3.2,
  laserDeflectionMeters: 0,
  geodesicMorph: 0,
  geodesicProgress: 0,
  freeFallTimeSec: 0,
  freeFallHeightMeters: 10,
  freeFallVelocityMs: 0,
  christoffelGammaRtt: 9.80665 / (299792458 * 299792458),
  christoffelAccelMs2: 9.80665,
  geodesicTermD2rDtau2: -9.80665,
  geodesicTermConnection: -9.80665,
  properTimeAtTopRate: 1,
  properTimeAtBottomRate: 1,
  deviationGeometry: 'sphere',
  gaussianCurvatureK: 1,
  geodesicSeparation: 1,
  geodesicConvergenceAngleDeg: 0,
  tidalAccelerationNorm: -1,
};
