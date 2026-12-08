import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Search,
} from 'lucide-react';
import { fetchAnatomySvg, useAnatomySvg } from '../hooks/useManualData';
import type {
  AnatomyAtlas,
  AnatomyRegion,
  AnatomyView,
  AtlasTopicRef,
} from '../types/manual';

interface AnatomyExplorerProps {
  atlas: AnatomyAtlas;
  view: AnatomyView;
  regionId: string;
  onSelectRegion: (regionId: string, nextView?: AnatomyView) => void;
  onRunGlobalSearch: (query: string) => void;
  onNavigate: (to: string) => void;
}

interface PositionedCallout {
  region: AnatomyRegion;
  pinX: number;
  pinY: number;
  slotY: number;
  side: 'left' | 'right';
}

const VIEW_TABS: Array<{ id: AnatomyView; label: string }> = [
  { id: 'female', label: '女性解剖' },
  { id: 'male', label: '男性解剖' },
  { id: 'brain', label: '脑与神经' },
];

const PIN_LABELS: Record<string, string> = {
  'brain-cns': '脑与脊髓',
  'eye-vision': '眼与视觉',
  'ent-oral': '耳鼻咽喉',
  'limbic-mind': '情绪与睡眠',
  'thyroid-endocrine': '甲状腺内分泌',
  'lung-airway': '肺与气管',
  'heart-vessels': '心脏大血管',
  breast: '乳腺与胸壁',
  'esophagus-stomach': '食管与胃',
  'liver-biliary': '肝脏与胆道',
  'pancreas-spleen': '胰腺与脾脏',
  'intestine-appendix': '肠道与阑尾',
  'kidney-urinary': '肾与泌尿',
  'female-repro': '子宫与卵巢',
  'male-repro': '前列腺生殖',
  'muscle-bone': '骨骼与关节',
  'heme-immune': '血液与免疫',
  'skin-surface': '皮肤与体表',
  'brain-frontal': '额叶皮质',
  'brain-parietal-occipital': '顶枕叶脑膜',
  'brain-temporal-hippocampus': '颞叶与海马',
  'brain-diencephalon': '丘脑与下丘脑',
  'brain-basal-ganglia': '基底核黑质',
  'brain-cerebellum-stem': '小脑与脑干',
};

function computeDistributedSlots(
  items: Array<{ region: AnatomyRegion; pinX: number; pinY: number }>,
  side: 'left' | 'right'
): PositionedCallout[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.pinY - b.pinY);
  const count = sorted.length;
  const minY = 5;
  const maxY = count <= 4 ? 86 : 92;
  const minGap = count <= 4 ? 14 : 9.4;

  const ys = sorted.map((it) => Math.max(minY, Math.min(maxY, it.pinY)));
  for (let i = 1; i < ys.length; i++) {
    if (ys[i] - ys[i - 1] < minGap) {
      ys[i] = ys[i - 1] + minGap;
    }
  }
  if (ys[ys.length - 1] > maxY) {
    ys[ys.length - 1] = maxY;
    for (let i = ys.length - 2; i >= 0; i--) {
      if (ys[i + 1] - ys[i] < minGap) {
        ys[i] = Math.max(minY, ys[i + 1] - minGap);
      }
    }
  }

  return sorted.map((it, idx) => ({
    region: it.region,
    pinX: it.pinX,
    pinY: it.pinY,
    slotY: Number(ys[idx].toFixed(2)),
    side,
  }));
}

function scoreTopicBySymptoms(topic: AtlasTopicRef, selectedSymptoms: string[]): number {
  if (selectedSymptoms.length === 0) return 0;
  const hay = `${topic.title} ${topic.summary} ${topic.aliases.join(' ')}`.toLowerCase();
  let score = 0;
  for (const sym of selectedSymptoms) {
    const clean = sym.replace(/[与和及伴]/g, ' ').trim();
    const parts = clean.split(/\s+/).filter((p) => p.length >= 2);
    if (hay.includes(sym.toLowerCase())) {
      score += 4;
    } else if (parts.some((p) => hay.includes(p.toLowerCase()))) {
      score += 2;
    } else {
      for (let i = 0; i <= sym.length - 2; i++) {
        const bi = sym.slice(i, i + 2);
        if (hay.includes(bi)) {
          score += 1;
          break;
        }
      }
    }
  }
  return score;
}

