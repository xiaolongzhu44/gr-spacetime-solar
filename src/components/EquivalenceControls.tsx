import React from 'react';
import {
  Activity,
  ArrowUpRight,
  ChevronLeft,
  Compass,
  Feather,
  Gauge,
  Globe,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Sparkles,
  Waves,
} from 'lucide-react';
import type {
  DeviationGeometry,
  ElevatorExperiment,
  ElevatorState,
  EquivalenceConfig,
  EquivalenceSubMode,
} from '../types/simulation';

export interface EquivalenceControlsProps {
  config: EquivalenceConfig;
  onChange: (patch: Partial<EquivalenceConfig>) => void;
  onReplay: () => void;
  onCollapse: () => void;
}

const SUB_TABS: { id: EquivalenceSubMode; badge: string; title: string; subtitle: string }[] = [
  { id: 'elevator', badge: '①', title: '爱因斯坦电梯', subtitle: '等效原理' },
  { id: 'geodesic', badge: '②', title: '测地线 → 重力', subtitle: '为何自由落体' },
  { id: 'deviation', badge: '③', title: '测地线偏差', subtitle: '球面与潮汐力' },
];

const ELEVATOR_SCENARIOS: {
  id: ElevatorState;
  title: string;
  tag: string;
  desc: string;
  accent: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'earth_gravity',
    title: '地球静止引力场',
    tag: '1g 引力',
    desc: '舱室静止于地球表面，地面向上支撑提供 +1g 固有加速度',
    accent: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100',
    icon: <Globe className="h-3.5 w-3.5 text-cyan-400" />,
  },
  {
    id: 'rocket_accel',
    title: '深空火箭加速',
    tag: '1g 推力',
    desc: '远离一切星球，引擎以 1g 向上加速——舱内一切现象与地球完全不可区分',
    accent: 'border-amber-400/50 bg-amber-500/15 text-amber-100',
    icon: <Rocket className="h-3.5 w-3.5 text-amber-400" />,
  },
  {
    id: 'free_fall',
    title: '自由落体失重',
    tag: '0g 惯性',
    desc: '缆绳剪断自由下落，舱内局部引力完全消失，激光直线传播',
    accent: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100',
    icon: <Feather className="h-3.5 w-3.5 text-emerald-400" />,
  },
  {
    id: 'tidal',
    title: '潮汐力揭示真弯曲',
    tag: '黎曼曲率',
    desc: '大尺度自由落体舱：水平挤压、竖直拉伸，暴露真实时空曲率',
    accent: 'border-violet-400/50 bg-violet-500/15 text-violet-100',
    icon: <Waves className="h-3.5 w-3.5 text-violet-400" />,
  },
];

const ELEVATOR_EXPERIMENTS: { id: ElevatorExperiment; label: string }[] = [
  { id: 'drop', label: '落体实验' },
  { id: 'laser', label: '激光偏折' },
  { id: 'both', label: '双实验同步' },
];

const DEVIATION_GEOMETRIES: {
  id: DeviationGeometry;
  title: string;
  kLabel: string;
  desc: string;
  activeClass: string;
}[] = [
  {
    id: 'sphere',
    title: '正曲率球面',
    kLabel: 'K > 0',
    desc: '赤道平行的两条经线沿测地线向北极汇聚（类比横向潮汐挤压）',
    activeClass: 'border-cyan-400/55 bg-cyan-500/15 text-cyan-100',
  },
  {
    id: 'flat',
    title: '零曲率平面',
    kLabel: 'K = 0',
    desc: '欧几里得平直空间，初始平行测地线永远保持恒定间距',
    activeClass: 'border-emerald-400/55 bg-emerald-500/15 text-emerald-100',
  },
  {
    id: 'saddle',
    title: '负曲率鞍面',
    kLabel: 'K < 0',
    desc: '双曲鞍面流形，初始平行测地线呈双曲余弦加速发散（类比径向拉伸）',
    activeClass: 'border-amber-400/55 bg-amber-500/15 text-amber-100',
  },
];

