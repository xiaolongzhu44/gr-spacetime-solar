import React from 'react';
import {
  BookOpen,
  ChevronRight,
  Compass,
  Lightbulb,
  Orbit,
  Sparkles,
  Waves,
} from 'lucide-react';
import { MathFormula } from './MathFormula';
import { SOLAR_BODY_MAP } from '../physics/solarData';
import type {
  AppMode,
  EquivalenceConfig,
  SolarSystemConfig,
} from '../types/simulation';

export interface PhysicsExplainerProps {
  mode: AppMode;
  solarConfig: SolarSystemConfig;
  equivalenceConfig: EquivalenceConfig;
  onCollapse: () => void;
}

export const PhysicsExplainer: React.FC<PhysicsExplainerProps> = ({
  mode,
  solarConfig,
  equivalenceConfig,
  onCollapse,
}) => {
  const focusedBody =
    solarConfig.focusBody !== 'overview'
      ? SOLAR_BODY_MAP[solarConfig.focusBody]
      : null;

  return (
    <aside className="pointer-events-auto obsidian-panel flex max-h-full w-[364px] flex-col overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-cyan-500/15 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-100">
            广义相对论原理解析
          </span>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title="收起原理解析面板"
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-cyan-300"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Dynamic Pedagogical Content */}
      <div className="custom-scrollbar flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3 text-xs leading-relaxed text-slate-300">
        {mode === 'solar' && (
          <>
            {/* Selected Celestial Body Note */}
            {focusedBody && (
              <div className="rounded-xl border border-cyan-400/35 bg-cyan-950/35 p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: focusedBody.color }}
                    />
                    当前聚焦：{focusedBody.nameZh} ({focusedBody.nameEn})
                  </span>
                  <span className="font-mono text-[10px] text-amber-300">
                    rₛ ={' '}
                    {focusedBody.schwarzschildRadiusMeters >= 1
                      ? `${focusedBody.schwarzschildRadiusMeters.toFixed(1)} m`
                      : `${(focusedBody.schwarzschildRadiusMeters * 1000).toFixed(2)} mm`}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] text-slate-300">
                  {focusedBody.descriptionZh}
                </p>
              </div>
            )}

            {/* 1. Einstein Field Equations */}
            <ExplainerCard
              icon={<Orbit className="h-3.5 w-3.5 text-cyan-400" />}
              title="1. 爱因斯坦场方程：引力即几何"
            >
              <p>
                约翰·惠勒用一句话精辟地概括了广义相对论：
                <strong className="text-cyan-200">
                  “时空告诉物质如何运动，物质告诉时空如何弯曲。”
                </strong>
              </p>
              <MathFormula
                block
                latex="G_{\mu\nu} = R_{\mu\nu} - \frac{1}{2}g_{\mu\nu}R = \frac{8\pi G}{c^4} T_{\mu\nu}"
              />
              <p className="text-[11px] text-slate-400">
                左侧 <MathFormula latex="G_{\mu\nu}" /> 描述四维时空的曲率几何，右侧{' '}
                <MathFormula latex="T_{\mu\nu}" /> 描述质量、能量与动量分布。引力不再是牛顿式的“超距拉力”，而是弯曲时空本身的表现。
              </p>
            </ExplainerCard>

            {/* 2. Schwarzschild Metric & 2D vs 3D Curvature */}
            <ExplainerCard
              icon={<Sparkles className="h-3.5 w-3.5 text-amber-400" />}
              title="2. 史瓦西度规与 2D 抛物面 / 3D 晶格"
            >
              <p>球对称太阳外部的精确时空线元由史瓦西度规给出：</p>
              <MathFormula
                block
                latex="ds^2 = -\left(1-\frac{r_s}{r}\right)c^2dt^2 + \left(1-\frac{r_s}{r}\right)^{-1}dr^2 + r^2d\Omega^2"
              />
              <p className="text-[11px] text-slate-400">
                其中史瓦西半径 <MathFormula latex="r_s = \frac{2GM}{c^2}" />（太阳约 2953 m）。
              </p>
              <div className="mt-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 p-2 text-[11px] text-amber-100/95">
                <strong>重要澄清：</strong>经典的 2D Flamm 抛物面（
                <MathFormula latex="z(r)=2\sqrt{r_s(r-r_s)}" />
                ）只是 <MathFormula latex="t=\text{const}" /> 的<strong>赤道空间切片</strong>！真正的引力吸引主要来自{' '}
                <MathFormula latex="g_{tt}" /> 决定的<strong>引力时间膨胀</strong>（切换到“3D 体积时空晶格”与“时间膨胀时钟”，并在模式二中观察时间弯曲如何产生下落加速度）。
              </div>
            </ExplainerCard>

            {/* 3. Mercury Precession & Light Deflection */}
            <ExplainerCard
              icon={<Lightbulb className="h-3.5 w-3.5 text-violet-400" />}
              title="3. 水星近日点进动与光线偏折"
            >
              <p>
                牛顿万有引力预言孤立行星轨道为严格闭合椭圆；广义相对论的{' '}
                <MathFormula latex="\propto 1/r^4" /> 相对论修正项使轨道每次公转都额外前进：
              </p>
              <MathFormula
                block
                latex="\Delta\phi = \frac{6\pi GM}{a(1-e^2)c^2} \approx 42.98''/\text{世纪}"
              />
              <p>
                同时，光子沿零测地线（<MathFormula latex="ds^2=0" />
                ）掠过太阳边缘时，由于<strong>时间曲率与空间曲率各贡献一半</strong>，偏折角恰好是牛顿理论的 2 倍：
              </p>
              <MathFormula
                block
                latex="\Delta\theta = \frac{4GM}{bc^2} \approx 1.751''"
              />
              <p className="text-[11px] text-slate-400">
                点击左侧<strong>“发射光子束”</strong>并调高相对论效应倍率，即可直观对比弯曲光线与牛顿闭椭圆！
              </p>
            </ExplainerCard>
          </>
        )}

        {/* ================= MODE 2A: EINSTEIN ELEVATOR ================= */}
        {mode === 'equivalence' && equivalenceConfig.subMode === 'elevator' && (
          <>
            <ExplainerCard
              icon={<Lightbulb className="h-3.5 w-3.5 text-amber-400" />}
              title="1. 爱因斯坦“一生中最幸福的思想”"
            >
              <p>
                1907 年，爱因斯坦突然意识到：
                <strong className="text-emerald-300">
                  “如果一个人自由下落，他将感觉不到自己的重量。”
                </strong>
              </p>
              <p>
                因为一切物体的<strong>惯性质量</strong>与<strong>引力质量</strong>严格相等（
                <MathFormula latex="m_i = m_g" />
                ），真空中的铁球与羽毛必然以完全相同的加速度下落：
              </p>
              <MathFormula block latex="m_i a = m_g g \;\Longrightarrow\; a = g \text{ (与物体成分无关)}" />
              <p>
                由此得出<strong>强等效原理</strong>：在足够小的局域时空内，静止于均匀引力场（1g）与在深空中以 1g 匀加速上升的火箭舱，
                <strong>所有物理规律完全不可区分</strong>！
              </p>
            </ExplainerCard>

            <ExplainerCard
              icon={<Sparkles className="h-3.5 w-3.5 text-cyan-400" />}
              title="2. 为什么光线在引力场中必然弯曲？"
            >
              <p>
                在深空向上加速的火箭舱中，一束水平射入的激光在穿越舱室的瞬间，地板向上迎了上去——于是舱内观察者看到激光向下弯成抛物线！
              </p>
              <p>
                由等效原理，静止于地球引力场中的舱室必须观测到<strong>完全相同的光线弯曲</strong>。既然没有静质量的光子也会偏折，说明引力并不是作用于质量的力，而是
                <strong className="text-cyan-200">时空结构本身的弯曲</strong>！
              </p>
            </ExplainerCard>

            <ExplainerCard
              icon={<Waves className="h-3.5 w-3.5 text-violet-400" />}
              title="3. 潮汐力：区分真曲率与加速系"
            >
              <p>
                自由落体虽然能在一个点上完全消除引力（加速度计归零），但在<strong>大尺度舱室</strong>中，靠近星球一侧的引力更强、且左右两侧的引力方向都指向地心：
              </p>
              <ul className="list-disc space-y-1 pl-4 text-[11.5px] text-slate-300">
                <li>
                  <strong className="text-cyan-200">水平方向</strong>：两个自由球相互靠拢（潮汐挤压）
                </li>
                <li>
                  <strong className="text-amber-200">竖直方向</strong>：上下两个自由球相互拉开（径向拉伸）
                </li>
              </ul>
              <p className="text-[11px] text-slate-400">
                这种无法通过任何坐标系变换消除的潮汐效应，正是<strong>黎曼曲率张量</strong>{' '}
                <MathFormula latex="R^\mu_{\ \nu\rho\sigma} \neq 0" /> 的直接铁证！
              </p>
            </ExplainerCard>
          </>
        )}

        {/* ================= MODE 2B: GEODESIC -> GRAVITY ================= */}
        {mode === 'equivalence' && equivalenceConfig.subMode === 'geodesic' && (
          <>
            {/* HERO INSIGHT CALLOUT */}
            <div className="rounded-xl border border-emerald-400/45 bg-gradient-to-br from-emerald-950/55 via-slate-900/80 to-amber-950/35 p-3 shadow-[0_0_20px_rgba(52,211,153,0.12)]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
                <span>核心顿悟：为什么苹果会向下加速？</span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-100">
                <strong className="text-emerald-300">
                  自由落体并不是受到向下的“引力拉力”，而是惯性沿弯曲时空的“最直路径（测地线）”运动（其加速度计读数恒为 0.00 g）！
                </strong>
                真正受力的其实是站在地面上、被地表电磁支持力不断<strong>向上推离测地线</strong>的你（加速度计读数恒为{' '}
                <strong className="text-amber-300">+1.00 g</strong>）！
              </p>
            </div>

            <ExplainerCard
              icon={<Compass className="h-3.5 w-3.5 text-cyan-400" />}
              title="四步推导：从“静止”到自由落体"
            >
              <div className="space-y-2 text-[11.5px]">
                <p>
                  <strong className="text-cyan-200">① 你从未真正静止：</strong>
                  即使空间速度 <MathFormula latex="v=0" />，一切物体都在四维时空中以光速{' '}
                  <MathFormula latex="c" /> 沿时间轴高速穿行（四维速度模长恒为{' '}
                  <MathFormula latex="u^\mu u_\mu = -c^2" />）。
                </p>
                <p>
                  <strong className="text-cyan-200">② 时间流逝随高度弯曲：</strong>
                  根据史瓦西度规 <MathFormula latex="g_{00} = -(1 - r_s/r)" />
                  ，越靠近地球表面，固有时间 <MathFormula latex="d\tau" /> 走得越慢。因此在{' '}
                  <MathFormula latex="(h, t)" /> 时空面上，高处时间轴更“宽”，低处时间轴更“窄”。
                </p>
                <p>
                  <strong className="text-cyan-200">③ 测地线弯向时间更慢处：</strong>
                  在这样时间弯曲的几何面上，遵循最大固有时间（最直路径）的测地线，必然自动从纯时间方向偏转进空间方向——<strong>指向时间更慢的地球表面</strong>！
                </p>
                <p>
                  <strong className="text-amber-200">④ 拖动左侧形变滑块 (0% → 100%)：</strong>
                  在 0% 弯曲度规下，自由落体世界线是一条<strong>笔直的 3D 直线</strong>，地面则向上加速追上它；当你把它强行拉平到 100% 平直坐标系时，那条直线就变成了熟悉的牛顿抛物线{' '}
                  <MathFormula latex="h(t)=h_0-\frac{1}{2}gt^2" />！
                </p>
              </div>
            </ExplainerCard>

            <ExplainerCard
              icon={<Orbit className="h-3.5 w-3.5 text-violet-400" />}
              title="测地线方程与克里斯托费尔联络"
            >
              <p>自由粒子的四维时空测地线方程为：</p>
              <MathFormula
                block
                latex="\frac{d^2 x^\mu}{d\tau^2} + \Gamma^\mu_{\nu\sigma}\frac{dx^\nu}{d\tau}\frac{dx^\sigma}{d\tau} = 0"
              />
              <p>
                对于刚释放、空间初速为零的苹果（<MathFormula latex="dx^i/d\tau = 0" />
                ），只有时间分量 <MathFormula latex="\nu=\sigma=0" /> 存活（因为它在沿时间轴以光速前进！）：
              </p>
              <MathFormula
                block
                latex="\frac{d^2 r}{dt^2} \approx -c^2 \Gamma^r_{tt} = -\frac{GM}{r^2} = -g"
              />
              <p className="text-[11px] text-slate-400">
                这就是为何微小的时空度规梯度 <MathFormula latex="\Gamma^r_{tt} \sim 10^{-16}\,\text{m}^{-1}" /> 乘上巨大的{' '}
                <MathFormula latex="c^2 \approx 9\times 10^{16}\,\text{m}^2/\text{s}^2" />{' '}
                后，恰好产生我们每天感受到的 <strong className="text-amber-200">9.81 m/s²</strong> 重力加速度！
              </p>
            </ExplainerCard>
          </>
        )}

        {/* ================= MODE 2C: GEODESIC DEVIATION ================= */}
        {mode === 'equivalence' && equivalenceConfig.subMode === 'deviation' && (
          <>
            <ExplainerCard
              icon={<Waves className="h-3.5 w-3.5 text-cyan-400" />}
              title="1. 平行移动与测地线偏差方程"
            >
              <p>
                设想两位探险家在地球赤道上相距一段距离，同时严格向正北出发。他们从未相互施加任何“吸引力”，各自都沿球面最直的测地线（经线）前进——但最终却在北极迎面相撞！
              </p>
              <p>
                广义相对论中，相邻两条测地线的间距矢量 <MathFormula latex="\xi^\mu" />{' '}
                满足<strong>雅可比测地线偏差方程</strong>：
              </p>
              <MathFormula
                block
                latex="\frac{D^2 \xi^\mu}{d\tau^2} = -R^\mu_{\ \nu\rho\sigma}\, u^\nu \xi^\rho u^\sigma"
              />
              <p className="text-[11px] text-slate-400">
                在二维常曲率曲面上，它优美地简化为高斯曲率 <MathFormula latex="K" /> 控制的谐振/双曲方程：
              </p>
              <MathFormula block latex="\frac{d^2 \xi}{ds^2} = -K\,\xi" />
            </ExplainerCard>

            <ExplainerCard
              icon={<Sparkles className="h-3.5 w-3.5 text-amber-400" />}
              title="2. 三种曲率几何与引力潮汐"
            >
              <ul className="space-y-2 text-[11.5px]">
                <li className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 p-2">
                  <strong className="text-cyan-200">正曲率球面 (K &gt; 0)：</strong>
                  <MathFormula latex="\xi(s)=\xi_0\cos(\sqrt{K}s)" />，测地线相互加速靠拢。这对应引力场中的<strong>横向潮汐挤压</strong>。
                </li>
                <li className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2">
                  <strong className="text-emerald-200">零曲率平面 (K = 0)：</strong>
                  <MathFormula latex="\xi(s)=\xi_0" />，初始平行线永不相交。对应远离一切质量的平直闵可夫斯基时空。
                </li>
                <li className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2">
                  <strong className="text-amber-200">负曲率鞍面 (K &lt; 0)：</strong>
                  <MathFormula latex="\xi(s)=\xi_0\cosh(\sqrt{|K|}s)" />，测地线加速分离。这对应黑洞/星球引力场中的<strong>径向潮汐拉伸</strong>（“面条化”效应）！
                </li>
              </ul>
            </ExplainerCard>
          </>
        )}
      </div>
    </aside>
  );
};

interface ExplainerCardProps {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}

const ExplainerCard: React.FC<ExplainerCardProps> = ({ icon, title, children }) => (
  <section className="obsidian-subcard space-y-2 p-3">
    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
      {icon}
      <span>{title}</span>
    </h3>
    <div className="space-y-1.5">{children}</div>
  </section>
);
