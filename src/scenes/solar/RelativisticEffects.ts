import * as THREE from 'three';
import {
  analyticalPerihelionPrecessionArcsecPerCentury,
  analyticalPerihelionPrecessionRad,
  createNormalizedOrbitState,
  einsteinDeflectionAngleArcsec,
  einsteinDeflectionAngleRad,
  integrateNullGeodesicRK4,
  keplerEllipsePoint,
  orbitalRelativisticGamma,
  stepRelativisticOrbitRK4,
  type OrbitState2D,
} from '../../physics/grMath';
import { PHYSICS_CONSTANTS, SOLAR_BODY_MAP } from '../../physics/solarData';
import { createLabelSprite, createRadialGlowTexture } from './planetTextures';

const { AU, M_SUN, R_SUN, DEG_PER_RAD } = PHYSICS_CONSTANTS;

interface PhotonBeam {
  impactParam: number;
  points: THREE.Vector3[];
  cumLen: number[];
  totalLen: number;
  line: THREE.Line;
  tangentLine: THREE.Line;
  pulseSprite: THREE.Sprite;
  phaseOffset: number;
  speed: number;
  deflectionDeg: number;
}

interface BurstPhoton {
  points: THREE.Vector3[];
  cumLen: number[];
  totalLen: number;
  progress: number;
  speed: number;
  sprite: THREE.Sprite;
  trailLine: THREE.Line;
}

/**
 * Real General Relativity visual effects in the Solar System:
 * 1. Mercury Perihelion Precession (RK4 relativistic orbit + golden rosette trail
 *    + optional dashed cyan Newtonian ellipse + perihelion/aphelion advancing markers).
 * 2. Gravitational Light Bending (Null Geodesic RK4 grazing photon rays, undeflected
 *    dashed tangents, animated glowing photon pulses, burst emitter, & deflection angle arc).
 */
export class RelativisticEffects {
  public readonly group = new THREE.Group();

  // --- Mercury RK4 Relativistic Orbit & Rosette ---
  private readonly mercuryData = SOLAR_BODY_MAP.mercury;
  private readonly mercuryScale: number;
  private readonly mercuryGroup = new THREE.Group();
  private mercuryState: OrbitState2D;
  private mercuryPrevR: number;
  private mercuryPrevPrevR: number;
  private mercuryPrevAngle: number;
  private mercuryUnwrappedAngle = 0;
  private lastPeriAngleUnwrapped = 0;
  private stepsSincePeri = 0;
  private accumulatedPrecessionRad = 0;

  private readonly maxTrailPoints = 1500;
  private readonly trailPoints: Array<{ x: number; z: number }> = [];
  private readonly trailPositions: Float32Array;
  private readonly trailColors: Float32Array;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.LineBasicMaterial;
  private readonly trailLine: THREE.Line;

  // Newtonian comparison visuals (closed dashed cyan ellipse + initial/current perihelion markers)
  private readonly newtonianGroup = new THREE.Group();
  private readonly newtonianEllipse: THREE.Line;
  private readonly initialPeriMarker: THREE.Sprite;
  private readonly currentPeriMarker: THREE.Sprite;
  private readonly aphelionMarker: THREE.Sprite;
  private readonly apsidalAxisGeo: THREE.BufferGeometry;
  private readonly apsidalAxisLine: THREE.Line;

