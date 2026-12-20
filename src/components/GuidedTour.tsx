import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AppMode,
  EquivalenceConfig,
  SolarSystemConfig,
} from '../types/simulation';

export interface TourStep {
  id: number;
  title: string;
  badge: string;
  body: string;
  tip: string;
  mode: AppMode;
  solarPatch?: Partial<SolarSystemConfig>;
  equivalencePatch?: Partial<EquivalenceConfig>;
  triggerPhotonBurst?: boolean;
  triggerReplay?: boolean;
  quickActionLabel?: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 1,
    badge: '第 1 / 5 步 · 弯曲时空全景',
    title: '质量如何弯曲太阳系时空？',
    body: '太阳占据太阳系 99.86% 的质量，在四维时空中制造出深邃的引力势阱。我们同时开启了 2D Flamm 空间抛物面与 3D 体积时空晶格，并用时钟展示引力时间膨胀——越靠近太阳，时间流逝越慢。',
    tip: '试着拖拽旋转 3D 视角，观察木星与太阳共同在晶格上形成的向心空间收缩！',
    mode: 'solar',
    solarPatch: {
      visMode: 'both',
      focusBody: 'overview',
      curvatureExaggeration: 1.35,
      relativisticBoost: 25000,
      showClocks: true,
      showOrbits: true,
      showCurvatureHeatmap: true,
      paused: false,
    },
  },
  {
    id: 2,
    badge: '第 2 / 5 步 · 经典相对论检验',
    title: '水星近日点进动与引力光线偏折',
    body: '镜头已聚焦水星！虚线是牛顿理论预测的闭合椭圆，实线是 RK4 数值积分的广义相对论轨道——每次公转近日点都在向前旋转（真实值 42.98"/世纪，当前增强以便肉眼观测）。同时我们发射了一束掠日光子，展示时空弯曲如何令光路偏折。',
    tip: '点击下方按钮可随时再发射一束光子，观察它沿零测地线弯曲！',
    mode: 'solar',
    solarPatch: {
      visMode: 'flamm2d',
      focusBody: 'mercury',
      curvatureExaggeration: 1.15,
      relativisticBoost: 45000,
      showNewtonianComparison: true,
      showLightRays: true,
      showOrbits: true,
      paused: false,
    },
    triggerPhotonBurst: true,
    quickActionLabel: '再发射一束光子',
  },
  {
    id: 3,
    badge: '第 3 / 5 步 · 等效原理',
    title: '爱因斯坦电梯：引力与加速完全等效',
    body: '现在我们身处深空中以 1g 加速上升的封闭火箭舱！铁球与羽毛同步下落、水平激光向下弯曲——舱内一切实验结果与静止在地球引力场中完全相同。这证明引力不是“神秘拉力”，而是参考系与时空几何的属性。',
    tip: '点击下方按钮可一键在“地球引力 1g / 深空加速 1g / 自由落体 0g”间切换对比！',
    mode: 'equivalence',
    equivalencePatch: {
      subMode: 'elevator',
      elevatorState: 'rocket_accel',
      elevatorExperiment: 'both',
      showAccelerometers: true,
      playing: true,
    },
    triggerReplay: true,
    quickActionLabel: '切换为自由落体 (0g 失重)',
  },
  {
    id: 4,
    badge: '第 4 / 5 步 · 核心揭秘',
    title: '为什么测地线会产生自由落体加速度？',
    body: '这是广义相对论最令人震撼的顿悟！当前处于 0% 弯曲时空度规：自由落体的世界线是一条笔直的测地线（加速度计 0.00 g），反而是地面带着 +1.00 g 向上弯曲追撞物体。现在试着将它展开至 100% 平直投影！',
    tip: '点击下方按钮（或拖动左侧发光滑块），亲眼见证“直线测地线”化身为牛顿抛物线！',
    mode: 'equivalence',
    equivalencePatch: {
      subMode: 'geodesic',
      geodesicMorph: 0,
      geodesicProgress: 0,
      showGroundWorldline: true,
      showChristoffelVectors: true,
      showAccelerometers: true,
      playing: true,
    },
    triggerReplay: true,
    quickActionLabel: '切换 0% 弯曲 ↔ 100% 平直投影',
  },
  {
    id: 5,
    badge: '第 5 / 5 步 · 黎曼曲率',
    title: '测地线偏差：弯曲空间的终极判据',
    body: '两条在赤道上完全平行的测地线，因球面正曲率（K > 0）而在没有任何相互作用的情况下自动向北极汇聚。真实星球的引力潮汐力正是四维时空黎曼曲率导致的测地线偏差！',
    tip: '你已完成 5 步导览！现在可以在左侧自由切换球面、平面与负曲率鞍面继续探索。',
    mode: 'equivalence',
    equivalencePatch: {
      subMode: 'deviation',
      deviationGeometry: 'sphere',
      deviationProgress: 0,
      playing: true,
    },
    triggerReplay: true,
  },
];

export interface GuidedTourProps {
  stepIndex: number;
  onSelectStep: (index: number) => void;
  onQuickAction: (stepIndex: number) => void;
  onClose: () => void;
}

export const GuidedTour: React.FC<GuidedTourProps> = ({
  stepIndex,
  onSelectStep,
  onQuickAction,
  onClose,
}) => {
  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  return (
    <div className="pointer-events-auto obsidian-panel mx-auto w-full max-w-[560px] rounded-2xl border-amber-400/35 bg-slate-950/85 p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.75)]">
      {/* Top Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-200">
            <Sparkles className="h-3 w-3" />
            5步读懂广义相对论
          </span>
          <span className="font-mono text-[11px] text-cyan-300">{step.badge}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="退出导览"
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Content */}
      <h2 className="mt-2 text-sm font-bold text-white">{step.title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-slate-300">{step.body}</p>
      <p className="mt-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-200">
        💡 {step.tip}
      </p>

      {/* Footer Navigation & Optional Quick Action */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {/* Progress Dots */}
        <div className="flex items-center gap-1.5">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectStep(idx)}
              aria-label={`跳至第 ${idx + 1} 步`}
              className={`h-2 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-6 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                  : idx < stepIndex
                    ? 'w-2 bg-cyan-400/70'
                    : 'w-2 bg-slate-700 hover:bg-slate-500'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {step.quickActionLabel && (
            <button
              type="button"
              onClick={() => onQuickAction(stepIndex)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/30"
            >
              <Wand2 className="h-3 w-3" />
              {step.quickActionLabel}
            </button>
          )}

          <button
            type="button"
            disabled={isFirst}
            onClick={() => onSelectStep(Math.max(0, stepIndex - 1))}
            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            上一步
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/25 px-3 py-1 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/35"
            >
              完成导览
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectStep(Math.min(TOUR_STEPS.length - 1, stepIndex + 1))}
              className="inline-flex items-center gap-0.5 rounded-lg border border-cyan-400/50 bg-cyan-500/25 px-3 py-1 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/35"
            >
              下一步
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
