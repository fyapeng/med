import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Search,
  Stethoscope,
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
  { id: 'brain', label: '脑与神经细部' },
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
  // Forward pass push down to avoid vertical collisions
  for (let i = 1; i < ys.length; i++) {
    if (ys[i] - ys[i - 1] < minGap) {
      ys[i] = ys[i - 1] + minGap;
    }
  }
  // Backward pass clamp within [minY, maxY]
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
      // Check 2-char clinical stems (e.g. "心悸", "胸痛", "黄染", "腹泻", "血尿")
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

  // Silently warm up sibling anatomical SVG assets after initial render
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

  // Reset symptom chips cleanly when switching body region
  useEffect(() => {
    setSelectedSymptoms([]);
  }, [activeRegion.id]);

  // Reset system filter when entering detailed brain view
  useEffect(() => {
    if (view === 'brain') setActiveSystem('');
  }, [view]);

  const regionById = useMemo(
    () => new Map(viewRegions.map((r) => [r.id, r])),
    [viewRegions]
  );

  // Sync SVG DOM visual states whenever view, selection, hover, or system filter updates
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
      className="rounded-xl border border-[var(--med-border)] bg-[var(--med-surface-raised)] shadow-[0_1px_2px_rgba(20,22,21,0.04)] overflow-hidden"
    >
      <div className="lg:grid lg:grid-cols-[minmax(440px,1.06fr)_minmax(0,1.14fr)]">
        {/* LEFT: Interactive Anatomical Specimen Stage */}
        <div className="bg-[var(--med-plate)] border-b border-[var(--med-border)] lg:border-b-0 lg:border-r p-4 sm:p-6 flex flex-col">
          {/* Header + View Switcher Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 font-editorial text-lg font-semibold text-[var(--med-ink)]">
              身体部位导览
            </h2>
            <div
              role="tablist"
              aria-label="解剖视图切换"
              className="med-tablist border-b-0"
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
                    className="med-tab text-xs sm:text-[13px] font-medium px-2.5 py-1.5"
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* System Filter Bar (hidden in brain sub-view) */}
          {!isBrain && (
            <div
              className="mt-3 flex flex-wrap gap-1.5"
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
                    className={`med-chip rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                        : 'border-[var(--med-border)] bg-white/80 text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                    }`}
                  >
                    {sys.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Hover/Focus Anatomical Readout Strip */}
          <div className="mt-3 flex items-center justify-between text-xs text-[var(--med-muted)] min-h-[22px]">
            <span>
              {hoveredRegion ? (
                <>
                  指向：<strong className="text-[var(--med-slate)] font-medium">{hoveredRegion.name}</strong>
                </>
              ) : (
                <>点击图谱部位或两侧标注即可查看症状与相关疾病</>
              )}
            </span>
            <span className="hidden sm:inline font-display-en italic text-[var(--med-muted)]">
              {activeRegion.latin}
            </span>
          </div>

          {/* Specimen Plate + Margin Callouts & Leader Lines */}
          <div className="relative mt-2 flex-1 flex items-center justify-center py-2 sm:px-[104px] md:px-[112px]">
            <div
              className={`relative w-full ${
                isBrain
                  ? 'max-w-[296px] aspect-[431/365]'
                  : 'max-w-[234px] aspect-[106/195]'
              }`}
            >
              {svgError ? (
                <div className="flex h-full items-center justify-center text-xs text-red-700">
                  解剖图谱加载失败
                </div>
              ) : !svgMarkup ? (
                <div className="flex h-full items-center justify-center text-xs text-[var(--med-muted)]">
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
                    ? '#c84b31'
                    : isHovered
                    ? '#3d6b7e'
                    : 'rgba(22, 58, 44, 0.28)';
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
                        fill={
                          isSelected
                            ? '#c84b31'
                            : isHovered
                            ? '#3d6b7e'
                            : '#163a2c'
                        }
                        fillOpacity={isSelected || isHovered ? 0.95 : 0.55}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Left Margin Callout Buttons (Desktop/Tablet) */}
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
                      className={`absolute right-[104%] -translate-y-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-right text-[11.5px] leading-tight transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--med-coral)] bg-white font-semibold text-[var(--med-coral)] shadow-xs'
                          : 'border-[var(--med-border)] bg-white/85 text-[var(--med-ink-soft)] hover:border-[var(--med-slate)] hover:text-[var(--med-ink)]'
                      }`}
                    >
                      {PIN_LABELS[c.region.id] || c.region.name}
                    </button>
                  );
                })}
              </div>

              {/* Right Margin Callout Buttons (Desktop/Tablet) */}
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
                      className={`absolute left-[104%] -translate-y-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-left text-[11.5px] leading-tight transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--med-coral)] bg-white font-semibold text-[var(--med-coral)] shadow-xs'
                          : 'border-[var(--med-border)] bg-white/85 text-[var(--med-ink-soft)] hover:border-[var(--med-slate)] hover:text-[var(--med-ink)]'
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
            className="mt-3 flex sm:hidden gap-1.5 overflow-x-auto pb-1"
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
                    className={`med-chip shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      active
                        ? 'border-[var(--med-coral)] bg-[var(--med-coral)] text-white'
                        : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)]'
                    }`}
                  >
                    {r.name}
                  </button>
                );
              })}
          </div>
        </div>

        {/* RIGHT: Clinical Region Inspector */}
        <div
          className="p-5 sm:p-7 flex flex-col justify-between gap-6"
          aria-live="polite"
        >
          <div className="space-y-5">
            {/* Region Title & Specialty Link */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--med-border)] pb-4">
              <div>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h3 className="m-0 font-editorial text-2xl sm:text-[1.7rem] font-semibold text-[var(--med-ink)]">
                    {activeRegion.name}
                  </h3>
                  <span className="font-display-en text-base italic text-[var(--med-muted)]">
                    {activeRegion.latin}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-xs text-[var(--med-muted)]">
                  所属学科：{activeRegion.chapterTitle}（{activeRegion.chapterCount} 篇条目）
                </p>
              </div>
              <a
                href={`/chapters/${activeRegion.chapterId}`}
                onClick={(e) => handleLink(e, `/chapters/${activeRegion.chapterId}`)}
                className="med-chip shrink-0 inline-flex items-center gap-1 rounded-md border border-[var(--med-border-strong)] bg-[var(--med-surface)]/70 px-3 py-1 text-xs font-medium text-[var(--med-green)] no-underline hover:border-[var(--med-green)]"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>浏览该分科</span>
              </a>
            </div>

            {/* Acute Red-Flag Warning Banner */}
            <div className="rounded-md border border-[rgba(200,75,49,0.22)] border-l-[3px] border-l-[var(--med-coral)] bg-[var(--med-coral-soft)] px-3.5 py-2.5">
              <div className="flex items-start gap-2.5 text-xs leading-[1.65] text-[#5B2316]">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--med-coral)]"
                  aria-hidden="true"
                />
                <p className="m-0">
                  <strong className="font-semibold text-[#8A2814]">急症就医提示：</strong>
                  {activeRegion.redFlag}
                </p>
              </div>
            </div>

            {/* Interactive Symptom Filter Chips */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h4 className="m-0 text-xs font-semibold text-[var(--med-ink)]">
                  常见症状自查（点选可优先排序相关疾病，或直接检索全书）
                </h4>
                {selectedSymptoms.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSymptoms([])}
                    className="text-xs text-[var(--med-muted)] hover:text-[var(--med-ink)] cursor-pointer bg-transparent border-0 p-0"
                  >
                    重置已选
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {activeRegion.symptoms.map((sym) => {
                  const active = selectedSymptoms.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSymptom(sym)}
                      className={`med-chip rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--med-slate)] bg-[var(--med-slate)] text-white font-medium'
                          : 'border-[var(--med-border)] bg-[var(--med-surface)]/75 text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                      }`}
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>

              {selectedSymptoms.length > 0 && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => onRunGlobalSearch(selectedSymptoms.join(' '))}
                    className="med-chip inline-flex items-center gap-1.5 rounded-md bg-[var(--med-green)] px-3 py-1 text-xs font-medium text-white hover:opacity-92 cursor-pointer"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      在全书条目中组合检索：{selectedSymptoms.join(' · ')}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Clinical Evaluation & Workup Entry Points */}
            {activeRegion.evaluationTopics.length > 0 && (
              <div>
                <h4 className="m-0 mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--med-teal)]">
                  <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>症状评估与临床诊查步骤</span>
                </h4>
                <div className="flex flex-wrap gap-2">
                  {activeRegion.evaluationTopics.map((ev) => {
                    const href = `/topics/${ev.id}?region=${encodeURIComponent(
                      activeRegion.id
                    )}`;
                    return (
                      <a
                        key={ev.id}
                        href={href}
                        onClick={(e) => handleLink(e, href)}
                        className="med-chip inline-flex items-center gap-1 rounded-md border border-[rgba(34,94,73,0.28)] bg-[#EFF5F1] px-2.5 py-1 text-xs font-medium text-[var(--med-green)] no-underline hover:bg-[#E3EFE8]"
                      >
                        <span>{ev.title}</span>
                        <ArrowRight className="h-3 w-3 opacity-70" aria-hidden="true" />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Common Associated Diseases Grid */}
            <div>
              <h4 className="m-0 mb-2.5 text-xs font-semibold text-[var(--med-ink)]">
                常见关联疾病
              </h4>
              <div className="grid gap-2.5 sm:grid-cols-2">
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
                      className={`group flex flex-col justify-between rounded-lg border p-3 no-underline transition-colors ${
                        matchedHighlight
                          ? 'border-[var(--med-slate)] bg-[#F3F7F9]'
                          : 'border-[var(--med-border)] bg-[var(--med-paper)]/65 hover:border-[var(--med-green)] hover:bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-editorial text-[0.98rem] font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                            {topic.title}
                          </span>
                          {topic.codes[0] && (
                            <span className="font-mono-tab shrink-0 text-[10.5px] text-[var(--med-muted)]">
                              {topic.codes[0]}
                            </span>
                          )}
                        </div>
                        {topic.summary && (
                          <p className="mt-1 mb-0 line-clamp-2 text-xs leading-[1.55] text-[var(--med-muted)]">
                            {topic.summary}
                          </p>
                        )}
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--med-border)] pt-3 text-xs">
            <span className="text-[var(--med-muted)]">
              切换「{VIEW_TABS.map((t) => t.label).join(' / ')}」可定位不同解剖结构
            </span>
            <a
              href={`/chapters/${activeRegion.chapterId}`}
              onClick={(e) => handleLink(e, `/chapters/${activeRegion.chapterId}`)}
              className="inline-flex items-center gap-1 font-medium text-[var(--med-green)] no-underline hover:underline"
            >
              <span>查看「{activeRegion.chapterTitle}」全部条目</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