export function AnatomyExplorer({
  atlas,
  view,
  regionId,
  onSelectRegion,
  onRunGlobalSearch,
  onNavigate,
}: AnatomyExplorerProps) {
  const [activeSystem, setActiveSystem] = useState<string>('');
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const svgHostRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { svgMarkup, error: svgError } = useAnatomySvg(view);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const v of ['female', 'male', 'brain'] as AnatomyView[]) {
        if (v !== view) void fetchAnatomySvg(v);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [view]);

  const viewRegions = useMemo(() => {
    if (view === 'brain') return atlas.brainRegions;
    return atlas.regions.filter((r) => r.views.includes(view));
  }, [atlas, view]);

  const activeRegion = useMemo<AnatomyRegion>(() => {
    return viewRegions.find((r) => r.id === regionId) || viewRegions[0];
  }, [viewRegions, regionId]);

  useEffect(() => {
    setSelectedSymptoms([]);
  }, [activeRegion.id]);

  useEffect(() => {
    if (view === 'brain') setActiveSystem('');
  }, [view]);

  const regionById = useMemo(
    () => new Map(viewRegions.map((r) => [r.id, r])),
    [viewRegions]
  );

  useEffect(() => {
    const host = svgHostRef.current;
    if (!host) return;
    const nodes = host.querySelectorAll<SVGElement>('[data-region]');
    nodes.forEach((node) => {
      const rid = node.getAttribute('data-region') || '';
      const reg = regionById.get(rid);
      let state = 'idle';
      if (rid === activeRegion.id) {
        state = 'selected';
      } else if (hoveredRegionId && rid === hoveredRegionId) {
        state = 'hovered';
      } else if (activeSystem) {
        state = reg && reg.system === activeSystem ? 'system-match' : 'dimmed';
      }
      node.setAttribute('data-state', state);
    });
  }, [svgMarkup, activeRegion.id, hoveredRegionId, activeSystem, regionById]);

  const { leftCallouts, rightCallouts, allCallouts } = useMemo(() => {
    const visible = activeSystem
      ? viewRegions.filter(
          (r) => r.system === activeSystem || r.id === activeRegion.id
        )
      : viewRegions;
    const leftRaw: Array<{ region: AnatomyRegion; pinX: number; pinY: number }> = [];
    const rightRaw: Array<{ region: AnatomyRegion; pinX: number; pinY: number }> = [];

    for (const r of visible) {
      const pin = r.pins[view] || { xPct: 50, yPct: 50 };
      const entry = { region: r, pinX: pin.xPct, pinY: pin.yPct };
      if (r.side === 'left') leftRaw.push(entry);
      else rightRaw.push(entry);
    }

    const left = computeDistributedSlots(leftRaw, 'left');
    const right = computeDistributedSlots(rightRaw, 'right');
    return {
      leftCallouts: left,
      rightCallouts: right,
      allCallouts: [...left, ...right],
    };
  }, [viewRegions, view, activeSystem, activeRegion.id]);

  const switchView = (nextView: AnatomyView) => {
    if (nextView === view) return;
    if (nextView === 'brain') {
      const target = regionId.startsWith('brain-') ? regionId : 'brain-frontal';
      onSelectRegion(target, 'brain');
      return;
    }
    let nextRegion = regionId;
    if (nextRegion.startsWith('brain-')) {
      nextRegion = 'brain-cns';
    } else if (nextView === 'male' && nextRegion === 'female-repro') {
      nextRegion = 'male-repro';
    } else if (nextView === 'female' && nextRegion === 'male-repro') {
      nextRegion = 'female-repro';
    }
    onSelectRegion(nextRegion, nextView);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % VIEW_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + VIEW_TABS.length) % VIEW_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = VIEW_TABS.length - 1;
    else return;

    e.preventDefault();
    tabRefs.current[nextIdx]?.focus();
    switchView(VIEW_TABS[nextIdx].id);
  };

  const toggleSymptom = (sym: string) => {
    setSelectedSymptoms((prev) =>
      prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
    );
  };

  const rankedDiseases = useMemo(() => {
    if (selectedSymptoms.length === 0) {
      return activeRegion.diseaseTopics.map((topic) => ({ topic, matchScore: 0 }));
    }
    return [...activeRegion.diseaseTopics]
      .map((topic) => ({
        topic,
        matchScore: scoreTopicBySymptoms(topic, selectedSymptoms),
      }))
      .sort((a, b) => b.matchScore - a.matchScore);
  }, [activeRegion.diseaseTopics, selectedSymptoms]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const hoveredRegion = hoveredRegionId ? regionById.get(hoveredRegionId) || null : null;
  const isBrain = view === 'brain';

  return (
    <section
      aria-label="身体部位导览"
      className="grid gap-8 lg:grid-cols-[minmax(440px,1.02fr)_minmax(0,1.18fr)] lg:items-start"
    >
      {/* LEFT: Swiss Medical Atlas Studio Stage */}
      <div className="min-w-0 flex flex-col space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 font-editorial text-2xl font-bold tracking-[-0.02em] text-[#1D1D1F]">
            身体部位导览
          </h2>

          {/* Apple Segmented Control */}
          <div
            role="tablist"
            aria-label="解剖视图切换"
            className="inline-flex items-center p-1 rounded-full bg-black/[0.06]"
          >
            {VIEW_TABS.map((t, idx) => {
              const selected = view === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`anatomy-tab-${t.id}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => switchView(t.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`px-3.5 py-1 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-white text-[#1D1D1F] shadow-xs'
                      : 'text-[#515154] hover:text-[#1D1D1F]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Lightweight System Filter Row */}
        {!isBrain && (
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="按生理系统筛选"
          >
            {atlas.systems.map((sys) => {
              const active = activeSystem === sys.id;
              return (
                <button
                  key={sys.id || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveSystem(sys.id)}
                  className={`med-chip rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1D1D1F] text-white'
                      : 'bg-white/80 text-[#515154] hover:bg-white hover:text-[#1D1D1F]'
                  }`}
                >
                  {sys.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Interactive Readout Strip */}
        <div className="flex items-center justify-between text-xs text-[#6E6E73] min-h-[20px]">
          <span>
            {hoveredRegion ? (
              <>
                指向：<strong className="text-[#1F4E5F] font-semibold">{hoveredRegion.name}</strong>
              </>
            ) : (
              <>点击身体部位或两侧标注，查看关联症状与常见疾病</>
            )}
          </span>
          <span className="hidden sm:inline font-display-en italic text-[#6E6E73]">
            {activeRegion.latin}
          </span>
        </div>

        {/* Specimen Plate + Unboxed Leader-Line Callouts */}
        <div className="relative flex-1 flex items-center justify-center py-4 sm:px-[104px] md:px-[112px]">
          <div
            className={`relative w-full ${
              isBrain
                ? 'max-w-[304px] aspect-[431/365]'
                : 'max-w-[238px] aspect-[106/195]'
            }`}
          >
            {svgError ? (
              <div className="flex h-full items-center justify-center text-xs text-[#B91C1C]">
                解剖图谱载入失败
              </div>
            ) : !svgMarkup ? (
              <div className="flex h-full items-center justify-center text-xs text-[#6E6E73]">
                正在载入解剖图谱…
              </div>
            ) : (
              <div
                ref={svgHostRef}
                className="h-full w-full"
                onPointerMove={(e) => {
                  const hit = (e.target as Element | null)?.closest(
                    '#LAYER_ORGANS [data-region]'
                  );
                  const rid = hit?.getAttribute('data-region') || null;
                  if (rid !== hoveredRegionId) setHoveredRegionId(rid);
                }}
                onPointerLeave={() => setHoveredRegionId(null)}
                onClick={(e) => {
                  const hit = (e.target as Element | null)?.closest(
                    '#LAYER_ORGANS [data-region]'
                  );
                  const rid = hit?.getAttribute('data-region');
                  if (rid) onSelectRegion(rid);
                }}
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            )}

            {/* Leader Line Overlay (Desktop/Tablet) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="hidden sm:block pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              {allCallouts.map((c) => {
                const isSelected = c.region.id === activeRegion.id;
                const isHovered = c.region.id === hoveredRegionId;
                const edgeX = c.side === 'left' ? -3 : 103;
                const elbowX =
                  c.side === 'left'
                    ? Math.min(c.pinX - 2, 16)
                    : Math.max(c.pinX + 2, 84);
                const stroke = isSelected
                  ? '#1F4E5F'
                  : isHovered
                  ? '#3F6370'
                  : 'rgba(31, 78, 95, 0.24)';
                return (
                  <g key={c.region.id}>
                    <polyline
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected || isHovered ? 0.52 : 0.28}
                      points={`${edgeX},${c.slotY} ${elbowX},${c.slotY} ${c.pinX},${c.pinY}`}
                    />
                    <circle
                      cx={c.pinX}
                      cy={c.pinY}
                      r={isSelected ? 1.55 : isHovered ? 1.3 : 0.85}
                      fill={isSelected ? '#1F4E5F' : isHovered ? '#3F6370' : '#1F4E5F'}
                      fillOpacity={isSelected || isHovered ? 0.95 : 0.5}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Left Margin Callout Buttons — Unboxed Atlas Typography */}
            <div className="hidden sm:block">
              {leftCallouts.map((c) => {
                const active = c.region.id === activeRegion.id;
                return (
                  <button
                    key={c.region.id}
                    type="button"
                    aria-pressed={active}
                    onMouseEnter={() => setHoveredRegionId(c.region.id)}
                    onMouseLeave={() => setHoveredRegionId(null)}
                    onClick={() => onSelectRegion(c.region.id)}
                    style={{ top: `${c.slotY}%` }}
                    className={`absolute right-[104%] -translate-y-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-right text-[12px] leading-tight transition-colors cursor-pointer ${
                      active
                        ? 'bg-white font-semibold text-[#1F4E5F] shadow-xs'
                        : 'bg-transparent text-[#515154] hover:text-[#1D1D1F]'
                    }`}
                  >
                    {PIN_LABELS[c.region.id] || c.region.name}
                  </button>
                );
              })}
            </div>

            {/* Right Margin Callout Buttons — Unboxed Atlas Typography */}
            <div className="hidden sm:block">
              {rightCallouts.map((c) => {
                const active = c.region.id === activeRegion.id;
                return (
                  <button
                    key={c.region.id}
                    type="button"
                    aria-pressed={active}
                    onMouseEnter={() => setHoveredRegionId(c.region.id)}
                    onMouseLeave={() => setHoveredRegionId(null)}
                    onClick={() => onSelectRegion(c.region.id)}
                    style={{ top: `${c.slotY}%` }}
                    className={`absolute left-[104%] -translate-y-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-left text-[12px] leading-tight transition-colors cursor-pointer ${
                      active
                        ? 'bg-white font-semibold text-[#1F4E5F] shadow-xs'
                        : 'bg-transparent text-[#515154] hover:text-[#1D1D1F]'
                    }`}
                  >
                    {PIN_LABELS[c.region.id] || c.region.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mobile Region Selector Bar */}
        <div
          className="flex sm:hidden w-full max-w-full min-w-0 gap-1.5 overflow-x-auto pb-1 [scroll-snap-type:x_proximity]"
          role="group"
          aria-label="解剖部位快捷列表"
        >
          {viewRegions
            .filter((r) => !activeSystem || r.system === activeSystem)
            .map((r) => {
              const active = r.id === activeRegion.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectRegion(r.id)}
                  className={`med-chip shrink-0 snap-start rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1F4E5F] text-white'
                      : 'bg-white text-[#515154]'
                  }`}
                >
                  {r.name}
                </button>
              );
            })}
        </div>
      </div>

      {/* RIGHT: Elevated Pure White Clinical Region Inspector */}
      <div
        className="min-w-0 rounded-[24px] bg-white shadow-[0_2px_24px_rgba(0,0,0,0.05)] p-6 sm:p-8 flex flex-col justify-between gap-6"
        aria-live="polite"
      >
        <div className="space-y-6">
          {/* Region Title & Specialty Link */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.07] pb-5">
            <div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h3 className="m-0 font-editorial text-2xl sm:text-[1.75rem] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                  {activeRegion.name}
                </h3>
                <span className="font-display-en text-[17px] italic text-[#6E6E73]">
                  {activeRegion.latin}
                </span>
              </div>
              <p className="mt-1.5 mb-0 text-xs text-[#6E6E73]">
                对应分科：{activeRegion.chapterTitle}（{activeRegion.chapterCount} 篇条目）
              </p>
            </div>
            <a
              href={`/chapters/${activeRegion.chapterId}`}
              onClick={(e) => handleLink(e, `/chapters/${activeRegion.chapterId}`)}
              className="med-chip shrink-0 inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-3.5 py-1.5 text-xs font-medium text-[#1F4E5F] no-underline hover:bg-[#EBEBF0] transition-colors"
            >
              <span>浏览分科</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          {/* Acute Red-Flag Warning — Semantic Crimson Reserved Strictly for Emergencies */}
          <div className="rounded-2xl bg-[#FEF2F2] px-4 py-3.5">
            <div className="flex items-start gap-2.5 text-[13px] leading-[1.68] text-[#7F1D1D]">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]"
                aria-hidden="true"
              />
              <p className="m-0">
                <strong className="font-semibold text-[#991B1B]">急症就医提示：</strong>
                {activeRegion.redFlag}
              </p>
            </div>
          </div>

          {/* Interactive Symptom Self-Check Chips */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h4 className="m-0 text-xs font-semibold text-[#1D1D1F]">
                常见症状自查（点选可优先排序相关疾病）
              </h4>
              {selectedSymptoms.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedSymptoms([])}
                  className="text-xs font-medium text-[#1F4E5F] hover:text-[#163A47] cursor-pointer bg-transparent border-0 p-0"
                >
                  重置已选
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {activeRegion.symptoms.map((sym) => {
                const active = selectedSymptoms.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSymptom(sym)}
                    className={`med-chip press-scale rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1F4E5F] text-white'
                        : 'bg-[#F5F5F7] text-[#515154] hover:bg-[#EBEBF0] hover:text-[#1D1D1F]'
                    }`}
                  >
                    {sym}
                  </button>
                );
              })}
            </div>

            {selectedSymptoms.length > 0 && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => onRunGlobalSearch(selectedSymptoms.join(' '))}
                  className="med-chip press-scale inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#333336] transition-colors cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    在全书检索：{selectedSymptoms.join('、')}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Evaluation Workup Links */}
          {activeRegion.evaluationTopics.length > 0 && (
            <div>
              <h4 className="m-0 mb-2 text-xs font-semibold text-[#6E6E73]">
                症状评估与诊查路径
              </h4>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {activeRegion.evaluationTopics.map((ev) => {
                  const href = `/topics/${ev.id}?region=${encodeURIComponent(
                    activeRegion.id
                  )}`;
                  return (
                    <a
                      key={ev.id}
                      href={href}
                      onClick={(e) => handleLink(e, href)}
                      className="inline-flex items-center gap-0.5 text-[13.5px] font-semibold text-[#1F4E5F] no-underline hover:text-[#163A47] transition-colors"
                    >
                      <span>{ev.title}</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {/* Associated Diseases — Clean Hairline-Divided List */}
          <div>
            <h4 className="m-0 mb-2.5 text-xs font-semibold text-[#1D1D1F]">
              常见关联疾病
            </h4>
            <div className="divide-y divide-black/[0.06] border-t border-b border-black/[0.06]">
              {rankedDiseases.map(({ topic, matchScore }) => {
                const href = `/topics/${topic.id}?region=${encodeURIComponent(
                  activeRegion.id
                )}${
                  selectedSymptoms.length > 0
                    ? `&q=${encodeURIComponent(selectedSymptoms.join(' '))}`
                    : ''
                }`;
                const matchedHighlight = matchScore > 0;
                return (
                  <a
                    key={topic.id}
                    href={href}
                    onClick={(e) => handleLink(e, href)}
                    className={`group flex items-baseline justify-between gap-4 py-3 px-2.5 -mx-2.5 rounded-xl no-underline transition-colors ${
                      matchedHighlight
                        ? 'bg-[#1F4E5F]/[0.06]'
                        : 'hover:bg-[#F5F5F7]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-editorial text-[16px] font-semibold text-[#1D1D1F] group-hover:text-[#1F4E5F] transition-colors">
                        {topic.title}
                      </div>
                      {topic.summary && (
                        <p className="m-0 line-clamp-1 text-xs leading-[1.6] text-[#515154]">
                          {topic.summary}
                        </p>
                      )}
                    </div>
                    {topic.codes[0] && (
                      <span className="font-mono-tab shrink-0 text-[11.5px] text-[#6E6E73]">
                        {topic.codes[0]}
                      </span>
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
          <span className="text-[#6E6E73]">
            切换上方解剖视图可定位头部或特定部位
          </span>
          <a
            href={`/chapters/${activeRegion.chapterId}`}
            onClick={(e) => handleLink(e, `/chapters/${activeRegion.chapterId}`)}
            className="inline-flex items-center gap-0.5 font-semibold text-[#1F4E5F] no-underline hover:text-[#163A47]"
          >
            <span>查看「{activeRegion.chapterTitle}」全部条目</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
