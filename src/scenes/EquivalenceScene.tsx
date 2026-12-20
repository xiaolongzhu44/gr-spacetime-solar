import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  computeChristoffelGeodesicTerms,
  computeGeodesicDeviation,
  evaluateElevatorKinematics,
  freeFallHeightAtTime,
  freeFallTotalTime,
} from '../physics/grMath';
import { PHYSICS_CONSTANTS } from '../physics/solarData';
import type {
  DeviationGeometry,
  EquivalenceConfig,
  EquivalenceSubMode,
  EquivalenceTelemetry,
} from '../types/simulation';
import { EinsteinElevatorExperiment } from './equivalence/EinsteinElevator';
import { GeodesicSpacetimeExperiment } from './equivalence/GeodesicSpacetime';
import { SphereDeviationExperiment } from './equivalence/SphereDeviation';
import { createStarfield, disposeObject3D } from './equivalence/labelUtils';

export interface EquivalenceSceneProps {
  config: EquivalenceConfig;
  onTelemetry?: (telemetry: EquivalenceTelemetry) => void;
  onProgressChange?: (field: 'geodesicProgress' | 'deviationProgress', value: number) => void;
  replayTrigger?: number;
}

interface CameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

function getCameraPreset(
  subMode: EquivalenceSubMode,
  deviationGeometry: DeviationGeometry,
): CameraPreset {
  if (subMode === 'elevator') {
    return {
      position: new THREE.Vector3(1.2, 0.25, 11.4),
      target: new THREE.Vector3(0.0, -0.35, 0.0),
    };
  }
  if (subMode === 'geodesic') {
    return {
      position: new THREE.Vector3(0.6, 2.2, 24.8),
      target: new THREE.Vector3(-0.35, -0.45, -0.5),
    };
  }
  // subMode === 'deviation'
  if (deviationGeometry === 'sphere') {
    return {
      position: new THREE.Vector3(0.0, 3.6, 12.2),
      target: new THREE.Vector3(0.0, 0.0, 0.0),
    };
  }
  if (deviationGeometry === 'flat') {
    return {
      position: new THREE.Vector3(5.8, 7.6, 9.6),
      target: new THREE.Vector3(0.0, -0.4, 0.0),
    };
  }
  // saddle
  return {
    position: new THREE.Vector3(4.8, 6.6, 11.4),
    target: new THREE.Vector3(0.0, -0.2, 0.8),
  };
}

