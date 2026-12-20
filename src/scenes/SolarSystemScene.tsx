import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  orbitalTimeDilation,
  schwarzschildMetric,
} from '../physics/grMath';
import { PHYSICS_CONSTANTS, SOLAR_BODY_MAP } from '../physics/solarData';
import type {
  BodyId,
  SolarFocusBody,
  SolarSystemConfig,
  SolarTelemetry,
} from '../types/simulation';
import { CelestialSystem } from './solar/CelestialSystem';
import { DeepSpaceEnvironment } from './solar/DeepSpaceEnvironment';
import { RelativisticClocks } from './solar/RelativisticClocks';
import { RelativisticEffects } from './solar/RelativisticEffects';
import { SpacetimeGrid } from './solar/SpacetimeGrid';
import { VolumetricLattice } from './solar/VolumetricLattice';

const { AU, M_SUN, R_SUN } = PHYSICS_CONSTANTS;

export interface SolarSystemSceneProps {
  config: SolarSystemConfig;
  onTelemetry?: (telemetry: SolarTelemetry) => void;
  onSelectBody?: (body: SolarFocusBody) => void;
  photonBurstTrigger?: number;
}

function getFocusCameraOffset(focusBody: SolarFocusBody): THREE.Vector3 {
  switch (focusBody) {
    case 'overview':
      return new THREE.Vector3(0, 44, 68);
    case 'sun':
      return new THREE.Vector3(0, 12.5, 22.5);
    case 'saturn':
      return new THREE.Vector3(7.2, 4.2, 10.6);
    case 'jupiter':
      return new THREE.Vector3(6.2, 3.6, 8.8);
    case 'uranus':
    case 'neptune':
      return new THREE.Vector3(4.6, 2.7, 6.4);
    case 'earth':
      return new THREE.Vector3(3.6, 2.3, 5.2);
    case 'mercury':
      return new THREE.Vector3(3.8, 2.8, 5.4);
    case 'venus':
    case 'mars':
      return new THREE.Vector3(3.4, 2.2, 4.8);
  }
}