export const EquivalenceControls: React.FC<EquivalenceControlsProps> = ({
  config,
  onChange,
  onReplay,
  onCollapse,
}) => {
  const morphPercent = Math.round(config.geodesicMorph * 100);

  return (
    <aside className="pointer-events-auto obsidian-panel flex max-h-full w-[324px] flex-col overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-cyan-500/15 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-violet-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-100">
            等效原理与测地线实验室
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

      {/* 3-Tab Pedagogical Journey Selector */}
      <div className="border-b border-slate-800/80 px-3 py-2.5">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-700/60 bg-slate-900/80 p-1">
          {SUB_TABS.map((tab) => {
            const active = config.subMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChange({ subMode: tab.id })}
                className={`flex flex-col items-center rounded-lg px-1.5 py-1.5 text-center transition ${
                  active
                    ? 'border border-violet-400/45 bg-gradient-to-b from-violet-500/25 to-cyan-500/15 text-white shadow-[0_0_12px_rgba(167,139,250,0.22)]'
                    : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <span className="text-[11px] font-semibold leading-tight">
                  {tab.badge} {tab.title}
                </span>
                <span className="mt-0.5 text-[9px] text-slate-400">{tab.subtitle}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Tab Controls */}
      <div className="custom-scrollbar flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3">
        {/* ================= TAB 1: EINSTEIN ELEVATOR ================= */}
        {config.subMode === 'elevator' && (
          <>
            <section className="space-y-1.5">
              <div className="text-[11px] font-medium text-cyan-300">
                选择物理情景 (对比引力与加速度)
              </div>
              <div className="space-y-1.5">
                {ELEVATOR_SCENARIOS.map((sc) => {
                  const active = config.elevatorState === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        onChange({ elevatorState: sc.id, playing: true });
                        onReplay();
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left transition ${
                        active
                          ? sc.accent
                          : 'border-slate-700/60 bg-slate-900/55 text-slate-300 hover:border-slate-500 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          {sc.icon}
                          <span>{sc.title}</span>
                        </div>
                        <span className="rounded-md bg-slate-950/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                          {sc.tag}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {sc.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Experiment selector */}
            <section>
              <div className="mb-1.5 text-[11px] font-medium text-cyan-300">
                舱内检验实验
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-700/60 bg-slate-900/75 p-1">
                {ELEVATOR_EXPERIMENTS.map((exp) => {
                  const active = config.elevatorExperiment === exp.id;
                  return (
                    <button
                      key={exp.id}
                      type="button"
                      onClick={() => {
                        onChange({ elevatorExperiment: exp.id });
                        onReplay();
                      }}
                      className={`rounded-lg py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border border-cyan-400/45 bg-cyan-500/20 text-cyan-100'
                          : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                      }`}
                    >
                      {exp.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Accelerometer Toggle + Playback */}
            <section className="space-y-2">
              <ToggleCard
                icon={<Gauge className="h-3.5 w-3.5 text-emerald-400" />}
                label="显示固有加速度计读数"
                checked={config.showAccelerometers}
                onToggle={() =>
                  onChange({ showAccelerometers: !config.showAccelerometers })
                }
              />
              <PlaybackRow
                playing={config.playing}
                onTogglePlay={() => onChange({ playing: !config.playing })}
                onReplay={onReplay}
              />
            </section>
          </>
        )}

        {/* ================= TAB 2: GEODESIC -> GRAVITY ================= */}
        {config.subMode === 'geodesic' && (
          <>
            {/* HERO MORPH SLIDER CARD */}
            <section className="rounded-xl border border-cyan-400/40 bg-gradient-to-br from-cyan-950/60 via-slate-900/85 to-amber-950/40 p-3 shadow-[0_0_24px_rgba(56,189,248,0.16)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>核心实验：时空展开形变</span>
                </div>
                <span className="rounded-md border border-cyan-400/35 bg-slate-950/80 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-cyan-200">
                  {morphPercent}%
                </span>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium">
                <span className="text-cyan-300">时空弯曲度规 (0%)</span>
                <span className="text-amber-300">平直坐标投影 (100%)</span>
              </div>

              <div className="mt-2">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={config.geodesicMorph}
                  onChange={(e) =>
                    onChange({ geodesicMorph: parseFloat(e.target.value) })
                  }
                  className="gr-slider-hero"
                />
              </div>

              {/* Dynamic Status Caption */}
              <div className="mt-2 rounded-lg bg-slate-950/65 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-300">
                {config.geodesicMorph < 0.25 ? (
                  <span>
                    <strong className="text-emerald-300">真实弯曲时空：</strong>
                    自由落体轨迹是<strong className="text-white">笔直的测地线</strong>（0g），地面以 +1g 向上弯曲追撞物体！
                  </span>
                ) : config.geodesicMorph > 0.75 ? (
                  <span>
                    <strong className="text-amber-300">平直坐标投影：</strong>
                    将弯曲时空强行拉平后，地面变平，原本笔直的测地线呈现出
                    <strong className="text-white">牛顿抛物线</strong>{' '}
                    <span className="font-mono">h=h₀-½gt²</span>！
                  </span>
                ) : (
                  <span>
                    <strong className="text-violet-300">过渡投影中：</strong>
                    观察同一条自由落体世界线如何从空间直线连续演变为向下弯曲的抛物线。
                  </span>
                )}
              </div>

              {/* 3 Quick-Jump Buttons */}
              <div className="mt-2.5 grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChange({ geodesicMorph: 0 })}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                    config.geodesicMorph <= 0.05
                      ? 'border-cyan-400/60 bg-cyan-500/25 text-cyan-100'
                      : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  0% · 弯曲时空：测地线是直线
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChange({ geodesicMorph: 0.5 })}
                    className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium transition ${
                      Math.abs(config.geodesicMorph - 0.5) < 0.08
                        ? 'border-violet-400/60 bg-violet-500/25 text-violet-100'
                        : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-violet-500/40'
                    }`}
                  >
                    50% 半展开
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ geodesicMorph: 1 })}
                    className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium transition ${
                      config.geodesicMorph >= 0.95
                        ? 'border-amber-400/60 bg-amber-500/25 text-amber-100'
                        : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-amber-500/40'
                    }`}
                  >
                    100% 牛顿抛物线
                  </button>
                </div>
              </div>
            </section>

            {/* Time Progress Scrubber */}
            <section className="obsidian-subcard p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-slate-300">世界线时间进度</span>
                <span className="font-mono text-xs font-semibold tabular-nums text-cyan-300">
                  {Math.round(config.geodesicProgress * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={config.geodesicProgress}
                onChange={(e) =>
                  onChange({
                    geodesicProgress: parseFloat(e.target.value),
                    playing: false,
                  })
                }
                className="gr-slider"
              />
              <div className="mt-2">
                <PlaybackRow
                  playing={config.playing}
                  onTogglePlay={() => onChange({ playing: !config.playing })}
                  onReplay={() => {
                    onChange({ geodesicProgress: 0, playing: true });
                    onReplay();
                  }}
                />
              </div>
            </section>

            {/* Layer Toggles */}
            <section className="space-y-1.5">
              <ToggleCard
                icon={<ArrowUpRight className="h-3.5 w-3.5 text-amber-400" />}
                label="地面世界线 (+1g 向上加速)"
                checked={config.showGroundWorldline}
                onToggle={() =>
                  onChange({ showGroundWorldline: !config.showGroundWorldline })
                }
              />
              <ToggleCard
                icon={<Activity className="h-3.5 w-3.5 text-violet-400" />}
                label="克里斯托费尔联络矢量"
                checked={config.showChristoffelVectors}
                onToggle={() =>
                  onChange({ showChristoffelVectors: !config.showChristoffelVectors })
                }
              />
              <ToggleCard
                icon={<Gauge className="h-3.5 w-3.5 text-emerald-400" />}
                label="固有加速度计实时标注"
                checked={config.showAccelerometers}
                onToggle={() =>
                  onChange({ showAccelerometers: !config.showAccelerometers })
                }
              />
            </section>
          </>
        )}

        {/* ================= TAB 3: GEODESIC DEVIATION ================= */}
        {config.subMode === 'deviation' && (
          <>
            <section className="space-y-1.5">
              <div className="text-[11px] font-medium text-cyan-300">
                选择流形曲率几何
              </div>
              <div className="space-y-1.5">
                {DEVIATION_GEOMETRIES.map((geo) => {
                  const active = config.deviationGeometry === geo.id;
                  return (
                    <button
                      key={geo.id}
                      type="button"
                      onClick={() => {
                        onChange({
                          deviationGeometry: geo.id,
                          deviationProgress: 0,
                          playing: true,
                        });
                        onReplay();
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left transition ${
                        active
                          ? geo.activeClass
                          : 'border-slate-700/60 bg-slate-900/55 text-slate-300 hover:border-slate-500 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{geo.title}</span>
                        <span className="rounded-md bg-slate-950/65 px-2 py-0.5 font-mono text-[10px] font-semibold">
                          {geo.kLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {geo.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Deviation Progress Scrubber */}
            <section className="obsidian-subcard p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-slate-300">测地线沿程进度</span>
                <span className="font-mono text-xs font-semibold tabular-nums text-cyan-300">
                  {Math.round(config.deviationProgress * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={config.deviationProgress}
                onChange={(e) =>
                  onChange({
                    deviationProgress: parseFloat(e.target.value),
                    playing: false,
                  })
                }
                className="gr-slider"
              />
              <div className="mt-2">
                <PlaybackRow
                  playing={config.playing}
                  onTogglePlay={() => onChange({ playing: !config.playing })}
                  onReplay={() => {
                    onChange({ deviationProgress: 0, playing: true });
                    onReplay();
                  }}
                />
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};

interface ToggleCardProps {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleCard: React.FC<ToggleCardProps> = ({ icon, label, checked, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="obsidian-subcard flex w-full items-center justify-between px-2.5 py-2 text-left transition hover:border-cyan-500/35"
  >
    <div className="flex items-center gap-2 text-xs text-slate-200">
      {icon}
      <span>{label}</span>
    </div>
    <span
      className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-cyan-500/80' : 'bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </span>
  </button>
);

interface PlaybackRowProps {
  playing: boolean;
  onTogglePlay: () => void;
  onReplay: () => void;
}

const PlaybackRow: React.FC<PlaybackRowProps> = ({
  playing,
  onTogglePlay,
  onReplay,
}) => (
  <div className="grid grid-cols-2 gap-1.5">
    <button
      type="button"
      onClick={onTogglePlay}
      className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium transition ${
        playing
          ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
          : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
      }`}
    >
      {playing ? (
        <>
          <Pause className="h-3.5 w-3.5" />
          暂停演化
        </>
      ) : (
        <>
          <Play className="h-3.5 w-3.5" />
          开始播放
        </>
      )}
    </button>
    <button
      type="button"
      onClick={onReplay}
      className="flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/25"
    >
      <RotateCcw className="h-3.5 w-3.5" />
      重放实验
    </button>
  </div>
);
