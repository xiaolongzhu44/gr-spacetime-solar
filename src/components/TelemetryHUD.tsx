import React, { useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Clock, Gauge, Sparkles } from 'lucide-react';
import { PHYSICS_CONSTANTS, SOLAR_BODY_MAP } from '../physics/solarData';
import { gravitationalTimeDilation } from '../physics/grMath';
import type {
  AppMode,
  EquivalenceConfig,
  EquivalenceTelemetry,
  SolarSystemConfig,
  SolarTelemetry,
} from '../types/simulation';

export interface TelemetryHUDProps {
  mode: AppMode;
  solarConfig: SolarSystemConfig;
  solarTelemetry: SolarTelemetry;
  equivalenceConfig: EquivalenceConfig;
  equivalenceTelemetry: EquivalenceTelemetry;
}

function formatSchwarzschildRadius(meters: number): string {
  if (meters >= 1000) {
    return `${meters.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} m`;
  }
  if (meters >= 0.1) {
    return `${meters.toFixed(2)} m`;
  }
  return `${(meters * 1000).toFixed(2)} mm`;
}

const SUPERSCRIPTS: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

function toSuperscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] ?? ch)
    .join('');
}

function formatMetricDeviation(value: number, reference: number): string {
  const diff = value - reference;
  if (Math.abs(diff) < 1e-15) return `${reference.toFixed(4)}`;
  const sign = diff >= 0 ? '+' : '−';
  const abs = Math.abs(diff);
  if (abs >= 1e-3) {
    return `${value.toFixed(4)}`;
  }
  const exp = Math.floor(Math.log10(abs));
  const mantissa = abs / Math.pow(10, exp);
  return `${reference}${sign}${mantissa.toFixed(2)}×10${toSuperscript(exp)}`;
}

function formatSci(val: number, digits = 2): string {
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e-3 && abs < 1e4) return val.toFixed(digits);
  const exp = Math.floor(Math.log10(abs));
  const mantissa = val / Math.pow(10, exp);
  return `${mantissa.toFixed(digits)}×10${toSuperscript(exp)}`;
}

