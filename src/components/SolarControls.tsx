import React from 'react';
import {
  Box,
  ChevronLeft,
  Clock,
  Crosshair,
  Flame,
  Layers,
  Orbit,
  Pause,
  Play,
  Sparkles,
  Sun,
  Tag,
  Zap,
} from 'lucide-react';
import { SOLAR_BODIES } from '../physics/solarData';
import type {
  SolarFocusBody,
  SolarSystemConfig,
  SpacetimeVisMode,
} from '../types/simulation';

export interface SolarControlsProps {
  config: SolarSystemConfig;
  onChange: (patch: Partial<SolarSystemConfig>) => void;
  onFirePhotonBurst: () => void;
  onCollapse: () => void;
}

const VIS_MODES: { id: SpacetimeVisMode; label: string; desc: string }[] = [
  { id: 'flamm2d', label: '2D Flamm 抛物面', desc: '赤道空间切片' },
  { id: 'lattice3d', label: '3D 体积时空晶格', desc: '三维向心收缩' },
  { id: 'both', label: '双层叠加', desc: '抛物面 + 晶格' },
];

const BOOST_PRESETS: { label: string; value: number }[] = [
  { label: '真实值 1×', value: 1 },
  { label: '演示水星进动 25,000×', value: 25000 },
  { label: '强引力场 80,000×', value: 80000 },
];

function boostToLogSlider(boost: number): number {
  return Math.log10(Math.max(1, Math.min(100000, boost)));
}

function logSliderToBoost(val: number): number {
  const raw = Math.pow(10, val);
  if (raw < 10) return Math.round(raw);
  if (raw < 100) return Math.round(raw / 5) * 5;
  if (raw < 1000) return Math.round(raw / 50) * 50;
  if (raw < 10000) return Math.round(raw / 500) * 500;
  return Math.round(raw / 1000) * 1000;
}

function formatBoost(boost: number): string {
  if (boost <= 1) return '1× (真实)';
  return `${Math.round(boost).toLocaleString('zh-CN')}×`;
}

