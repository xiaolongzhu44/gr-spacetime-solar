import React from 'react';
import {
  Atom,
  BookOpen,
  Compass,
  Orbit,
  PanelLeft,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { AppMode } from '../types/simulation';

export interface TopNavProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  showControls: boolean;
  onToggleControls: () => void;
  showExplainer: boolean;
  onToggleExplainer: () => void;
  tourActive: boolean;
  onToggleTour: () => void;
  onReset: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  mode,
  onModeChange,
  showControls,
  onToggleControls,
  showExplainer,
  onToggleExplainer,
  tourActive,
  onToggleTour,
  onReset,
}) => {
  return (
    <header className="pointer-events-auto obsidian-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2">
      {/* Left: Brand Identity */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-gradient-to-br from-cyan-500/25 via-indigo-500/20 to-slate-900 shadow-[0_0_16px_rgba(56,189,248,0.28)]">
          <Orbit className="h-5 w-5 text-cyan-300" />
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
        </div>
        <div className="leading-tight">
          <h1 className="bg-gradient-to-r from-cyan-200 via-slate-100 to-amber-200 bg-clip-text text-sm font-bold tracking-wide text-transparent sm:text-[15px]">
            广义相对论时空实验室
          </h1>
          <p className="text-[11px] tracking-wide text-slate-400">
            太阳系弯曲时空与测地线可视化
          </p>
        </div>
      </div>

      {/* Center: Prominent Segmented Mode Switcher */}
      <nav
        aria-label="实验模式切换"
        className="flex items-center rounded-xl border border-slate-700/70 bg-slate-900/80 p-1"
      >
        <button
          type="button"
          onClick={() => onModeChange('solar')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
            mode === 'solar'
              ? 'border border-cyan-400/40 bg-gradient-to-r from-cyan-500/25 to-sky-500/20 text-cyan-100 shadow-[0_0_14px_rgba(56,189,248,0.25)]'
              : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Orbit className="h-3.5 w-3.5 text-cyan-400" />
          <span>太阳系弯曲时空模型</span>
        </button>

        <button
          type="button"
          onClick={() => onModeChange('equivalence')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
            mode === 'equivalence'
              ? 'border border-violet-400/40 bg-gradient-to-r from-violet-500/25 to-cyan-500/20 text-violet-100 shadow-[0_0_14px_rgba(167,139,250,0.25)]'
              : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Atom className="h-3.5 w-3.5 text-violet-400" />
          <span>等效原理与自由落体测地线</span>
        </button>
      </nav>

      {/* Right: Quick Action Controls */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleTour}
          title="开启 5 步交互式物理导览"
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            tourActive
              ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.28)]'
              : 'border-amber-500/25 bg-amber-500/10 text-amber-300/90 hover:border-amber-400/45 hover:bg-amber-500/20'
          }`}
        >
          {tourActive ? (
            <Sparkles className="h-3.5 w-3.5" />
          ) : (
            <Compass className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">交互式导览</span>
        </button>

        <button
          type="button"
          onClick={onToggleControls}
          title={showControls ? '收起左侧控制面板' : '展开左侧控制面板'}
          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            showControls
              ? 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200'
              : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-slate-200'
          }`}
        >
          <PanelLeft className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">控制</span>
        </button>

        <button
          type="button"
          onClick={onToggleExplainer}
          title={showExplainer ? '收起右侧原理解析面板' : '展开右侧原理解析面板'}
          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            showExplainer
              ? 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200'
              : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span className="hidden md:inline">原理解析</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          title="重置当前模式的视角与物理参数"
          className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-cyan-500/40 hover:bg-slate-800 hover:text-cyan-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">重置</span>
        </button>
      </div>
    </header>
  );
};