export const EquivalenceScene: React.FC<EquivalenceSceneProps> = ({
  config,
  onTelemetry,
  onProgressChange,
  replayTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Latest props kept in refs so the RAF loop runs smoothly without re-mounting WebGL
  const configRef = useRef<EquivalenceConfig>(config);
  configRef.current = config;

  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;

  const onProgressChangeRef = useRef(onProgressChange);
  onProgressChangeRef.current = onProgressChange;

  // Internal animation state refs shared between React effects & RAF loop
  const animStateRef = useRef({
    elevatorProgress: 0,
    elevatorHoldSec: 0,
    geodesicProgress: config.geodesicProgress,
    geodesicHoldSec: 0,
    deviationProgress: config.deviationProgress,
    deviationHoldSec: 0,
    lastReportedGeodesic: config.geodesicProgress,
    lastReportedDeviation: config.deviationProgress,
    lastProgressEmitMs: 0,
    lastTelemetryEmitMs: 0,
    forceTelemetryEmit: true,
    cameraTransition: {
      active: false,
      elapsed: 0,
      duration: 0.65,
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      startTarget: new THREE.Vector3(),
      endTarget: new THREE.Vector3(),
    },
  });

  // Track previous discrete config keys to trigger smooth transitions & resets
  const prevSubModeRef = useRef<EquivalenceSubMode>(config.subMode);
  const prevElevatorStateRef = useRef(config.elevatorState);
  const prevDeviationGeomRef = useRef(config.deviationGeometry);
  const prevReplayRef = useRef(replayTrigger);

  // Camera & controls refs so effects can trigger smooth preset transitions
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const startCameraTransition = (
    subMode: EquivalenceSubMode,
    deviationGeometry: DeviationGeometry,
  ) => {
    const cam = cameraRef.current;
    const controls = controlsRef.current;
    if (!cam || !controls) return;
    const preset = getCameraPreset(subMode, deviationGeometry);
    const tr = animStateRef.current.cameraTransition;
    tr.active = true;
    tr.elapsed = 0;
    tr.duration = 0.65;
    tr.startPos.copy(cam.position);
    tr.endPos.copy(preset.position);
    tr.startTarget.copy(controls.target);
    tr.endTarget.copy(preset.target);
  };

  // Sync manual slider scrubbing for geodesicProgress
  useEffect(() => {
    const st = animStateRef.current;
    const diffFromReported = Math.abs(config.geodesicProgress - st.lastReportedGeodesic);
    if (!config.playing || diffFromReported > 0.015) {
      st.geodesicProgress = Math.min(1, Math.max(0, config.geodesicProgress));
      st.geodesicHoldSec = 0;
      st.lastReportedGeodesic = st.geodesicProgress;
      st.forceTelemetryEmit = true;
    }
  }, [config.geodesicProgress, config.playing]);

  // Sync manual slider scrubbing for deviationProgress
  useEffect(() => {
    const st = animStateRef.current;
    const diffFromReported = Math.abs(config.deviationProgress - st.lastReportedDeviation);
    if (!config.playing || diffFromReported > 0.015) {
      st.deviationProgress = Math.min(1, Math.max(0, config.deviationProgress));
      st.deviationHoldSec = 0;
      st.lastReportedDeviation = st.deviationProgress;
      st.forceTelemetryEmit = true;
    }
  }, [config.deviationProgress, config.playing]);

  // React to discrete mode / scenario changes
  useEffect(() => {
    const st = animStateRef.current;
    let shouldMoveCamera = false;

    if (prevSubModeRef.current !== config.subMode) {
      prevSubModeRef.current = config.subMode;
      shouldMoveCamera = true;
      st.forceTelemetryEmit = true;
    }

    if (prevElevatorStateRef.current !== config.elevatorState) {
      prevElevatorStateRef.current = config.elevatorState;
      st.elevatorProgress = 0;
      st.elevatorHoldSec = 0;
      st.forceTelemetryEmit = true;
    }

    if (prevDeviationGeomRef.current !== config.deviationGeometry) {
      prevDeviationGeomRef.current = config.deviationGeometry;
      st.deviationProgress = 0;
      st.deviationHoldSec = 0;
      st.lastReportedDeviation = 0;
      onProgressChangeRef.current?.('deviationProgress', 0);
      if (config.subMode === 'deviation') {
        shouldMoveCamera = true;
      }
      st.forceTelemetryEmit = true;
    }

    if (shouldMoveCamera) {
      startCameraTransition(config.subMode, config.deviationGeometry);
    }
  }, [config.subMode, config.elevatorState, config.deviationGeometry]);

  // React to geodesicMorph change for immediate telemetry refresh
  useEffect(() => {
    animStateRef.current.forceTelemetryEmit = true;
  }, [config.geodesicMorph]);

  // React to replayTrigger increment
  useEffect(() => {
    if (replayTrigger === undefined || replayTrigger === prevReplayRef.current) return;
    prevReplayRef.current = replayTrigger;
    const st = animStateRef.current;
    const mode = configRef.current.subMode;
    if (mode === 'elevator') {
      st.elevatorProgress = 0;
      st.elevatorHoldSec = 0;
    } else if (mode === 'geodesic') {
      st.geodesicProgress = 0;
      st.geodesicHoldSec = 0;
      st.lastReportedGeodesic = 0;
      onProgressChangeRef.current?.('geodesicProgress', 0);
    } else {
      st.deviationProgress = 0;
      st.deviationHoldSec = 0;
      st.lastReportedDeviation = 0;
      onProgressChangeRef.current?.('deviationProgress', 0);
    }
    st.forceTelemetryEmit = true;
  }, [replayTrigger]);

  // Mount Three.js WebGL scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#04060e');
    scene.fog = new THREE.FogExp2('#04060e', 0.0085);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 250);
    const initialPreset = getCameraPreset(
      configRef.current.subMode,
      configRef.current.deviationGeometry,
    );
    camera.position.copy(initialPreset.position);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4.5;
    controls.maxDistance = 42;
    controls.target.copy(initialPreset.target);
    controls.update();
    controlsRef.current = controls;

    // Cancel programmatic camera transition if the user manually orbits/zooms
    const onControlStart = () => {
      animStateRef.current.cameraTransition.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point deep-space studio lighting
    const ambientLight = new THREE.AmbientLight(0x94a3b8, 0.85);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x1e1b4b, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(10, 14, 12);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-12, 5, -10);
    scene.add(rimLight);

    const warmFill = new THREE.PointLight(0xfbbf24, 0.65, 36);
    warmFill.position.set(6, -4, 8);
    scene.add(warmFill);

    // Subtle deep-space background starfield
    const starfield = createStarfield(1300, 32, 95);
    scene.add(starfield);

    // Instantiate all three 3D interactive experiments
    const elevatorExp = new EinsteinElevatorExperiment();
    const geodesicExp = new GeodesicSpacetimeExperiment();
    const deviationExp = new SphereDeviationExperiment();
    scene.add(elevatorExp.root, geodesicExp.root, deviationExp.root);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    let rafId = 0;
    let lastTimeMs = performance.now();

    const animate = (nowMs: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.0001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;

      const cfg = configRef.current;
      const st = animStateRef.current;

      // Smooth camera transition if active
      if (st.cameraTransition.active) {
        const tr = st.cameraTransition;
        tr.elapsed += dt;
        const rawT = Math.min(1, tr.elapsed / tr.duration);
        // Smooth cubic ease-out
        const ease = 1 - Math.pow(1 - rawT, 3);
        camera.position.lerpVectors(tr.startPos, tr.endPos, ease);
        controls.target.lerpVectors(tr.startTarget, tr.endTarget, ease);
        if (rawT >= 1) {
          tr.active = false;
        }
      }

      controls.update();

      // Gentle ambient rotation of distant starfield
      starfield.rotation.y += dt * 0.008;

      // Toggle active sub-experiment visibility
      elevatorExp.root.visible = cfg.subMode === 'elevator';
      geodesicExp.root.visible = cfg.subMode === 'geodesic';
      deviationExp.root.visible = cfg.subMode === 'deviation';

      // Advance active experiment progress when playing
      if (cfg.playing) {
        if (cfg.subMode === 'elevator') {
          if (st.elevatorProgress < 1) {
            st.elevatorProgress = Math.min(1, st.elevatorProgress + dt / 3.1);
          } else {
            st.elevatorHoldSec += dt;
            if (st.elevatorHoldSec >= 1.15) {
              st.elevatorProgress = 0;
              st.elevatorHoldSec = 0;
            }
          }
        } else if (cfg.subMode === 'geodesic') {
          if (st.geodesicProgress < 1) {
            st.geodesicProgress = Math.min(1, st.geodesicProgress + dt / 4.2);
          } else {
            st.geodesicHoldSec += dt;
            if (st.geodesicHoldSec >= 1.0) {
              st.geodesicProgress = 0;
              st.geodesicHoldSec = 0;
            }
          }
          if (nowMs - st.lastProgressEmitMs >= 65) {
            st.lastProgressEmitMs = nowMs;
            st.lastReportedGeodesic = st.geodesicProgress;
            onProgressChangeRef.current?.('geodesicProgress', st.geodesicProgress);
          }
        } else {
          if (st.deviationProgress < 1) {
            st.deviationProgress = Math.min(1, st.deviationProgress + dt / 4.5);
          } else {
            st.deviationHoldSec += dt;
            if (st.deviationHoldSec >= 1.05) {
              st.deviationProgress = 0;
              st.deviationHoldSec = 0;
            }
          }
          if (nowMs - st.lastProgressEmitMs >= 65) {
            st.lastProgressEmitMs = nowMs;
            st.lastReportedDeviation = st.deviationProgress;
            onProgressChangeRef.current?.('deviationProgress', st.deviationProgress);
          }
        }
      }

      // Update active experiment visuals
      let activeElevKin = null;
      let activeGeoState = null;
      let activeDevRes = null;

      if (cfg.subMode === 'elevator') {
        activeElevKin = elevatorExp.update({
          state: cfg.elevatorState,
          experiment: cfg.elevatorExperiment,
          progress: st.elevatorProgress,
          showAccelerometers: cfg.showAccelerometers,
          dt,
          playing: cfg.playing,
        });
      } else if (cfg.subMode === 'geodesic') {
        activeGeoState = geodesicExp.update({
          morph: cfg.geodesicMorph,
          progress: st.geodesicProgress,
          showGroundWorldline: cfg.showGroundWorldline,
          showAccelerometers: cfg.showAccelerometers,
          showChristoffelVectors: cfg.showChristoffelVectors,
          dt,
          playing: cfg.playing,
        });
      } else {
        activeDevRes = deviationExp.update({
          geometry: cfg.deviationGeometry,
          progress: st.deviationProgress,
        });
      }

      renderer.render(scene, camera);

      // Emit complete live telemetry at ~10 Hz (or immediately when forced)
      const telemetryCb = onTelemetryRef.current;
      if (telemetryCb && (st.forceTelemetryEmit || nowMs - st.lastTelemetryEmitMs >= 100)) {
        st.forceTelemetryEmit = false;
        st.lastTelemetryEmitMs = nowMs;

        const elevKin =
          activeElevKin ?? evaluateElevatorKinematics(cfg.elevatorState, st.elevatorProgress);
        const totalT = freeFallTotalTime(10.0, PHYSICS_CONSTANTS.G_EARTH);
        const ffT = activeGeoState ? activeGeoState.tSec : st.geodesicProgress * totalT;
        const ffH = activeGeoState
          ? activeGeoState.hMeters
          : Math.max(0, freeFallHeightAtTime(ffT, 10.0, PHYSICS_CONSTANTS.G_EARTH));
        const ffV = activeGeoState ? activeGeoState.velocityMs : -PHYSICS_CONSTANTS.G_EARTH * ffT;
        const christoffel = activeGeoState
          ? activeGeoState.christoffel
          : computeChristoffelGeodesicTerms(ffH);
        const christoffelRelease = computeChristoffelGeodesicTerms(10.0);
        const devRes =
          activeDevRes ?? computeGeodesicDeviation(cfg.deviationGeometry, st.deviationProgress);

        const snapshot: EquivalenceTelemetry = {
          subMode: cfg.subMode,
          elevatorState: cfg.elevatorState,
          properAccelerationG: elevKin.cabinProperAccelG,
          properAccelerationMs2: elevKin.cabinProperAccelMs2,
          coordinateAccelerationMs2: elevKin.objectCoordinateAccelMs2,
          freeFallProperAccelerationG: elevKin.ballProperAccelG,
          tidalDifferentialAccelMs2: elevKin.tidalDifferentialAccelMs2,
          ballHeightMeters: elevKin.ballPos.y,
          featherHeightMeters: elevKin.featherPos.y,
          laserDeflectionMeters: elevKin.laserDeflectionMeters,
          geodesicMorph: cfg.geodesicMorph,
          geodesicProgress: st.geodesicProgress,
          freeFallTimeSec: ffT,
          freeFallHeightMeters: ffH,
          freeFallVelocityMs: ffV,
          christoffelGammaRtt: christoffel.gammaRtt,
          christoffelAccelMs2: christoffel.christoffelAccelMs2,
          geodesicTermD2rDtau2: christoffel.d2rDtau2,
          geodesicTermConnection: christoffel.connectionTerm,
          properTimeAtTopRate: christoffelRelease.properTimeRateAtHeight,
          properTimeAtBottomRate: christoffelRelease.properTimeRateAtGround,
          deviationGeometry: cfg.deviationGeometry,
          gaussianCurvatureK: devRes.gaussianCurvatureK,
          geodesicSeparation: devRes.separation,
          geodesicConvergenceAngleDeg: devRes.convergenceAngleDeg,
          tidalAccelerationNorm: devRes.tidalAcceleration,
        };

        telemetryCb(snapshot);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      elevatorExp.dispose();
      geodesicExp.dispose();
      deviationExp.dispose();
      disposeObject3D(starfield);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none bg-[#04060e]"
      aria-label="广义相对论等效原理与测地线三维实验室"
    />
  );
};

export default EquivalenceScene;
