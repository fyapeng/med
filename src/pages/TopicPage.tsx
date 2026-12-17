import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Compass,
  Scissors,
  X,
  ZoomIn,
} from 'lucide-react';
import { useAnatomyAtlas, useCatalog, useChapterBundle } from '../hooks/useManualData';
import type { AnatomyRegion, SectionMeta, TopicDetail } from '../types/manual';
import { HighlightText } from './HomePage';

interface TopicPageProps {
  topicId: number;
  query?: string;
  initialPhase?: string;
  regionHint?: string;
  onNavigate: (to: string) => void;
}

const PHASE_OPTIONS = [
  { key: '', label: '全部章节' },
  { key: '症状体征', label: '症状与体征' },
  { key: '检查诊断', label: '检查与诊断' },
  { key: '治疗', label: '治疗与处理' },
  { key: '病因与预后', label: '病因与预后' },
  { key: '临床路径', label: '临床与手术路径' },
];

const INLINE_REF_RE =
  /(第\s*\d{1,3}\s*章(?:\s*[，、]?\s*第?\s*\d{1,3}\s*节)?|(?:参见|见|详见)\s*第?\s*\d{1,3}\s*节|第\s*\d{1,3}\s*节)/g;

interface RichClinicalTextProps {
  text: string;
  terms: string[];
  sectionMap: Map<number, SectionMeta>;
  onNavigate: (to: string) => void;
}

function RichClinicalText({ text, terms, sectionMap, onNavigate }: RichClinicalTextProps) {
  if (!text) return null;
  const parts = text.split(INLINE_REF_RE);
  if (parts.length === 1) {
    return <HighlightText text={text} terms={terms} />;
  }

  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        if (i % 2 === 1) {
          let targetHref: string | null = null;
          let targetLabel: string | undefined;
          const secMatch = part.match(/(\d{1,3})\s*节/);
          if (secMatch) {
            const secNum = Number(secMatch[1]);
            const meta = sectionMap.get(secNum);
            if (meta) {
              targetHref = `/topics/${meta.leadTopicId}`;
              targetLabel = `第 ${secNum} 节 ${meta.title}`;
            }
          } else {
            const chMatch = part.match(/第\s*(\d{1,3})\s*章/);
            if (chMatch) {
              const num = Number(chMatch[1]);
              if (num >= 1 && num <= 23) {
                targetHref = `/chapters/ch-${String(num).padStart(2, '0')}`;
                targetLabel = `查看第 ${num} 章`;
              } else if (sectionMap.has(num)) {
                const meta = sectionMap.get(num)!;
                targetHref = `/topics/${meta.leadTopicId}`;
                targetLabel = `第 ${num} 节 ${meta.title}`;
              }
            }
          }

          if (targetHref) {
            return (
              <a
                key={i}
                href={targetHref}
                title={targetLabel}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onNavigate(targetHref!);
                }}
                className="text-[#1F4E5F] underline decoration-[#1F4E5F]/40 underline-offset-4 hover:decoration-[#1F4E5F]"
              >
                <HighlightText text={part} terms={terms} />
              </a>
            );
          }
        }
        return <HighlightText key={i} text={part} terms={terms} />;
      })}
    </>
  );
}