export const SolarSystemScene: React.FC<SolarSystemSceneProps> = ({
  config,
  onTelemetry,
  onSelectBody,
  photonBurstTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef<SolarSystemConfig>(config);
  const onTelemetryRef = useRef<SolarSystemSceneProps['onTelemetry']>(onTelemetry);
  const onSelectBodyRef = useRef<SolarSystemSceneProps['onSelectBody']>(onSelectBody);
  const effectsRef = useRef<RelativisticEffects | null>(null);
  const lastFocusRef = useRef<SolarFocusBody>(config.focusBody);
  const transitionTriggerRef = useRef<boolean>(false);

  // Keep refs fresh without recreating the WebGL context on every prop change
  configRef.current = config;
  onTelemetryRef.current = onTelemetry;
  onSelectBodyRef.current = onSelectBody;

  // Trigger smooth camera transition whenever focusBody prop changes
  useEffect(() => {
    if (lastFocusRef.current !== config.focusBody) {
      lastFocusRef.current = config.focusBody;
      transitionTriggerRef.current = true;
    }
  }, [config.focusBody]);

  // Emit a fresh grazing photon ray burst whenever photonBurstTrigger increments
  useEffect(() => {
    if (photonBurstTrigger > 0 && effectsRef.current) {
      effectsRef.current.triggerPhotonBurst(configRef.current.relativisticBoost);
    }
  }, [photonBurstTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialW = Math.max(container.clientWidth, 1);
    const initialH = Math.max(container.clientHeight, 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // 1. Renderer, Scene, Camera, OrbitControls
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(dpr);
    renderer.setSize(initialW, initialH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020612);

    const camera = new THREE.PerspectiveCamera(46, initialW / initialH, 0.2, 650);
    camera.position.set(0, 44, 68);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.95;
    controls.panSpeed = 0.75;
    controls.minDistance = 3.2;
    controls.maxDistance = 175;
    controls.target.set(0, -3.0, 0);
    controls.update();

    // 2. Build modular 3D subsystems
    const deepSpace = new DeepSpaceEnvironment(dpr);
    scene.add(deepSpace.group);

    const celestial = new CelestialSystem();
    scene.add(celestial.group);

    const spacetimeGrid = new SpacetimeGrid();
    scene.add(spacetimeGrid.group);

    const volumetricLattice = new VolumetricLattice();
    scene.add(volumetricLattice.group);

    const relativisticEffects = new RelativisticEffects(configRef.current.relativisticBoost);
    effectsRef.current = relativisticEffects;
    scene.add(relativisticEffects.group);

    const relativisticClocks = new RelativisticClocks();
    scene.add(relativisticClocks.group);

    // 3. Camera focus animation & smooth planet tracking state
    let isCameraTransitioning = configRef.current.focusBody !== 'overview';
    let trackedBody: SolarFocusBody = configRef.current.focusBody;
    const prevTrackedWorldPos = new THREE.Vector3();
    let hasPrevTrackedPos = false;
    const desiredTarget = new THREE.Vector3(0, -3.0, 0);
    const desiredCamPos = new THREE.Vector3(0, 44, 68);

    const onControlsStart = () => {
      // Immediately yield camera position override when the user drags or zooms
      isCameraTransitioning = false;
    };
    controls.addEventListener('start', onControlsStart);

    // 4. Raycast click-to-select & hover pointer cursor
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const pickBodyAtEvent = (ev: PointerEvent): BodyId | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(celestial.clickableMeshes, false);
      for (const hit of hits) {
        const bodyId = hit.object.userData.bodyId as BodyId | undefined;
        if (bodyId) return bodyId;
      }
      return null;
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownX = ev.clientX;
      pointerDownY = ev.clientY;
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
      if (moved > 5) return;
      const picked = pickBodyAtEvent(ev);
      if (picked && onSelectBodyRef.current) {
        onSelectBodyRef.current(picked);
      }
    };

    let lastHoverCheck = 0;
    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const picked = pickBodyAtEvent(ev);
      renderer.domElement.style.cursor = picked ? 'pointer' : 'grab';
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    // 5. Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        const currentDpr = Math.min(window.devicePixelRatio || 1, 2);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(currentDpr);
        renderer.setSize(w, h, false);
        deepSpace.setPixelRatio(currentDpr);
      }
    });
    resizeObserver.observe(container);

    // 6. Main 60 FPS animation loop
    let animFrameId = 0;
    let lastTimestamp = performance.now();
    let elapsedRealSec = 0;
    let coordinateTimeDays = 0;
    let telemetryAccumulator = 0.1; // emit quickly on first frames

    // Physical day rate: 1 sim second corresponds to Mercury's 87.97d / 8.0s = ~11 Earth days
    const daysPerSimSec =
      SOLAR_BODY_MAP.mercury.orbitalPeriodDays / SOLAR_BODY_MAP.mercury.visualOrbitalPeriodSec;

    const animate = (now: number) => {
      animFrameId = requestAnimationFrame(animate);

      const dtReal = Math.min(0.05, Math.max(0.0001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      elapsedRealSec += dtReal;

      const cfg = configRef.current;
      const dtSim = cfg.paused ? 0 : dtReal * cfg.timeScale;
      coordinateTimeDays += dtSim * daysPerSimSec;

      // Step relativistic Mercury RK4 orbit & gravitational light lensing
      const grStats = relativisticEffects.update({
        dtSim,
        dtReal,
        elapsedSec: elapsedRealSec,
        relativisticBoost: cfg.relativisticBoost,
        showNewtonianComparison: cfg.showNewtonianComparison,
        showLightRays: cfg.showLightRays,
        showLabels: cfg.showLabels,
      });

      // Step Sun + 8 planets + Moon + Saturn rings
      celestial.update({
        dtSim,
        elapsedSec: elapsedRealSec,
        camera,
        mercuryXZ: grStats.mercuryXZ,
        showOrbits: cfg.showOrbits,
        showLabels: cfg.showLabels,
        focusBody: cfg.focusBody,
      });

      // Live gravitating mass sources for spacetime deformation
      const massSources = celestial.getMassSources();

      // Update 2D Flamm's paraboloid sheet & 3D volumetric spatial lattice
      const show2D = cfg.visMode === 'flamm2d' || cfg.visMode === 'both';
      const show3D = cfg.visMode === 'lattice3d' || cfg.visMode === 'both';
      const dualOpacity = cfg.visMode === 'both' ? 0.72 : 1.0;

      spacetimeGrid.setVisible(show2D);
      if (show2D) {
        spacetimeGrid.update(
          massSources,
          cfg.curvatureExaggeration,
          cfg.showCurvatureHeatmap,
          elapsedRealSec,
          dualOpacity,
        );
      }

      volumetricLattice.setVisible(show3D);
      if (show3D) {
        volumetricLattice.update(
          massSources,
          cfg.curvatureExaggeration,
          cfg.showCurvatureHeatmap,
          dualOpacity,
        );
      }

      // Update floating relativistic clocks
      relativisticClocks.update({
        dtSim,
        dtReal,
        visible: cfg.showClocks,
        relativisticBoost: cfg.relativisticBoost,
        getBodyPosition: (id) => celestial.getBodyWorldPosition(id),
      });

      // Animate deep-space twinkling starfield
      deepSpace.update(elapsedRealSec);

      // Camera focus transitions & orbital planet tracking
      if (transitionTriggerRef.current || trackedBody !== cfg.focusBody) {
        transitionTriggerRef.current = false;
        trackedBody = cfg.focusBody;
        isCameraTransitioning = true;
        hasPrevTrackedPos = false;
      }

      if (trackedBody === 'overview') {
        desiredTarget.set(0, -3.0, 0);
        if (isCameraTransitioning) {
          desiredCamPos.copy(getFocusCameraOffset('overview'));
          const lerpAlpha = 1 - Math.exp(-dtReal * 4.2);
          controls.target.lerp(desiredTarget, lerpAlpha);
          camera.position.lerp(desiredCamPos, lerpAlpha);
          if (
            controls.target.distanceTo(desiredTarget) < 0.08 &&
            camera.position.distanceTo(desiredCamPos) < 0.25
          ) {
            isCameraTransitioning = false;
          }
        }
      } else {
        const bodyPos = celestial.getBodyWorldPosition(trackedBody);
        const offset = getFocusCameraOffset(trackedBody);
        desiredTarget.copy(bodyPos);
        if (trackedBody === 'sun') {
          desiredTarget.y -= 1.2;
        }

        if (isCameraTransitioning) {
          desiredCamPos.copy(desiredTarget).add(offset);
          const lerpAlpha = 1 - Math.exp(-dtReal * 4.5);
          controls.target.lerp(desiredTarget, lerpAlpha);
          camera.position.lerp(desiredCamPos, lerpAlpha);
          if (
            controls.target.distanceTo(desiredTarget) < 0.06 &&
            camera.position.distanceTo(desiredCamPos) < 0.18
          ) {
            isCameraTransitioning = false;
          }
        } else if (hasPrevTrackedPos) {
          // Move camera & target smoothly along with the orbiting planet while preserving user angle
          const deltaX = bodyPos.x - prevTrackedWorldPos.x;
          const deltaY = bodyPos.y - prevTrackedWorldPos.y;
          const deltaZ = bodyPos.z - prevTrackedWorldPos.z;
          controls.target.x += deltaX;
          controls.target.y += deltaY;
          controls.target.z += deltaZ;
          camera.position.x += deltaX;
          camera.position.y += deltaY;
          camera.position.z += deltaZ;
        }

        prevTrackedWorldPos.copy(bodyPos);
        hasPrevTrackedPos = true;
      }

      controls.update();
      renderer.render(scene, camera);

      // Throttled (~10 Hz) physics telemetry callback
      telemetryAccumulator += dtReal;
      if (telemetryAccumulator >= 0.1 && onTelemetryRef.current) {
        telemetryAccumulator = 0;

        const sunData = SOLAR_BODY_MAP.sun;
        const focus = cfg.focusBody;
        let selectedBodyNameZh = '太阳系全景';
        let schwarzschildRadiusMeters = sunData.schwarzschildRadiusMeters;
        let orbitalRadiusAU = 0;
        let metricGtt: number;
        let metricGrr: number;
        let timeDilationFactor: number;

        if (focus === 'overview' || focus === 'sun') {
          selectedBodyNameZh = focus === 'sun' ? sunData.nameZh : '太阳系全景';
          const metric = schwarzschildMetric(R_SUN, M_SUN);
          metricGtt = metric.g_tt;
          metricGrr = metric.g_rr;
          timeDilationFactor = metric.timeDilation;
        } else {
          const b = SOLAR_BODY_MAP[focus];
          selectedBodyNameZh = b.nameZh;
          schwarzschildRadiusMeters = b.schwarzschildRadiusMeters;
          orbitalRadiusAU = b.semiMajorAxisAU;
          const rMeters = b.semiMajorAxisAU * AU;
          const metric = schwarzschildMetric(rMeters, M_SUN);
          metricGtt = metric.g_tt;
          metricGrr = metric.g_rr;
          timeDilationFactor = orbitalTimeDilation(rMeters, b.meanOrbitalSpeedMs, M_SUN);
        }

        onTelemetryRef.current({
          coordinateTimeDays,
          selectedBodyId: focus,
          selectedBodyNameZh,
          schwarzschildRadiusMeters,
          sunSchwarzschildRadiusMeters: sunData.schwarzschildRadiusMeters,
          orbitalRadiusAU,
          metricGtt,
          metricGrr,
          timeDilationFactor,
          timeDilationFractionalDiff: Math.max(0, 1 - timeDilationFactor),
          mercuryPrecessionArcsecPerCenturyReal: grStats.mercuryPrecessionArcsecPerCenturyReal,
          mercuryPrecessionDegPerOrbitVisual: grStats.mercuryPrecessionDegPerOrbitVisual,
          mercuryAccumulatedPrecessionDeg: grStats.mercuryAccumulatedPrecessionDeg,
          lightDeflectionArcsecReal: grStats.lightDeflectionArcsecReal,
          lightDeflectionDegVisual: grStats.lightDeflectionDegVisual,
          clocks: relativisticClocks.getTelemetryClocks(),
        });
      }
    };

    animFrameId = requestAnimationFrame(animate);

    // 7. Complete GPU/DOM cleanup on unmount
    return () => {
      cancelAnimationFrame(animFrameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);

      effectsRef.current = null;
      deepSpace.dispose();
      celestial.dispose();
      spacetimeGrid.dispose();
      volumetricLattice.dispose();
      relativisticEffects.dispose();
      relativisticClocks.dispose();
      controls.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none bg-[#020612]"
      aria-label="太阳系广义相对论时空弯曲3D模拟画布"
    />
  );
};

export default SolarSystemScene;
