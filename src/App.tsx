import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, SlidersHorizontal } from 'lucide-react';
import {
  DEFAULT_EQUIVALENCE_CONFIG,
  DEFAULT_SOLAR_CONFIG,
  INITIAL_EQUIVALENCE_TELEMETRY,
  INITIAL_SOLAR_TELEMETRY,
  type AppMode,
  type ElevatorState,
  type EquivalenceConfig,
  type EquivalenceTelemetry,
  type SolarFocusBody,
  type SolarSystemConfig,
  type SolarTelemetry,
} from './types/simulation';
import { SolarSystemScene } from './scenes/SolarSystemScene';
import { EquivalenceScene } from './scenes/EquivalenceScene';
import { SceneErrorBoundary } from './components/SceneErrorBoundary';
import { TopNav } from './components/TopNav';
import { SolarControls } from './components/SolarControls';
import { EquivalenceControls } from './components/EquivalenceControls';
import { TelemetryHUD } from './components/TelemetryHUD';
import { PhysicsExplainer } from './components/PhysicsExplainer';
import { GuidedTour, TOUR_STEPS } from './components/GuidedTour';

export default function App() {
  const [mode, setMode] = useState<AppMode>('solar');
  const [solarConfig, setSolarConfig] = useState<SolarSystemConfig>(DEFAULT_SOLAR_CONFIG);
  const [equivalenceConfig, setEquivalenceConfig] = useState<EquivalenceConfig>(
    DEFAULT_EQUIVALENCE_CONFIG,
  );

  const [solarTelemetry, setSolarTelemetry] = useState<SolarTelemetry>(INITIAL_SOLAR_TELEMETRY);
  const [equivalenceTelemetry, setEquivalenceTelemetry] = useState<EquivalenceTelemetry>(
    INITIAL_EQUIVALENCE_TELEMETRY,
  );

  const [showControls, setShowControls] = useState(true);
  const [showExplainer, setShowExplainer] = useState(true);
  const [tourActive, setTourActive] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  const [photonBurstTrigger, setPhotonBurstTrigger] = useState(0);
  const [replayTrigger, setReplayTrigger] = useState(0);
  const [solarResetKey, setSolarResetKey] = useState(0);
  const [equivResetKey, setEquivResetKey] = useState(0);

  // Smooth morph animation ref for Guided Tour step 4 quick action
  const morphAnimFrameRef = useRef<number | null>(null);

  const cancelMorphAnimation = useCallback(() => {
    if (morphAnimFrameRef.current !== null) {
      cancelAnimationFrame(morphAnimFrameRef.current);
      morphAnimFrameRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelMorphAnimation();
  }, [cancelMorphAnimation]);

  const animateGeodesicMorphTo = useCallback(
    (fromValue: number, targetValue: number) => {
      cancelMorphAnimation();
      const durationMs = 1100;
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        // Smooth cubic ease-in-out
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const value = fromValue + (targetValue - fromValue) * eased;
        setEquivalenceConfig((prev) => ({ ...prev, geodesicMorph: value }));

        if (t < 1) {
          morphAnimFrameRef.current = requestAnimationFrame(step);
        } else {
          morphAnimFrameRef.current = null;
        }
      };

      morphAnimFrameRef.current = requestAnimationFrame(step);
    },
    [cancelMorphAnimation],
  );

  const handleSolarConfigChange = useCallback((patch: Partial<SolarSystemConfig>) => {
    setSolarConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleEquivalenceConfigChange = useCallback(
    (patch: Partial<EquivalenceConfig>) => {
      if (patch.geodesicMorph !== undefined) {
        cancelMorphAnimation();
      }
      setEquivalenceConfig((prev) => ({ ...prev, ...patch }));
    },
    [cancelMorphAnimation],
  );

  const handleSolarTelemetry = useCallback((telemetry: SolarTelemetry) => {
    setSolarTelemetry(telemetry);
  }, []);

  const handleEquivalenceTelemetry = useCallback((telemetry: EquivalenceTelemetry) => {
    setEquivalenceTelemetry(telemetry);
  }, []);

  const handleSelectBody = useCallback((body: SolarFocusBody) => {
    setSolarConfig((prev) => ({ ...prev, focusBody: body }));
  }, []);

  const handleEquivalenceProgressChange = useCallback(
    (field: 'geodesicProgress' | 'deviationProgress', value: number) => {
      setEquivalenceConfig((prev) => {
        if (Math.abs(prev[field] - value) < 1e-4) return prev;
        return { ...prev, [field]: value };
      });
    },
    [],
  );

  const handleFirePhotonBurst = useCallback(() => {
    setPhotonBurstTrigger((n) => n + 1);
  }, []);

  const handleReplay = useCallback(() => {
    setReplayTrigger((n) => n + 1);
  }, []);

  const handleReset = useCallback(() => {
    cancelMorphAnimation();
    if (mode === 'solar') {
      setSolarConfig(DEFAULT_SOLAR_CONFIG);
      setSolarTelemetry(INITIAL_SOLAR_TELEMETRY);
      setSolarResetKey((k) => k + 1);
    } else {
      setEquivalenceConfig(DEFAULT_EQUIVALENCE_CONFIG);
      setEquivalenceTelemetry(INITIAL_EQUIVALENCE_TELEMETRY);
      setEquivResetKey((k) => k + 1);
      setReplayTrigger((n) => n + 1);
    }
  }, [mode, cancelMorphAnimation]);

  const applyTourStep = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, index));
      const step = TOUR_STEPS[clamped];
      cancelMorphAnimation();
      setTourStep(clamped);
      setMode(step.mode);

      if (step.solarPatch) {
        setSolarConfig((prev) => ({ ...prev, ...step.solarPatch }));
      }
      if (step.equivalencePatch) {
        setEquivalenceConfig((prev) => ({ ...prev, ...step.equivalencePatch }));
      }
      if (step.triggerPhotonBurst) {
        setPhotonBurstTrigger((n) => n + 1);
      }
      if (step.triggerReplay) {
        setReplayTrigger((n) => n + 1);
      }
    },
    [cancelMorphAnimation],
  );

  const handleToggleTour = useCallback(() => {
    if (tourActive) {
      setTourActive(false);
    } else {
      setTourActive(true);
      applyTourStep(0);
    }
  }, [tourActive, applyTourStep]);

  const handleTourQuickAction = useCallback(
    (stepIndex: number) => {
      if (stepIndex === 1) {
        setSolarConfig((prev) => ({ ...prev, showLightRays: true }));
        setPhotonBurstTrigger((n) => n + 1);
        return;
      }

      if (stepIndex === 2) {
        const order: ElevatorState[] = [
          'rocket_accel',
          'free_fall',
          'earth_gravity',
          'tidal',
        ];
        setEquivalenceConfig((prev) => {
          const nextIdx = (order.indexOf(prev.elevatorState) + 1) % order.length;
          return {
            ...prev,
            subMode: 'elevator',
            elevatorState: order[nextIdx],
            playing: true,
          };
        });
        setReplayTrigger((n) => n + 1);
        return;
      }

      if (stepIndex === 3) {
        const currentMorph = equivalenceConfig.geodesicMorph;
        const target = currentMorph < 0.5 ? 1 : 0;
        animateGeodesicMorphTo(currentMorph, target);
      }
    },
    [equivalenceConfig.geodesicMorph, animateGeodesicMorphTo],
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#040711] text-slate-100 select-none">
      {/* Full-Viewport 3D WebGL Canvas Layer */}
      <main className="absolute inset-0 z-0 h-full w-full">
        {mode === 'solar' ? (
          <SceneErrorBoundary sceneName="太阳系弯曲时空 3D 场景">
            <SolarSystemScene
              key={`solar-${solarResetKey}`}
              config={solarConfig}
              onTelemetry={handleSolarTelemetry}
              onSelectBody={handleSelectBody}
              photonBurstTrigger={photonBurstTrigger}
            />
          </SceneErrorBoundary>
        ) : (
          <SceneErrorBoundary sceneName="等效原理与测地线 3D 场景">
            <EquivalenceScene
              key={`equiv-${equivResetKey}`}
              config={equivalenceConfig}
              onTelemetry={handleEquivalenceTelemetry}
              onProgressChange={handleEquivalenceProgressChange}
              replayTrigger={replayTrigger}
            />
          </SceneErrorBoundary>
        )}
      </main>

      {/* Floating Cosmic Obsidian Glassmorphism HUD Overlay */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-2.5 p-3">
        {/* Top Navigation Bar */}
        <TopNav
          mode={mode}
          onModeChange={setMode}
          showControls={showControls}
          onToggleControls={() => setShowControls((v) => !v)}
          showExplainer={showExplainer}
          onToggleExplainer={() => setShowExplainer((v) => !v)}
          tourActive={tourActive}
          onToggleTour={handleToggleTour}
          onReset={handleReset}
        />

        {/* Workspace Row: Left Controls | Center Tour + Bottom Telemetry | Right Explainer */}
        <div className="flex min-h-0 flex-1 items-stretch justify-between gap-3">
          {/* Left Floating Control Panel (or collapsed expand pill) */}
          <div className="flex min-h-0 shrink-0 flex-col items-start">
            {showControls ? (
              mode === 'solar' ? (
                <SolarControls
                  config={solarConfig}
                  onChange={handleSolarConfigChange}
                  onFirePhotonBurst={handleFirePhotonBurst}
                  onCollapse={() => setShowControls(false)}
                />
              ) : (
                <EquivalenceControls
                  config={equivalenceConfig}
                  onChange={handleEquivalenceConfigChange}
                  onReplay={handleReplay}
                  onCollapse={() => setShowControls(false)}
                />
              )
            ) : (
              <button
                type="button"
                onClick={() => setShowControls(true)}
                className="pointer-events-auto obsidian-panel flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-cyan-200 transition hover:border-cyan-400/50 hover:bg-slate-900/90"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                <span>展开控制</span>
              </button>
            )}
          </div>

          {/* Center Column: Guided Tour (Top) & Live Telemetry HUD (Bottom) */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-2">
            <div className="w-full">
              {tourActive && (
                <GuidedTour
                  stepIndex={tourStep}
                  onSelectStep={applyTourStep}
                  onQuickAction={handleTourQuickAction}
                  onClose={() => setTourActive(false)}
                />
              )}
            </div>

            <div className="w-full">
              <TelemetryHUD
                mode={mode}
                solarConfig={solarConfig}
                solarTelemetry={solarTelemetry}
                equivalenceConfig={equivalenceConfig}
                equivalenceTelemetry={equivalenceTelemetry}
              />
            </div>
          </div>

          {/* Right Floating Pedagogical Explainer Panel (or collapsed expand pill) */}
          <div className="flex min-h-0 shrink-0 flex-col items-end">
            {showExplainer ? (
              <PhysicsExplainer
                mode={mode}
                solarConfig={solarConfig}
                equivalenceConfig={equivalenceConfig}
                onCollapse={() => setShowExplainer(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setShowExplainer(true)}
                className="pointer-events-auto obsidian-panel flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-cyan-200 transition hover:border-cyan-400/50 hover:bg-slate-900/90"
              >
                <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
                <span>原理解析</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