export const SolarControls: React.FC<SolarControlsProps> = ({
  config,
  onChange,
  onFirePhotonBurst,
  onCollapse,
}) => {
  const focusItems: { id: SolarFocusBody; label: string; color: string }[] = [
    { id: 'overview', label: '全景', color: '#38bdf8' },
    ...SOLAR_BODIES.map((b) => ({
      id: b.id as SolarFocusBody,
      label: b.nameZh,
      color: b.color,
    })),
  ];

  return (
    <aside className="pointer-events-auto obsidian-panel flex max-h-full w-[308px] flex-col overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-cyan-500/15 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Sun className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-100">
            太阳系时空控制面板
          </span>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title="收起控制面板"
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-cyan-300"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Controls Body */}
      <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto px-3.5 py-3">
        {/* 1. Spacetime Visualization Mode */}
        <section>
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
            <Layers className="h-3.5 w-3.5" />
            <span>时空弯曲可视化模式</span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-700/60 bg-slate-900/75 p-1">
            {VIS_MODES.map((m) => {
              const active = config.visMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChange({ visMode: m.id })}
                  className={`flex flex-col items-center rounded-lg px-1.5 py-1.5 text-center transition ${
                    active
                      ? 'border border-cyan-400/45 bg-cyan-500/20 text-cyan-100 shadow-[0_0_10px_rgba(56,189,248,0.2)]'
                      : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <span className="text-[11px] font-medium leading-tight">{m.label}</span>
                  <span className="mt-0.5 text-[9px] text-slate-400">{m.desc}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Sliders */}
        <section className="space-y-3">
          {/* Curvature Exaggeration */}
          <div className="obsidian-subcard p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-300">时空曲率夸张度</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-cyan-300">
                {config.curvatureExaggeration.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={3.0}
              step={0.05}
              value={config.curvatureExaggeration}
              onChange={(e) =>
                onChange({ curvatureExaggeration: parseFloat(e.target.value) })
              }
              className="gr-slider"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
              <span>0.2× 舒缓</span>
              <span>1.0× 标准</span>
              <span>3.0× 深井</span>
            </div>
          </div>

          {/* Relativistic Boost (Logarithmic 1 - 100,000) */}
          <div className="obsidian-subcard p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-300">相对论效应倍率</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-violet-300">
                {formatBoost(config.relativisticBoost)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={5}
              step={0.02}
              value={boostToLogSlider(config.relativisticBoost)}
              onChange={(e) =>
                onChange({ relativisticBoost: logSliderToBoost(parseFloat(e.target.value)) })
              }
              className="gr-slider"
            />
            <div className="mt-2 flex flex-wrap gap-1">
              {BOOST_PRESETS.map((preset) => {
                const isSelected =
                  Math.abs(config.relativisticBoost - preset.value) /
                    Math.max(1, preset.value) <
                  0.08;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => onChange({ relativisticBoost: preset.value })}
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] transition ${
                      isSelected
                        ? 'border-violet-400/50 bg-violet-500/25 text-violet-100'
                        : 'border-slate-700/70 bg-slate-800/60 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time Scale + Play/Pause */}
          <div className="obsidian-subcard p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-300">时间流速</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold tabular-nums text-emerald-300">
                  {config.timeScale.toFixed(1)}×
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ paused: !config.paused })}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                    config.paused
                      ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  }`}
                >
                  {config.paused ? (
                    <>
                      <Play className="h-3 w-3" />
                      继续
                    </>
                  ) : (
                    <>
                      <Pause className="h-3 w-3" />
                      暂停
                    </>
                  )}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0.1}
              max={5.0}
              step={0.1}
              value={config.timeScale}
              onChange={(e) => onChange({ timeScale: parseFloat(e.target.value) })}
              className="gr-slider"
            />
          </div>
        </section>

        {/* 3. Celestial Focus Pills */}
        <section>
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
            <Crosshair className="h-3.5 w-3.5" />
            <span>天体镜头聚焦</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {focusItems.map((item) => {
              const active = config.focusBody === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChange({ focusBody: item.id })}
                  className={`flex items-center justify-center gap-0.5 rounded-lg border px-0.5 py-1.5 text-[10.5px] font-medium whitespace-nowrap transition ${
                    active
                      ? 'border-cyan-400/60 bg-cyan-500/25 text-white shadow-[0_0_8px_rgba(56,189,248,0.28)]'
                      : 'border-slate-700/60 bg-slate-900/60 text-slate-300 hover:border-slate-500 hover:bg-slate-800/80'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Relativistic Effects & Layer Toggles */}
        <section>
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
            <Box className="h-3.5 w-3.5" />
            <span>相对论效应与图层开关</span>
          </div>

          <div className="space-y-1.5">
            <ToggleRow
              icon={<Orbit className="h-3.5 w-3.5 text-violet-400" />}
              label="牛顿椭圆对比 (水星进动)"
              checked={config.showNewtonianComparison}
              onToggle={() =>
                onChange({ showNewtonianComparison: !config.showNewtonianComparison })
              }
            />

            <div className="obsidian-subcard p-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>引力光线偏折</span>
                </div>
                <ToggleSwitch
                  checked={config.showLightRays}
                  onToggle={() => onChange({ showLightRays: !config.showLightRays })}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!config.showLightRays) {
                    onChange({ showLightRays: true });
                  }
                  onFirePhotonBurst();
                }}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/45 bg-gradient-to-r from-amber-500/20 to-orange-500/20 py-1.5 text-xs font-semibold text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.2)] transition hover:from-amber-500/30 hover:to-orange-500/30 active:scale-[0.99]"
              >
                <Zap className="h-3.5 w-3.5 text-amber-300" />
                <span>发射光子束 (检验引力透镜偏折)</span>
              </button>
            </div>

            <ToggleRow
              icon={<Clock className="h-3.5 w-3.5 text-emerald-400" />}
              label="引力时间膨胀时钟"
              checked={config.showClocks}
              onToggle={() => onChange({ showClocks: !config.showClocks })}
            />
            <ToggleRow
              icon={<Flame className="h-3.5 w-3.5 text-orange-400" />}
              label="曲率热力着色"
              checked={config.showCurvatureHeatmap}
              onToggle={() =>
                onChange({ showCurvatureHeatmap: !config.showCurvatureHeatmap })
              }
            />
            <ToggleRow
              icon={<Orbit className="h-3.5 w-3.5 text-cyan-400" />}
              label="行星轨道线"
              checked={config.showOrbits}
              onToggle={() => onChange({ showOrbits: !config.showOrbits })}
            />
            <ToggleRow
              icon={<Tag className="h-3.5 w-3.5 text-slate-300" />}
              label="天体标签"
              checked={config.showLabels}
              onToggle={() => onChange({ showLabels: !config.showLabels })}
            />
          </div>
        </section>
      </div>
    </aside>
  );
};

interface ToggleRowProps {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ icon, label, checked, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="obsidian-subcard flex w-full items-center justify-between px-2.5 py-2 text-left transition hover:border-cyan-500/35"
  >
    <div className="flex items-center gap-2 text-xs text-slate-200">
      {icon}
      <span>{label}</span>
    </div>
    <ToggleSwitch checked={checked} />
  </button>
);

const ToggleSwitch: React.FC<{ checked: boolean; onToggle?: () => void }> = ({
  checked,
  onToggle,
}) => (
  <span
    role={onToggle ? 'switch' : undefined}
    aria-checked={checked}
    onClick={
      onToggle
        ? (e) => {
            e.stopPropagation();
            onToggle();
          }
        : undefined
    }
    className={`relative inline-flex h-4 w-8 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
      checked ? 'bg-cyan-500/80' : 'bg-slate-700'
    }`}
  >
    <span
      className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-4' : 'translate-x-0.5'
      }`}
    />
  </span>
);