export function TopicPage({
  topicId,
  query = '',
  initialPhase = '',
  regionHint = '',
  onNavigate,
}: TopicPageProps) {
  const { catalog } = useCatalog();
  const { atlas } = useAnatomyAtlas();
  const [selectedPhase, setSelectedPhase] = useState(initialPhase);
  const [activePathwayIdx, setActivePathwayIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState<string>('sec-0');
  const [zoomedFigure, setZoomedFigure] = useState<{
    src: string;
    caption: string;
    legend?: string;
    width: number;
    height: number;
  } | null>(null);
  const zoomDialogRef = useRef<HTMLDialogElement | null>(null);
  const pathwayTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setSelectedPhase(initialPhase);
    setActivePathwayIdx(0);
  }, [topicId, initialPhase]);

  useEffect(() => {
    const dlg = zoomDialogRef.current;
    if (!dlg) return;
    if (zoomedFigure && !dlg.open) {
      dlg.showModal();
    } else if (!zoomedFigure && dlg.open) {
      dlg.close();
    }
  }, [zoomedFigure]);

  const sectionMap = useMemo(() => {
    const map = new Map<number, SectionMeta>();
    if (catalog?.sections) {
      for (const s of catalog.sections) map.set(s.num, s);
    }
    return map;
  }, [catalog]);

  const topicMeta = useMemo(
    () => catalog?.topics.find((t) => t.id === topicId) || null,
    [catalog, topicId]
  );

  const { bundle, error } = useChapterBundle(topicMeta?.ch);

  const topic = useMemo<TopicDetail | null>(() => {
    if (!bundle) return null;
    return bundle.topics.find((t) => t.id === topicId) || null;
  }, [bundle, topicId]);

  const linkedRegion = useMemo<AnatomyRegion | null>(() => {
    if (!atlas) return null;
    const allRegions = [...atlas.regions, ...atlas.brainRegions];
    if (regionHint) {
      const explicit = allRegions.find((r) => r.id === regionHint);
      if (explicit) return explicit;
    }
    const byTopic = allRegions.find(
      (r) =>
        r.diseaseTopics.some((d) => d.id === topicId) ||
        r.evaluationTopics.some((e) => e.id === topicId)
    );
    if (byTopic) return byTopic;
    if (topicMeta) {
      return atlas.regions.find((r) => r.chapterId === topicMeta.ch) || null;
    }
    return null;
  }, [atlas, regionHint, topicId, topicMeta]);

  const relatedTopics = useMemo(() => {
    if (!catalog || !topicMeta) return [];
    const seen = new Set<number>([topicId]);
    const list: Array<{ id: number; title: string }> = [];

    if (linkedRegion) {
      for (const d of [...linkedRegion.evaluationTopics, ...linkedRegion.diseaseTopics]) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          list.push({ id: d.id, title: d.title });
          if (list.length >= 5) return list;
        }
      }
    }
    for (const t of catalog.topics) {
      if (t.ch === topicMeta.ch && !seen.has(t.id)) {
        seen.add(t.id);
        list.push({ id: t.id, title: t.t });
        if (list.length >= 5) break;
      }
    }
    return list;
  }, [catalog, topicMeta, topicId, linkedRegion]);

  const { prevTopic, nextTopic } = useMemo(() => {
    if (!catalog) return { prevTopic: null, nextTopic: null };
    const idx = catalog.topics.findIndex((t) => t.id === topicId);
    if (idx < 0) return { prevTopic: null, nextTopic: null };
    return {
      prevTopic: idx > 0 ? catalog.topics[idx - 1] : null,
      nextTopic: idx + 1 < catalog.topics.length ? catalog.topics[idx + 1] : null,
    };
  }, [catalog, topicId]);

  const terms = useMemo(
    () =>
      query
        .normalize('NFKC')
        .trim()
        .toLowerCase()
        .split(/[\s,，、/]+/)
        .filter(Boolean),
    [query]
  );

  useEffect(() => {
    if (topic) {
      document.title = `${topic.title} · ${topic.discipline} · 申椿诊疗手册`;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [topic]);

  const pathways = topic?.clinicalPathways || [];
  const hasPathways = pathways.length > 0;
  const activePathway = pathways[activePathwayIdx] || pathways[0] || null;
  const showPathwayBlock =
    hasPathways && (selectedPhase === '' || selectedPhase === '治疗' || selectedPhase === '临床路径');

  const visibleSections =
    selectedPhase === '临床路径'
      ? []
      : selectedPhase && topic
      ? topic.sections.filter((s) => s.phases.includes(selectedPhase))
      : topic?.sections || [];

  const sectionsToRender =
    selectedPhase === '临床路径'
      ? []
      : visibleSections.length > 0
      ? visibleSections
      : topic?.sections || [];

  // Reading progress & Scroll Spy for sticky TOC
  useEffect(() => {
    const ids = sectionsToRender.map((_, i) => `sec-${i}`);
    if (showPathwayBlock) ids.push('sec-clinical-pathways');

    const onScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0;
      setProgress(pct);

      if (ids.length > 0) {
        let current = ids[0];
        for (const id of ids) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top <= 120) {
            current = id;
          }
        }
        setActiveSectionId(current);
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [sectionsToRender, showPathwayBlock]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-sm text-[#B91C1C]">
        条目读取失败：{error}
      </main>
    );
  }

  if (!topic) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-sm text-[#6E6E73]">
        {catalog && !topicMeta ? '未找到对应条目。' : '正在载入条目内容…'}
      </main>
    );
  }

  const backAtlasHref = linkedRegion
    ? linkedRegion.views.includes('brain') && !linkedRegion.views.includes('female')
      ? `/?view=brain&region=${encodeURIComponent(linkedRegion.id)}`
      : linkedRegion.id === 'male-repro'
      ? `/?view=male&region=${encodeURIComponent(linkedRegion.id)}`
      : `/?region=${encodeURIComponent(linkedRegion.id)}`
    : '/';

  const handlePathwayTabKey = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (pathways.length <= 1) return;
    const len = pathways.length;
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % len;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + len) % len;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = len - 1;
    else return;
    e.preventDefault();
    setActivePathwayIdx(next);
    pathwayTabRefs.current[next]?.focus();
  };

  return (
    <div className="bg-white text-[#1D1D1F]">
      {/* Thin Top Reading Progress Bar */}
      <div className="fixed top-14 left-0 right-0 h-[2px] z-30 bg-transparent pointer-events-none">
        <div
          className="h-full bg-[#1F4E5F] transition-[width] duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>

      <main className="mx-auto max-w-[1200px] px-5 py-10 sm:px-8 sm:py-14">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-14">
          <article className="min-w-0 max-w-[68ch]">
            {/* Breadcrumb */}
            <nav className="flex flex-wrap items-center gap-2 text-xs text-[#6E6E73]" aria-label="面包屑导航">
              <a
                href="/"
                onClick={(e) => handleLink(e, '/')}
                className="text-[#6E6E73] no-underline hover:text-[#1D1D1F] transition-colors"
              >
                申椿诊疗手册
              </a>
              <span aria-hidden="true">/</span>
              <a
                href={`/chapters/${topic.chapterId}`}
                onClick={(e) => handleLink(e, `/chapters/${topic.chapterId}`)}
                className="text-[#6E6E73] no-underline hover:text-[#1D1D1F] transition-colors"
              >
                第 {topic.chapterNum} 章 {topic.discipline}
              </a>
              <span aria-hidden="true">/</span>
              <a
                href={`/chapters/${topic.chapterId}#sec-${topic.secNum}`}
                onClick={(e) => handleLink(e, `/chapters/${topic.chapterId}#sec-${topic.secNum}`)}
                className="text-[#6E6E73] no-underline hover:text-[#1D1D1F] transition-colors"
              >
                第 {topic.secNum} 节 {topic.secTitle}
              </a>
              {linkedRegion && (
                <>
                  <span aria-hidden="true">/</span>
                  <a
                    href={backAtlasHref}
                    onClick={(e) => handleLink(e, backAtlasHref)}
                    className="font-medium text-[#1F4E5F] no-underline hover:underline underline-offset-4"
                  >
                    {linkedRegion.name}
                  </a>
                </>
              )}
            </nav>

            <h1 className="mt-4 font-editorial text-3xl font-bold tracking-[-0.025em] text-[#1D1D1F] sm:text-[40px] sm:leading-[1.18]">
              {topic.title}
            </h1>

            {(topic.aliases.length > 0 || topic.codes.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#6E6E73]">
                {topic.aliases.length > 0 && (
                  <span>别名：{topic.aliases.slice(0, 8).join('、')}</span>
                )}
                {topic.codes.length > 0 && (
                  <span className="font-mono-tab">ICD-10：{topic.codes.slice(0, 6).join(' / ')}</span>
                )}
              </div>
            )}

            {/* Apple Segmented Clinical Phase Selector */}
            {(topic.sections.length > 1 || hasPathways) && (
              <div className="mt-6 pb-6 border-b border-black/[0.08]">
                <div
                  className="inline-flex flex-wrap gap-1 p-1 rounded-full bg-[#F5F5F7]"
                  role="group"
                  aria-label="条目阅读阶段筛选"
                >
                  {PHASE_OPTIONS.map((opt) => {
                    if (opt.key === '临床路径') {
                      if (!hasPathways) return null;
                    } else if (opt.key && !topic.sections.some((s) => s.phases.includes(opt.key))) {
                      return null;
                    }
                    const active = selectedPhase === opt.key;
                    return (
                      <button
                        key={opt.key || 'all'}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedPhase(opt.key)}
                        className={`px-3.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#1D1D1F] shadow-xs'
                            : 'text-[#515154] hover:text-[#1D1D1F]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Child Topics Directory if Grouping Entry */}
            {topic.children.length > 0 && (
              <div className="mt-7 rounded-2xl bg-[#F5F5F7] p-6">
                <h2 className="m-0 text-xs font-semibold text-[#1F4E5F]">相关分条</h2>
                <ul className="m-0 mt-3 grid gap-2.5 list-none p-0 sm:grid-cols-2">
                  {topic.children.map((ch) => (
                    <li key={ch.id}>
                      <a
                        href={`/topics/${ch.id}`}
                        onClick={(e) => handleLink(e, `/topics/${ch.id}`)}
                        className="inline-flex items-center gap-1 text-sm font-medium text-[#1D1D1F] no-underline hover:text-[#1F4E5F] transition-colors"
                      >
                        <span>{ch.title}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Main Clinical Sections */}
            {sectionsToRender.length > 0 && (
              <div className="med-prose mt-8 space-y-10">
                {sectionsToRender.map((sec, idx) => (
                  <section key={`${sec.heading}-${idx}`} id={`sec-${idx}`} className="scroll-mt-20">
                    {sec.heading && (
                      <h2 className="mt-0 mb-3.5 font-editorial text-[22px] font-bold tracking-[-0.015em] text-[#1D1D1F] border-b border-black/[0.08] pb-2">
                        {sec.heading}
                      </h2>
                    )}
                    {sec.blocks.map((blk, bIdx) => {
                      if (blk.type === 'p') {
                        return (
                          <p key={bIdx}>
                            <RichClinicalText
                              text={blk.text}
                              terms={terms}
                              sectionMap={sectionMap}
                              onNavigate={onNavigate}
                            />
                          </p>
                        );
                      }
                      if (blk.type === 'figure') {
                        return (
                          <figure key={bIdx} className="med-figure">
                            <button
                              type="button"
                              onClick={() =>
                                setZoomedFigure({
                                  src: blk.src,
                                  caption: blk.caption,
                                  legend: blk.legend,
                                  width: blk.width,
                                  height: blk.height,
                                })
                              }
                              aria-label={`放大查看 ${blk.caption}`}
                              className="med-figure-trigger group"
                            >
                              <img
                                src={blk.src}
                                alt={blk.caption}
                                width={blk.width}
                                height={blk.height}
                                loading="lazy"
                                decoding="async"
                              />
                            </button>
                            <figcaption className="med-figure-cap">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-semibold text-[#1D1D1F]">
                                  <HighlightText text={blk.caption} terms={terms} />
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomedFigure({
                                      src: blk.src,
                                      caption: blk.caption,
                                      legend: blk.legend,
                                      width: blk.width,
                                      height: blk.height,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-medium text-[#1F4E5F] hover:underline underline-offset-4 cursor-pointer"
                                >
                                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>查看大图</span>
                                </button>
                              </div>
                              {blk.legend && (
                                <p className="mt-1.5 mb-0 text-xs leading-[1.65] text-[#6E6E73]">
                                  <HighlightText text={blk.legend} terms={terms} />
                                </p>
                              )}
                            </figcaption>
                          </figure>
                        );
                      }
                      if (blk.type === 'ul') {
                        return (
                          <ul key={bIdx}>
                            {blk.items.map((item, k) => (
                              <li key={k}>
                                <RichClinicalText
                                  text={item}
                                  terms={terms}
                                  sectionMap={sectionMap}
                                  onNavigate={onNavigate}
                                />
                              </li>
                            ))}
                          </ul>
                        );
                      }
                      return (
                        <div
                          key={bIdx}
                          className="med-table-wrap"
                          tabIndex={0}
                          role="region"
                          aria-label={sec.heading || '参考表格'}
                        >
                          <table>
                            <caption className="visually-hidden">
                              {topic.title} {sec.heading || '临床参考表'}
                            </caption>
                            {blk.headers.length > 0 && (
                              <thead>
                                <tr>
                                  {blk.headers.map((h, hi) => (
                                    <th key={hi} scope="col">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                            )}
                            <tbody>
                              {blk.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td key={ci}>
                                      <RichClinicalText
                                        text={cell}
                                        terms={terms}
                                        sectionMap={sectionMap}
                                        onNavigate={onNavigate}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {blk.footnotes && blk.footnotes.length > 0 && (
                            <div className="med-table-footnotes">
                              {blk.footnotes.map((fn, fi) => (
                                <p key={fi}>
                                  <RichClinicalText
                                    text={fn}
                                    terms={terms}
                                    sectionMap={sectionMap}
                                    onNavigate={onNavigate}
                                  />
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
            )}

            {/* Embedded 2019 Clinical & Surgical Pathways Panel */}
            {showPathwayBlock && activePathway && (
              <section
                id="sec-clinical-pathways"
                className="mt-12 scroll-mt-20 rounded-[24px] bg-[#F5F5F7] p-6 sm:p-8"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-black/[0.08]">
                  <div>
                    <h2 className="m-0 flex items-center gap-2 font-editorial text-2xl font-bold text-[#1D1D1F]">
                      {activePathway.isSurgical ? (
                        <Scissors className="h-5 w-5 text-[#1F4E5F]" aria-hidden="true" />
                      ) : (
                        <ClipboardList className="h-5 w-5 text-[#1F4E5F]" aria-hidden="true" />
                      )}
                      <span>临床与手术路径参考（2019 年版）</span>
                    </h2>
                    <p className="mt-1.5 mb-0 text-xs text-[#6E6E73]">
                      住院诊疗流程、术前准备、手术操作与医嘱表单参照（国家卫生健康委发布版本）
                    </p>
                  </div>
                </div>

                {pathways.length > 1 && (
                  <div className="med-tablist mt-4" role="tablist" aria-label="选择对应临床路径">
                    {pathways.map((pw, idx) => {
                      const selected = idx === activePathwayIdx;
                      return (
                        <button
                          key={pw.id}
                          ref={(el) => {
                            pathwayTabRefs.current[idx] = el;
                          }}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          tabIndex={selected ? 0 : -1}
                          onClick={() => setActivePathwayIdx(idx)}
                          onKeyDown={(e) => handlePathwayTabKey(e, idx)}
                          className="med-tab font-medium"
                        >
                          {pw.title}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div role="tabpanel" className="mt-6 space-y-6">
                  <div className="rounded-2xl bg-white p-5 shadow-xs space-y-2">
                    <h3 className="m-0 font-editorial text-lg font-bold text-[#1D1D1F]">
                      {activePathway.title}临床路径
                    </h3>
                    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#515154]">
                      <span>专科：{activePathway.specialty}</span>
                      {activePathway.procedure && (
                        <span className="font-medium text-[#1F4E5F]">
                          主要手术或操作：{activePathway.procedure}
                        </span>
                      )}
                      {activePathway.stayDays && (
                        <span className="font-mono-tab">标准住院日：{activePathway.stayDays}</span>
                      )}
                      {activePathway.icd10.length > 0 && (
                        <span className="font-mono-tab text-[#6E6E73]">
                          ICD-10：{activePathway.icd10.slice(0, 4).join(' / ')}
                        </span>
                      )}
                      {activePathway.icd9cm3.length > 0 && (
                        <span className="font-mono-tab text-[#6E6E73]">
                          ICD-9-CM-3：{activePathway.icd9cm3.slice(0, 4).join(' / ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Standardized Workflow Prose */}
                  <div className="med-prose space-y-5">
                    {activePathway.sections.map((pSec, sIdx) => (
                      <div key={`${pSec.heading}-${sIdx}`}>
                        <h4 className="mt-0 mb-2 font-editorial text-base font-bold text-[#1F4E5F]">
                          {pSec.heading}
                        </h4>
                        <div className="space-y-1.5 text-[0.95rem]">
                          {pSec.items.map((it, k) => (
                            <p key={k} className="m-0">
                              <HighlightText text={it} terms={terms} />
                            </p>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Day-by-Day Inpatient Schedule & Orders Table */}
                  {activePathway.schedules.length > 0 && (
                    <div className="space-y-4 pt-2">
                      <h4 className="m-0 flex items-center gap-1.5 font-editorial text-base font-bold text-[#1D1D1F]">
                        <CalendarDays className="h-4 w-4 text-[#1F4E5F]" aria-hidden="true" />
                        <span>住院日程与重点医嘱表单</span>
                      </h4>
                      {activePathway.schedules.map((tbl, ti) => (
                        <div
                          key={ti}
                          className="med-table-wrap med-pathway-schedule !my-3 rounded-xl bg-white px-2"
                          tabIndex={0}
                          role="region"
                          aria-label={`${activePathway.title}住院日程表 ${ti + 1}`}
                        >
                          <table>
                            <caption className="visually-hidden">
                              {activePathway.title}临床路径表单第 {ti + 1} 表
                            </caption>
                            {tbl.headers.length > 0 && (
                              <thead>
                                <tr>
                                  {tbl.headers.map((h, hi) => (
                                    <th key={hi} scope="col">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                            )}
                            <tbody>
                              {tbl.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td key={ci}>
                                      <HighlightText text={cell} terms={terms} />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            <aside className="mt-12 rounded-2xl bg-[#F5F5F7] p-5 text-xs leading-[1.75] text-[#515154]">
              本手册条目仅供医学常识查阅，不作为针对个人的临床诊断或用药处方依据。如遇急症或持续不适，请尽快前往正规医疗机构就诊。
            </aside>

            {/* Unboxed Prev / Next Navigation */}
            <div className="mt-10 grid gap-6 border-t border-black/[0.08] pt-8 sm:grid-cols-2">
              {prevTopic ? (
                <a
                  href={`/topics/${prevTopic.id}`}
                  onClick={(e) => handleLink(e, `/topics/${prevTopic.id}`)}
                  className="group flex flex-col gap-1 no-underline"
                >
                  <span className="inline-flex items-center gap-1 text-xs text-[#6E6E73]">
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> 上一条目
                  </span>
                  <span className="font-editorial text-base font-bold text-[#1D1D1F] group-hover:text-[#1F4E5F] transition-colors">
                    {prevTopic.t}
                  </span>
                </a>
              ) : (
                <div />
              )}

              {nextTopic && (
                <a
                  href={`/topics/${nextTopic.id}`}
                  onClick={(e) => handleLink(e, `/topics/${nextTopic.id}`)}
                  className="group flex flex-col sm:items-end gap-1 sm:text-right no-underline"
                >
                  <span className="inline-flex items-center gap-1 text-xs text-[#6E6E73]">
                    下一条目 <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="font-editorial text-base font-bold text-[#1D1D1F] group-hover:text-[#1F4E5F] transition-colors">
                    {nextTopic.t}
                  </span>
                </a>
              )}
            </div>
          </article>

          {/* Right Sticky Unboxed Hairline Outline + Related Anatomy Region */}
          <aside className="hidden lg:block">
            <div className="sticky top-20 space-y-8 pl-6 border-l border-black/[0.08]">
              <div>
                <div className="mb-1 text-[11.5px] font-mono-tab text-[#6E6E73]">
                  第 {topic.chapterNum} 章 第 {topic.secNum} 节
                </div>
                <h2 className="m-0 mb-3 text-xs font-semibold text-[#1F4E5F]">
                  本条目结构
                </h2>
                <ul className="m-0 list-none space-y-1.5 p-0 text-[13px]">
                  {sectionsToRender.map((sec, idx) => {
                    const id = `sec-${idx}`;
                    const isActive = activeSectionId === id;
                    return (
                      <li key={`${sec.heading}-${idx}`}>
                        <a
                          href={`#${id}`}
                          className={`block py-0.5 no-underline transition-colors ${
                            isActive
                              ? 'font-semibold text-[#1F4E5F]'
                              : 'text-[#515154] hover:text-[#1D1D1F]'
                          }`}
                        >
                          {sec.heading || '概述'}
                        </a>
                      </li>
                    );
                  })}
                  {showPathwayBlock && (
                    <li className="pt-1.5">
                      <a
                        href="#sec-clinical-pathways"
                        className={`block py-0.5 no-underline transition-colors ${
                          activeSectionId === 'sec-clinical-pathways'
                            ? 'font-semibold text-[#1F4E5F]'
                            : 'text-[#515154] hover:text-[#1F4E5F]'
                        }`}
                      >
                        临床与手术路径（{pathways.length}）
                      </a>
                    </li>
                  )}
                </ul>
              </div>

              {linkedRegion && (
                <div className="pt-5 border-t border-black/[0.08]">
                  <h2 className="m-0 mb-2 text-xs font-semibold text-[#6E6E73]">
                    所属身体部位
                  </h2>
                  <a
                    href={backAtlasHref}
                    onClick={(e) => handleLink(e, backAtlasHref)}
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1F4E5F] no-underline hover:underline underline-offset-4"
                  >
                    <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{linkedRegion.name}</span>
                  </a>
                </div>
              )}

              {relatedTopics.length > 0 && (
                <div className="pt-5 border-t border-black/[0.08]">
                  <h2 className="m-0 mb-2.5 text-xs font-semibold text-[#6E6E73]">
                    同部位关联条目
                  </h2>
                  <ul className="m-0 list-none space-y-2 p-0 text-[13px]">
                    {relatedTopics.map((rt) => {
                      const rHref = `/topics/${rt.id}${
                        linkedRegion
                          ? `?region=${encodeURIComponent(linkedRegion.id)}`
                          : ''
                      }`;
                      return (
                        <li key={rt.id}>
                          <a
                            href={rHref}
                            onClick={(e) => handleLink(e, rHref)}
                            className="block text-[#515154] no-underline hover:text-[#1F4E5F] transition-colors"
                          >
                            {rt.title}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Native Modal Lightbox for Clinical Figures */}
        <dialog
          ref={zoomDialogRef}
          aria-labelledby="med-figure-dialog-title"
          onClose={() => setZoomedFigure(null)}
          onClick={(e) => {
            if (e.target === zoomDialogRef.current) setZoomedFigure(null);
          }}
          className="med-figure-dialog"
        >
          {zoomedFigure && (
            <div className="flex max-h-[92vh] flex-col bg-white">
              <div className="flex items-center justify-between gap-4 border-b border-black/[0.08] px-5 py-3.5">
                <h2
                  id="med-figure-dialog-title"
                  className="m-0 font-editorial text-base font-bold text-[#1D1D1F]"
                >
                  {zoomedFigure.caption}
                </h2>
                <button
                  type="button"
                  aria-label="关闭大图查看"
                  onClick={() => setZoomedFigure(null)}
                  className="press-scale med-chip inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] hover:bg-[#EBEBF0] px-3 py-1 text-xs font-medium text-[#1D1D1F] transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>关闭</span>
                </button>
              </div>
              <div className="overflow-auto overscroll-contain bg-white p-5 text-center">
                <img
                  src={zoomedFigure.src}
                  alt={zoomedFigure.caption}
                  width={zoomedFigure.width}
                  height={zoomedFigure.height}
                  className="mx-auto max-h-[74vh] w-auto max-w-full object-contain"
                />
                {zoomedFigure.legend && (
                  <p className="mx-auto mt-4 mb-0 max-w-2xl text-left text-xs leading-[1.7] text-[#515154]">
                    {zoomedFigure.legend}
                  </p>
                )}
              </div>
            </div>
          )}
        </dialog>
      </main>
    </div>
  );
}