  // --- Gravitational Light Bending (Null Geodesics) ---
  private readonly lightGroup = new THREE.Group();
  private readonly burstGroup = new THREE.Group();
  private readonly photonTexture: THREE.CanvasTexture;
  private readonly goldMarkerTexture: THREE.CanvasTexture;
  private readonly cyanMarkerTexture: THREE.CanvasTexture;
  private beams: PhotonBeam[] = [];
  private burstPhotons: BurstPhoton[] = [];
  private deflectionArcLine: THREE.Line | null = null;
  private deflectionLabel: {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    material: THREE.SpriteMaterial;
  } | null = null;
  private lastBuiltBoost = -1;
  private lastVisualDeflectionDeg = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(initialBoost: number) {
    this.mercuryScale = this.mercuryData.visualSemiMajorAxis;

    // Match Mercury's orbital inclination group in CelestialSystem
    const incRad = THREE.MathUtils.degToRad(this.mercuryData.inclinationDeg * 0.45);
    this.mercuryGroup.rotation.z = incRad;
    this.group.add(this.mercuryGroup);

    this.mercuryState = createNormalizedOrbitState(this.mercuryData.eccentricity);
    this.mercuryPrevR = Math.hypot(this.mercuryState.x, this.mercuryState.y);
    this.mercuryPrevPrevR = this.mercuryPrevR;
    this.mercuryPrevAngle = Math.atan2(this.mercuryState.y, this.mercuryState.x);

    this.photonTexture = createRadialGlowTexture('#ffffff', '#38bdf8', 'rgba(56, 189, 248, 0)');
    this.goldMarkerTexture = createRadialGlowTexture('#fffbeb', '#f59e0b', 'rgba(245, 158, 11, 0)');
    this.cyanMarkerTexture = createRadialGlowTexture('#ecfeff', '#22d3ee', 'rgba(34, 211, 238, 0)');

    // 1. Golden-amber luminous rosette trail for Mercury's RK4 orbit
    this.trailPositions = new Float32Array(this.maxTrailPoints * 3);
    this.trailColors = new Float32Array(this.maxTrailPoints * 3);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailColors, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.trailLine = new THREE.Line(this.trailGeo, this.trailMat);
    this.trailLine.renderOrder = 7;
    this.mercuryGroup.add(this.trailLine);

    // 2. Newtonian Reference Closed Dashed Cyan Ellipse + Perihelion/Aphelion Markers
    this.mercuryGroup.add(this.newtonianGroup);

    const ellPts: THREE.Vector3[] = [];
    const ellSegs = 180;
    for (let i = 0; i <= ellSegs; i++) {
      const E = (i / ellSegs) * Math.PI * 2;
      const pt = keplerEllipsePoint(this.mercuryScale, this.mercuryData.eccentricity, E);
      ellPts.push(new THREE.Vector3(pt.x, 0.04, pt.y));
    }
    const ellGeo = new THREE.BufferGeometry().setFromPoints(ellPts);
    const ellMat = new THREE.LineDashedMaterial({
      color: 0x22d3ee,
      dashSize: 0.75,
      gapSize: 0.45,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.disposables.push(ellGeo, ellMat);
    this.newtonianEllipse = new THREE.Line(ellGeo, ellMat);
    this.newtonianEllipse.computeLineDistances();
    this.newtonianEllipse.renderOrder = 6;
    this.newtonianGroup.add(this.newtonianEllipse);

    // Fixed Newtonian perihelion dot (cyan) at E = 0 -> (a*(1-e), 0)
    const rPeriVis = this.mercuryScale * (1 - this.mercuryData.eccentricity);
    const rAphVis = this.mercuryScale * (1 + this.mercuryData.eccentricity);

    const initPeriMat = new THREE.SpriteMaterial({
      map: this.cyanMarkerTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(initPeriMat);
    this.initialPeriMarker = new THREE.Sprite(initPeriMat);
    this.initialPeriMarker.scale.set(1.3, 1.3, 1);
    this.initialPeriMarker.position.set(rPeriVis, 0.08, 0);
    this.initialPeriMarker.renderOrder = 12;
    this.newtonianGroup.add(this.initialPeriMarker);

    // Advancing GR perihelion marker (bright gold)
    const currPeriMat = new THREE.SpriteMaterial({
      map: this.goldMarkerTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(currPeriMat);
    this.currentPeriMarker = new THREE.Sprite(currPeriMat);
    this.currentPeriMarker.scale.set(1.65, 1.65, 1);
    this.currentPeriMarker.position.set(rPeriVis, 0.1, 0);
    this.currentPeriMarker.renderOrder = 13;
    this.newtonianGroup.add(this.currentPeriMarker);

    // Aphelion reference dot (soft cyan)
    const aphMat = new THREE.SpriteMaterial({
      map: this.cyanMarkerTexture,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(aphMat);
    this.aphelionMarker = new THREE.Sprite(aphMat);
    this.aphelionMarker.scale.set(1.05, 1.05, 1);
    this.aphelionMarker.position.set(-rAphVis, 0.08, 0);
    this.aphelionMarker.renderOrder = 12;
    this.newtonianGroup.add(this.aphelionMarker);

    // Radial apsidal axis line from Sun to current GR perihelion so precession angle is immediately obvious
    const axisBuf = new Float32Array([0, 0.08, 0, rPeriVis, 0.08, 0]);
    this.apsidalAxisGeo = new THREE.BufferGeometry();
    this.apsidalAxisGeo.setAttribute('position', new THREE.BufferAttribute(axisBuf, 3));
    const axisMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(axisMat);
    this.apsidalAxisLine = new THREE.Line(this.apsidalAxisGeo, axisMat);
    this.apsidalAxisLine.renderOrder = 7;
    this.newtonianGroup.add(this.apsidalAxisLine);

    // Pre-seed ~1.35 orbits of Mercury's RK4 trajectory so the golden rosette is visible immediately
    const seedGamma = this.computeEffectiveOrbitGamma(initialBoost);
    const seedSteps = 420;
    const seedDt = (2 * Math.PI * 1.35) / seedSteps;
    for (let i = 0; i < seedSteps; i++) {
      this.stepMercuryInternal(seedDt, seedGamma);
    }
    this.syncTrailGeometry();

    // 3. Gravitational Light Bending group
    this.group.add(this.lightGroup);
    this.group.add(this.burstGroup);
    this.rebuildLightRays(initialBoost);
  }

  /**
   * Compute RK4 dimensionless relativistic compactness gamma for Mercury.
   * For boost > 1, amplifies cleanly so rosette precession is visibly dramatic while
   * staying strictly below the strong-field capture limit (gamma <= 0.028).
   */
  private computeEffectiveOrbitBoost(relativisticBoost: number): number {
    if (relativisticBoost <= 1.01) return relativisticBoost;
    return relativisticBoost * 9.0;
  }

  private computeEffectiveOrbitGamma(relativisticBoost: number): number {
    const effBoost = this.computeEffectiveOrbitBoost(relativisticBoost);
    const rawGamma = orbitalRelativisticGamma(
      this.mercuryData.semiMajorAxisAU * AU,
      M_SUN,
      effBoost,
    );
    return Math.min(0.028, Math.max(0, rawGamma));
  }

  private stepMercuryInternal(dtNorm: number, gamma: number): void {
    const next = stepRelativisticOrbitRK4(this.mercuryState, dtNorm, gamma);
    const currR = Math.hypot(next.x, next.y);
    const rawAngle = Math.atan2(next.y, next.x);

    let dAngle = rawAngle - this.mercuryPrevAngle;
    if (dAngle < -Math.PI) dAngle += 2 * Math.PI;
    if (dAngle > Math.PI) dAngle -= 2 * Math.PI;
    const currUnwrapped = this.mercuryUnwrappedAngle + dAngle;

    this.stepsSincePeri++;

    // Detect local radial minimum (perihelion passage)
    if (
      this.stepsSincePeri > 60 &&
      this.mercuryPrevR < this.mercuryPrevPrevR &&
      this.mercuryPrevR <= currR
    ) {
      const advance = currUnwrapped - this.lastPeriAngleUnwrapped - 2 * Math.PI;
      if (Math.abs(advance) < Math.PI) {
        this.accumulatedPrecessionRad += advance;
      }
      this.lastPeriAngleUnwrapped = currUnwrapped;
      this.stepsSincePeri = 0;

      // Move advancing gold perihelion marker & apsidal line
      const px = this.mercuryState.x * this.mercuryScale;
      const pz = this.mercuryState.y * this.mercuryScale;
      this.currentPeriMarker.position.set(px, 0.12, pz);
      const axisPos = this.apsidalAxisGeo.getAttribute('position') as THREE.BufferAttribute;
      axisPos.setXYZ(1, px, 0.1, pz);
      axisPos.needsUpdate = true;
    }

    this.mercuryPrevPrevR = this.mercuryPrevR;
    this.mercuryPrevR = currR;
    this.mercuryPrevAngle = rawAngle;
    this.mercuryUnwrappedAngle = currUnwrapped;
    this.mercuryState = next;

    // Record rosette trail point
    const wx = next.x * this.mercuryScale;
    const wz = next.y * this.mercuryScale;
    const last = this.trailPoints[this.trailPoints.length - 1];
    if (!last || Math.hypot(wx - last.x, wz - last.z) > 0.16) {
      this.trailPoints.push({ x: wx, z: wz });
      if (this.trailPoints.length > this.maxTrailPoints) {
        this.trailPoints.shift();
      }
    }
  }

  private syncTrailGeometry(): void {
    const n = this.trailPoints.length;
    for (let i = 0; i < n; i++) {
      const pt = this.trailPoints[i];
      const b3 = i * 3;
      this.trailPositions[b3] = pt.x;
      this.trailPositions[b3 + 1] = 0.05;
      this.trailPositions[b3 + 2] = pt.z;

      // Luminous amber-to-white-gold gradient from oldest tail to Mercury's head
      const age = n > 1 ? i / (n - 1) : 1;
      const glow = 0.12 + 0.88 * Math.pow(age, 1.35);
      this.trailColors[b3] = glow * 1.0;
      this.trailColors[b3 + 1] = glow * (0.52 + 0.36 * age);
      this.trailColors[b3 + 2] = glow * (0.1 + 0.38 * Math.pow(age, 2));
    }

    this.trailGeo.setDrawRange(0, n);
    (this.trailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  /**
   * Compute effective visual Schwarzschild radius for null geodesic ray tracing so that
   * grazing rays deflect visibly in exact proportion to `relativisticBoost`.
   */
  private computeVisualRsForLight(relativisticBoost: number, grazingImpact: number): number {
    const targetDeflectionRad = einsteinDeflectionAngleRad(R_SUN, M_SUN, relativisticBoost);
    // In weak field, Delta_theta = 2 * rs / b -> rs = 0.5 * b * Delta_theta
    const rsVis = 0.5 * grazingImpact * targetDeflectionRad;
    // Cap safely below photon-sphere capture threshold for grazing rays (r_capture = 3.2)
    return Math.min(grazingImpact * 0.25, Math.max(1e-5, rsVis));
  }

  private clearLightBeams(): void {
    for (const b of this.beams) {
      this.lightGroup.remove(b.line, b.tangentLine, b.pulseSprite);
      b.line.geometry.dispose();
      (b.line.material as THREE.Material).dispose();
      b.tangentLine.geometry.dispose();
      (b.tangentLine.material as THREE.Material).dispose();
      b.pulseSprite.material.dispose();
    }
    this.beams = [];

    if (this.deflectionArcLine) {
      this.lightGroup.remove(this.deflectionArcLine);
      this.deflectionArcLine.geometry.dispose();
      (this.deflectionArcLine.material as THREE.Material).dispose();
      this.deflectionArcLine = null;
    }
    if (this.deflectionLabel) {
      this.lightGroup.remove(this.deflectionLabel.sprite);
      this.deflectionLabel.texture.dispose();
      this.deflectionLabel.material.dispose();
      this.deflectionLabel = null;
    }
  }

  private rebuildLightRays(relativisticBoost: number): void {
    this.clearLightBeams();
    this.lastBuiltBoost = relativisticBoost;

    const grazingImpact = 4.6;
    const rsEff = this.computeVisualRsForLight(relativisticBoost, grazingImpact);
    const impactParams = [-11.5, -7.2, -grazingImpact, grazingImpact, 7.2, 11.5];
    const startX = 56;
    const rayY = 0.42;

    let grazingResult: ReturnType<typeof integrateNullGeodesicRK4> | null = null;

    for (let idx = 0; idx < impactParams.length; idx++) {
      const b = impactParams[idx];
      const res = integrateNullGeodesicRK4({
        impactParam: b,
        rsEffective: rsEff,
        startX,
        captureRadius: SOLAR_BODY_MAP.sun.visualRadius * 1.03,
        maxSteps: 560,
      });

      if (b === grazingImpact) {
        grazingResult = res;
      }

      const pts: THREE.Vector3[] = res.points.map((p) => new THREE.Vector3(p.x, rayY, p.y));
      const cumLen: number[] = [0];
      let totalLen = 0;
      for (let i = 1; i < pts.length; i++) {
        totalLen += pts[i].distanceTo(pts[i - 1]);
        cumLen.push(totalLen);
      }

      const isInner = Math.abs(b) < 5.5;
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: isInner ? 0xfef08a : 0x7dd3fc,
        transparent: true,
        opacity: isInner ? 0.88 : 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 8;
      this.lightGroup.add(line);

      // Undeflected straight Euclidean tangent reference line
      const tanGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-startX, rayY, b),
        new THREE.Vector3(startX, rayY, b),
      ]);
      const tanMat = new THREE.LineDashedMaterial({
        color: 0x94a3b8,
        dashSize: 1.2,
        gapSize: 0.9,
        transparent: true,
        opacity: isInner ? 0.45 : 0.2,
        depthWrite: false,
      });
      const tangentLine = new THREE.Line(tanGeo, tanMat);
      tangentLine.computeLineDistances();
      tangentLine.renderOrder = 6;
      this.lightGroup.add(tangentLine);

      // Animated glowing photon pulse traveling along the bent null geodesic
      const spriteMat = new THREE.SpriteMaterial({
        map: isInner ? this.goldMarkerTexture : this.photonTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pulseSprite = new THREE.Sprite(spriteMat);
      const s = isInner ? 2.1 : 1.55;
      pulseSprite.scale.set(s, s, 1);
      pulseSprite.renderOrder = 14;
      this.lightGroup.add(pulseSprite);

      this.beams.push({
        impactParam: b,
        points: pts,
        cumLen,
        totalLen,
        line,
        tangentLine,
        pulseSprite,
        phaseOffset: idx * 0.17,
        speed: 0.24,
        deflectionDeg: res.deflectionAngleDeg,
      });
    }

    // Build visible deflection angle arc & Simplified Chinese label for the primary grazing ray
    if (grazingResult) {
      this.lastVisualDeflectionDeg = Math.abs(grazingResult.deflectionAngleDeg);
      const deflRad = Math.min(Math.PI * 0.45, Math.abs(grazingResult.deflectionAngleRad));
      if (deflRad > 0.015) {
        const arcR = 24;
        const arcPts: THREE.Vector3[] = [];
        const arcSegs = 28;
        // Origin near closest approach (0, rayY, grazingImpact), sweeping from 0 to -deflRad
        for (let i = 0; i <= arcSegs; i++) {
          const a = -(i / arcSegs) * deflRad;
          arcPts.push(
            new THREE.Vector3(
              Math.cos(a) * arcR,
              rayY + 0.06,
              grazingImpact + Math.sin(a) * arcR,
            ),
          );
        }
        const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
        const arcMat = new THREE.LineBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        this.deflectionArcLine = new THREE.Line(arcGeo, arcMat);
        this.deflectionArcLine.renderOrder = 12;
        this.lightGroup.add(this.deflectionArcLine);

        const midA = -deflRad * 0.5;
        const labelText = `光线偏折 Δθ ≈ ${this.lastVisualDeflectionDeg.toFixed(1)}°`;
        const subText = '太阳边缘实测: 1.751″';
        this.deflectionLabel = createLabelSprite(labelText, '#fde047', subText);
        this.deflectionLabel.sprite.position.set(
          Math.cos(midA) * (arcR + 4.5),
          rayY + 1.8,
          grazingImpact + Math.sin(midA) * (arcR + 4.5),
        );
        this.deflectionLabel.sprite.scale.multiplyScalar(0.88);
        this.lightGroup.add(this.deflectionLabel.sprite);
      }
    }
  }

  /**
   * Sample a position along a polyline at normalized arc-length fraction `u` in [0, 1].
   */
  private samplePolyline(points: THREE.Vector3[], cumLen: number[], totalLen: number, u: number): THREE.Vector3 {
    const targetDist = Math.min(1, Math.max(0, u)) * totalLen;
    let lo = 0;
    let hi = cumLen.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(1e-6, cumLen[hi] - cumLen[lo]);
    const frac = (targetDist - cumLen[lo]) / segLen;
    return new THREE.Vector3().lerpVectors(points[lo], points[hi], frac);
  }

  /**
   * Emit a fresh luminous burst of grazing photon wavepackets past the Sun.
   */
  public triggerPhotonBurst(relativisticBoost: number): void {
    const grazingImpact = 4.6;
    const rsEff = this.computeVisualRsForLight(relativisticBoost, grazingImpact);
    const burstImpacts = [-13.5, -9.2, -6.0, -4.4, 4.4, 6.0, 9.2, 13.5];
    const startX = 58;
    const rayY = 0.55;

    for (let i = 0; i < burstImpacts.length; i++) {
      const b = burstImpacts[i];
      const res = integrateNullGeodesicRK4({
        impactParam: b,
        rsEffective: rsEff,
        startX,
        captureRadius: SOLAR_BODY_MAP.sun.visualRadius * 1.03,
        maxSteps: 520,
      });

      const pts = res.points.map((p) => new THREE.Vector3(p.x, rayY, p.y));
      const cumLen: number[] = [0];
      let totalLen = 0;
      for (let k = 1; k < pts.length; k++) {
        totalLen += pts[k].distanceTo(pts[k - 1]);
        cumLen.push(totalLen);
      }

      const spriteMat = new THREE.SpriteMaterial({
        map: this.goldMarkerTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(2.8, 2.8, 1);
      sprite.renderOrder = 16;
      this.burstGroup.add(sprite);

      // Short glowing wake behind each burst photon
      const trailGeo = new THREE.BufferGeometry();
      const wakePts = new Float32Array(18 * 3);
      trailGeo.setAttribute('position', new THREE.BufferAttribute(wakePts, 3));
      const trailMat = new THREE.LineBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const trailLine = new THREE.Line(trailGeo, trailMat);
      trailLine.renderOrder = 15;
      this.burstGroup.add(trailLine);

      this.burstPhotons.push({
        points: pts,
        cumLen,
        totalLen,
        progress: -i * 0.012,
        speed: 0.52,
        sprite,
        trailLine,
      });
    }
  }

  /**
   * Step Mercury's relativistic RK4 orbit, animate grazing light pulses & active bursts.
   */
  public update(params: {
    dtSim: number;
    dtReal: number;
    elapsedSec: number;
    relativisticBoost: number;
    showNewtonianComparison: boolean;
    showLightRays: boolean;
    showLabels: boolean;
  }): {
    mercuryXZ: { x: number; y: number };
    mercuryPrecessionArcsecPerCenturyReal: number;
    mercuryPrecessionDegPerOrbitVisual: number;
    mercuryAccumulatedPrecessionDeg: number;
    lightDeflectionArcsecReal: number;
    lightDeflectionDegVisual: number;
  } {
    const {
      dtSim,
      dtReal,
      elapsedSec,
      relativisticBoost,
      showNewtonianComparison,
      showLightRays,
      showLabels,
    } = params;

    // 1. Step Mercury's RK4 relativistic orbit with sub-stepping for exact stability
    const gamma = this.computeEffectiveOrbitGamma(relativisticBoost);
    if (dtSim > 0) {
      const omegaNorm = (2 * Math.PI) / this.mercuryData.visualOrbitalPeriodSec;
      const totalDtNorm = omegaNorm * dtSim;
      const subSteps = Math.max(4, Math.ceil(totalDtNorm / 0.015));
      const subDt = totalDtNorm / subSteps;
      for (let s = 0; s < subSteps; s++) {
        this.stepMercuryInternal(subDt, gamma);
      }
      this.syncTrailGeometry();
    }

    this.newtonianGroup.visible = showNewtonianComparison;

    // 2. Rebuild null geodesics when relativisticBoost changes noticeably
    if (
      this.lastBuiltBoost < 0 ||
      Math.abs(relativisticBoost - this.lastBuiltBoost) / Math.max(1, this.lastBuiltBoost) > 0.02
    ) {
      this.rebuildLightRays(relativisticBoost);
    }

    this.lightGroup.visible = showLightRays;
    if (this.deflectionLabel) {
      this.deflectionLabel.sprite.visible = showLightRays && showLabels;
    }

    if (showLightRays) {
      for (const b of this.beams) {
        const u = (elapsedSec * b.speed + b.phaseOffset) % 1.0;
        const pos = this.samplePolyline(b.points, b.cumLen, b.totalLen, u);
        b.pulseSprite.position.copy(pos);
      }
    }

    // 3. Animate any active photon bursts (always visible even if static rays are toggled off)
    for (let i = this.burstPhotons.length - 1; i >= 0; i--) {
      const bp = this.burstPhotons[i];
      bp.progress += dtReal * bp.speed;
      if (bp.progress >= 1.05) {
        this.burstGroup.remove(bp.sprite, bp.trailLine);
        bp.sprite.material.dispose();
        bp.trailLine.geometry.dispose();
        (bp.trailLine.material as THREE.Material).dispose();
        this.burstPhotons.splice(i, 1);
        continue;
      }

      const visible = bp.progress >= 0 && bp.progress <= 1.0;
      bp.sprite.visible = visible;
      bp.trailLine.visible = visible;
      if (visible) {
        const headPos = this.samplePolyline(bp.points, bp.cumLen, bp.totalLen, bp.progress);
        bp.sprite.position.copy(headPos);

        const posAttr = bp.trailLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        const segCount = posAttr.count;
        for (let k = 0; k < segCount; k++) {
          const u = Math.max(0, bp.progress - (k / (segCount - 1)) * 0.09);
          const wp = this.samplePolyline(bp.points, bp.cumLen, bp.totalLen, u);
          posAttr.setXYZ(k, wp.x, wp.y, wp.z);
        }
        posAttr.needsUpdate = true;
      }
    }

    // 4. Exact analytical + visual relativistic telemetry
    const aMercuryMeters = this.mercuryData.semiMajorAxisAU * AU;
    const realPrecession = analyticalPerihelionPrecessionArcsecPerCentury(
      aMercuryMeters,
      this.mercuryData.eccentricity,
      this.mercuryData.orbitalPeriodDays,
      M_SUN,
      1,
    );
    const effBoost = this.computeEffectiveOrbitBoost(relativisticBoost);
    const cappedBoost =
      (gamma / Math.max(1e-12, orbitalRelativisticGamma(aMercuryMeters, M_SUN, 1)));
    const visualPrecessionDegPerOrbit =
      analyticalPerihelionPrecessionRad(
        aMercuryMeters,
        this.mercuryData.eccentricity,
        M_SUN,
        Math.min(effBoost, cappedBoost),
      ) * DEG_PER_RAD;

    const lightDeflectionArcsecReal = einsteinDeflectionAngleArcsec(R_SUN, M_SUN, 1);

    return {
      mercuryXZ: {
        x: this.mercuryState.x * this.mercuryScale,
        y: this.mercuryState.y * this.mercuryScale,
      },
      mercuryPrecessionArcsecPerCenturyReal: realPrecession,
      mercuryPrecessionDegPerOrbitVisual: visualPrecessionDegPerOrbit,
      mercuryAccumulatedPrecessionDeg: this.accumulatedPrecessionRad * DEG_PER_RAD,
      lightDeflectionArcsecReal,
      lightDeflectionDegVisual: this.lastVisualDeflectionDeg,
    };
  }

  public dispose(): void {
    this.trailGeo.dispose();
    this.trailMat.dispose();
    this.apsidalAxisGeo.dispose();
    this.photonTexture.dispose();
    this.goldMarkerTexture.dispose();
    this.cyanMarkerTexture.dispose();
    this.clearLightBeams();

    for (const bp of this.burstPhotons) {
      bp.sprite.material.dispose();
      bp.trailLine.geometry.dispose();
      (bp.trailLine.material as THREE.Material).dispose();
    }
    this.burstPhotons = [];

    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