export const TelemetryHUD: React.FC<TelemetryHUDProps> = ({
  mode,
  solarConfig,
  solarTelemetry,
  equivalenceConfig,
  equivalenceTelemetry,
}) => {
  const [minimized, setMinimized] = useState(false);

  // Build gravitational clock slowdown comparison rows (Sun surface, Mercury, Earth, Jupiter, Deep Space)
  const clockBars = useMemo(() => {
    const sunSurfacePpm = (1 - SOLAR_BODY_MAP.sun.surfaceTimeDilation) * 1e6;
    const findClockPpm = (id: 'sun' | 'mercury' | 'earth' | 'jupiter') => {
      const fromLive = solarTelemetry.clocks.find((c) => c.bodyId === id);
      if (fromLive && fromLive.timeDilationOffsetPpm > 0) {
        return fromLive.timeDilationOffsetPpm;
      }
      if (id === 'sun') return sunSurfacePpm;
      const body = SOLAR_BODY_MAP[id];
      const rMeters = body.semiMajorAxisAU * PHYSICS_CONSTANTS.AU;
      const dTauDt = gravitationalTimeDilation(rMeters, PHYSICS_CONSTANTS.M_SUN);
      return (1 - dTauDt) * 1e6;
    };

    const items = [
      { label: '太阳表面', ppm: findClockPpm('sun'), color: 'bg-amber-400' },
      { label: '水星轨道', ppm: findClockPpm('mercury'), color: 'bg-orange-400' },
      { label: '地球轨道', ppm: findClockPpm('earth'), color: 'bg-cyan-400' },
      { label: '木星轨道', ppm: findClockPpm('jupiter'), color: 'bg-violet-400' },
      { label: '深空平直', ppm: 0, color: 'bg-emerald-400' },
    ];

    const maxLog = Math.log10(1 + Math.max(sunSurfacePpm, 2.2) * 100);
    return items.map((it) => ({
      ...it,
      // Logarithmic bar width so both Sun (2.12 ppm) and Earth (0.0099 ppm) remain readable
      widthPct:
        it.ppm <= 0
          ? 2
          : Math.max(8, Math.min(100, (Math.log10(1 + it.ppm * 100) / maxLog) * 100)),
    }));
  }, [solarTelemetry.clocks]);

  const timeDilationPpm = solarTelemetry.timeDilationFractionalDiff * 1e6;

  return (
    <section className="pointer-events-auto obsidian-panel mx-auto w-full max-w-[780px] overflow-hidden rounded-2xl">
      {/* Compact Header Bar */}
      <div className="flex items-center justify-between border-b border-cyan-500/15 px-3.5 py-1.5">
        <div className="flex items-center gap-2 text-[11px] font-semibold text-cyan-200">
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          <span>
            {mode === 'solar'
              ? `实时物理遥测 · ${solarTelemetry.selectedBodyNameZh}`
              : `实时物理遥测 · ${
                  equivalenceConfig.subMode === 'elevator'
                    ? '爱因斯坦电梯'
                    : equivalenceConfig.subMode === 'geodesic'
                      ? '测地线自由落体'
                      : '流形测地线偏差'
                }`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {mode === 'solar' && (
            <span className="hidden font-mono text-[10px] tabular-nums text-slate-400 sm:inline">
              协调时 t = {solarTelemetry.coordinateTimeDays.toFixed(1)} 天
            </span>
          )}
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] text-slate-400 transition hover:bg-slate-800 hover:text-cyan-200"
          >
            {minimized ? (
              <>
                展开 <ChevronUp className="h-3 w-3" />
              </>
            ) : (
              <>
                收起 <ChevronDown className="h-3 w-3" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Body */}
      {!minimized && (
        <div className="px-3.5 py-2.5">
          {mode === 'solar' ? (
            <div className="space-y-2.5">
              {/* Primary Metrics Grid */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
                <MetricTile
                  label="史瓦西半径 rₛ"
                  value={formatSchwarzschildRadius(solarTelemetry.schwarzschildRadiusMeters)}
                  sub="太阳 2,953.3 m"
                  accent="text-amber-300"
                />
                <MetricTile
                  label="度规 gₜₜ / gᵣᵣ"
                  value={formatMetricDeviation(solarTelemetry.metricGtt, -1)}
                  sub={`gᵣᵣ=${formatMetricDeviation(solarTelemetry.metricGrr, 1)}`}
                  accent="text-cyan-300"
                />
                <MetricTile
                  label="引力时间膨胀"
                  value={
                    timeDilationPpm > 0.0005
                      ? `慢 ${timeDilationPpm.toFixed(3)} ppm`
                      : `≈ 1.000000`
                  }
                  sub={`dτ/dt ${solarTelemetry.timeDilationFactor.toFixed(7)}`}
                  accent="text-emerald-300"
                />
                <MetricTile
                  label="水星近日点进动"
                  value={`${solarTelemetry.mercuryPrecessionArcsecPerCenturyReal.toFixed(2)}"/世纪`}
                  sub={
                    solarConfig.relativisticBoost > 1
                      ? `${solarTelemetry.mercuryPrecessionDegPerOrbitVisual.toFixed(1)}°/圈 · 累${solarTelemetry.mercuryAccumulatedPrecessionDeg.toFixed(0)}°`
                      : '真实物理值 (1×)'
                  }
                  accent="text-violet-300"
                />
                <MetricTile
                  label="光线引力偏折"
                  value={`${solarTelemetry.lightDeflectionArcsecReal.toFixed(2)}" (真实)`}
                  sub={
                    solarConfig.relativisticBoost > 1
                      ? `增强演示 ${solarTelemetry.lightDeflectionDegVisual.toFixed(1)}°`
                      : '牛顿仅 0.88"'
                  }
                  accent="text-amber-200"
                />
              </div>

              {/* Mini Gravitational Clock Slowdown Comparison Strip */}
              <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="flex items-center gap-1 font-medium text-slate-300">
                    <Clock className="h-3 w-3 text-emerald-400" />
                    引力时钟变慢对比 (相对深空平直时钟，单位 ppm = 10⁻⁶)
                  </span>
                  <span className="font-mono text-slate-500">对数比例尺</span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {clockBars.map((bar) => (
                    <div key={bar.label} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="truncate text-slate-300">{bar.label}</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {bar.ppm === 0
                            ? '0'
                            : bar.ppm >= 0.1
                              ? bar.ppm.toFixed(2)
                              : bar.ppm.toFixed(4)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${bar.color}`}
                          style={{ width: `${bar.widthPct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* ================= EQUIVALENCE MODE TELEMETRY ================= */
            <div>
              {equivalenceConfig.subMode === 'elevator' && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <MetricTile
                    label="舱底固有加速度计"
                    value={`${equivalenceTelemetry.properAccelerationG >= 0 ? '+' : ''}${equivalenceTelemetry.properAccelerationG.toFixed(2)} g`}
                    sub={`${equivalenceTelemetry.properAccelerationMs2.toFixed(2)} m/s²`}
                    accent={
                      equivalenceTelemetry.properAccelerationG > 0.01
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }
                    icon={<Gauge className="h-3 w-3 text-amber-400" />}
                  />
                  <MetricTile
                    label="自由落体球加速度"
                    value={`${equivalenceTelemetry.freeFallProperAccelerationG.toFixed(2)} g`}
                    sub="惯性沿测地线 (无受力)"
                    accent="text-emerald-300"
                    icon={<Sparkles className="h-3 w-3 text-emerald-400" />}
                  />
                  <MetricTile
                    label="舱内落体坐标加速度"
                    value={`${equivalenceTelemetry.coordinateAccelerationMs2.toFixed(2)} m/s²`}
                    sub={`球 ${equivalenceTelemetry.ballHeightMeters.toFixed(2)}m · 羽 ${equivalenceTelemetry.featherHeightMeters.toFixed(2)}m`}
                    accent="text-cyan-300"
                  />
                  <MetricTile
                    label={
                      equivalenceConfig.elevatorState === 'tidal'
                        ? '潮汐加速度差'
                        : '激光束垂直偏移'
                    }
                    value={
                      equivalenceConfig.elevatorState === 'tidal'
                        ? `${equivalenceTelemetry.tidalDifferentialAccelMs2.toFixed(2)} m/s²`
                        : `${equivalenceTelemetry.laserDeflectionMeters.toFixed(2)} m (演示)`
                    }
                    sub={
                      equivalenceConfig.elevatorState === 'tidal'
                        ? '水平挤压 · 竖直拉伸'
                        : equivalenceConfig.elevatorState === 'free_fall'
                          ? '局域惯性系：光沿直线'
                          : '引力与加速等效偏折'
                    }
                    accent="text-violet-300"
                  />
                </div>
              )}

              {equivalenceConfig.subMode === 'geodesic' && (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                  <MetricTile
                    label="自由落体加速度"
                    value="0.00 g"
                    sub="地面计: +1.00 g"
                    accent="text-emerald-300"
                  />
                  <MetricTile
                    label="运动学 (h, v, t)"
                    value={`h = ${equivalenceTelemetry.freeFallHeightMeters.toFixed(2)} m`}
                    sub={`t=${equivalenceTelemetry.freeFallTimeSec.toFixed(2)}s v=${equivalenceTelemetry.freeFallVelocityMs.toFixed(1)}m/s`}
                    accent="text-cyan-300"
                  />
                  <MetricTile
                    label="联络符号 Γʳₜₜ"
                    value={`${formatSci(equivalenceTelemetry.christoffelGammaRtt)} m⁻¹`}
                    sub={`c²Γ = ${equivalenceTelemetry.christoffelAccelMs2.toFixed(2)} m/s²`}
                    accent="text-violet-300"
                  />
                  <MetricTile
                    label="测地线 d²r/dτ²"
                    value={`${equivalenceTelemetry.geodesicTermD2rDtau2.toFixed(2)} m/s²`}
                    sub={`联络 ${equivalenceTelemetry.geodesicTermConnection.toFixed(2)} m/s²`}
                    accent="text-amber-300"
                  />
                  <MetricTile
                    label="顶/底时间梯度"
                    value={`+${formatSci(
                      Math.max(
                        0,
                        equivalenceTelemetry.properTimeAtTopRate -
                          equivalenceTelemetry.properTimeAtBottomRate,
                      ),
                    )}`}
                    sub="高处快 · 弯向低处"
                    accent="text-sky-300"
                  />
                </div>
              )}

              {equivalenceConfig.subMode === 'deviation' && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <MetricTile
                    label="流形高斯曲率 K"
                    value={`${equivalenceTelemetry.gaussianCurvatureK > 0 ? '+' : ''}${equivalenceTelemetry.gaussianCurvatureK.toFixed(4)}`}
                    sub={
                      equivalenceTelemetry.gaussianCurvatureK > 0
                        ? '正曲率 (球面收敛)'
                        : equivalenceTelemetry.gaussianCurvatureK < 0
                          ? '负曲率 (鞍面发散)'
                          : '零曲率 (平直欧氏)'
                    }
                    accent={
                      equivalenceTelemetry.gaussianCurvatureK > 0
                        ? 'text-cyan-300'
                        : equivalenceTelemetry.gaussianCurvatureK < 0
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }
                  />
                  <MetricTile
                    label="测地线当前间距 ξ"
                    value={`${equivalenceTelemetry.geodesicSeparation.toFixed(3)}`}
                    sub="两条初始平行测地线弧距"
                    accent="text-slate-100"
                  />
                  <MetricTile
                    label="相对汇聚 / 发散角"
                    value={`${equivalenceTelemetry.geodesicConvergenceAngleDeg >= 0 ? '+' : ''}${equivalenceTelemetry.geodesicConvergenceAngleDeg.toFixed(1)}°`}
                    sub={
                      equivalenceTelemetry.geodesicConvergenceAngleDeg > 0.1
                        ? '正向汇聚（相互靠近）'
                        : equivalenceTelemetry.geodesicConvergenceAngleDeg < -0.1
                          ? '负向发散（相互远离）'
                          : '保持严格平行'
                    }
                    accent="text-violet-300"
                  />
                  <MetricTile
                    label="雅可比潮汐加速度 −Kξ"
                    value={`${equivalenceTelemetry.tidalAccelerationNorm >= 0 ? '+' : ''}${equivalenceTelemetry.tidalAccelerationNorm.toFixed(4)}`}
                    sub="d²ξ/ds² = −K·ξ"
                    accent="text-amber-300"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

interface MetricTileProps {
  label: string;
  value: string;
  sub: string;
  accent?: string;
  icon?: React.ReactNode;
}

const MetricTile: React.FC<MetricTileProps> = ({
  label,
  value,
  sub,
  accent = 'text-cyan-300',
  icon,
}) => (
  <div className="obsidian-subcard flex flex-col justify-between px-2 py-1.5">
    <div className="flex items-center gap-1 text-[10px] text-slate-400">
      {icon}
      <span className="truncate">{label}</span>
    </div>
    <div
      className={`mt-0.5 truncate font-mono text-[11.5px] font-bold tabular-nums ${accent}`}
    >
      {value}
    </div>
    <div className="mt-0.5 truncate font-mono text-[9.5px] tabular-nums text-slate-500">
      {sub}
    </div>
  </div>
);
