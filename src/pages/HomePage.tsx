import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import { AnatomyExplorer } from '../components/AnatomyExplorer';
import {
  fetchFulltextIndex,
  useAnatomyAtlas,
  useCatalog,
} from '../hooks/useManualData';
import type { AnatomyView, CatalogTopic, FulltextRecord } from '../types/manual';

interface HomePageProps {
  query: string;
  phase: string;
  anatomyView: AnatomyView;
  anatomyRegion: string;
  onUpdateSearch: (q: string, phase: string) => void;
  onUpdateExplorer: (regionId: string, view?: AnatomyView) => void;
  onNavigate: (to: string) => void;
}

interface SearchResult {
  topic: CatalogTopic;
  score: number;
  matchedSection?: string;
  snippet: string;
  matchType: 'title' | 'alias' | 'symptom';
}

const PHASES = [
  { key: '', label: '全部阶段' },
  { key: '症状体征', label: '症状与体征' },
  { key: '检查诊断', label: '检查与诊断' },
  { key: '治疗', label: '治疗与处理' },
  { key: '病因与预后', label: '病因与预后' },
];

const QUICK_EXAMPLES = [
  '阑尾炎',
  '房颤',
  '右下腹痛 恶心',
  '甲状腺功能亢进',
  '带状疱疹',
];

const SYMPTOM_GUIDE_GROUPS: Array<{
  title: string;
  items: Array<{ label: string; topicTitle?: string; query?: string }>;
}> = [
  {
    title: '全身与急症表现',
    items: [
      { label: '不明原因发热', topicTitle: '不明原因发热' },
      { label: '休克与低血压', topicTitle: '休克' },
      { label: '贫血与乏力', topicTitle: '贫血的评价' },
      { label: '水肿与体液潴留', topicTitle: '水肿' },
      { label: '黄疸（皮肤巩膜黄染）', topicTitle: '黄疸' },
      { label: '全身过敏反应', topicTitle: '全身过敏反应' },
    ],
  },
  {
    title: '疼痛部位快查',
    items: [
      { label: '头痛与偏头痛', topicTitle: '头痛' },
      { label: '胸痛胸闷', topicTitle: '胸痛' },
      { label: '急性腹痛', topicTitle: '急性腹痛' },
      { label: '慢性与再发性腹痛', topicTitle: '慢性和再发性腹痛' },
      { label: '颈、腰背痛', topicTitle: '颈、背痛' },
      { label: '单发或多关节痛', topicTitle: '关节疾病患者的检查方法' },
    ],
  },
  {
    title: '呼吸、循环与消化',
    items: [
      { label: '咳嗽与咳痰', topicTitle: '咳嗽' },
      { label: '呼吸困难与气促', topicTitle: '呼吸困难' },
      { label: '心悸与心律不齐', topicTitle: '心悸' },
      { label: '吞咽困难与烧心', topicTitle: '吞咽困难' },
      { label: '恶心与呕吐', topicTitle: '恶心和呕吐' },
      { label: '腹泻或便秘', topicTitle: '腹泻' },
    ],
  },
  {
    title: '感官、泌尿与神经精神',
    items: [
      { label: '眩晕与平衡障碍', topicTitle: '平衡异常感和眩晕' },
      { label: '急性视力下降', topicTitle: '急性视力下降' },
      { label: '血尿与排尿不适', topicTitle: '单纯性血尿' },
      { label: '皮肤瘙痒与皮疹', topicTitle: '皮疹描述' },
      { label: '失眠与睡眠异常', topicTitle: '失眠与日间睡眠增多' },
      { label: '盆腔疼痛与经期异常', topicTitle: '盆腔疼痛' },
    ],
  },
];

const SYSTEM_GROUPS = [
  {
    title: '内科与临床主要系统',
    nums: [1, 2, 3, 4, 8, 9, 10, 11, 14, 15, 17],
  },
  {
    title: '五官、皮肤与神经精神',
    nums: [5, 6, 7, 12, 13],
  },
  {
    title: '妇产、儿科与老年医学',
    nums: [18, 19, 20],
  },
  {
    title: '急危重症、药理与创伤',
    nums: [16, 21, 22, 23],
  },
];

function norm(s: string): string {
  return s.normalize('NFKC').trim().toLowerCase();
}

function makeSnippet(text: string, terms: string[]): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!terms.length) return clean.slice(0, 140) + (clean.length > 140 ? '…' : '');
  const low = clean.toLowerCase();
  const idxs = terms.map((t) => low.indexOf(t)).filter((i) => i >= 0);
  const start = idxs.length ? Math.max(0, Math.min(...idxs) - 28) : 0;
  const sub = clean.slice(start, start + 145);
  return (start > 0 ? '…' : '') + sub + (start + 145 < clean.length ? '…' : '');
}

export function HighlightText({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean);
  if (!escaped.length) return <>{text}</>;
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(re);
  return (
    <>
      {parts.map((p, i) =>
        terms.some((t) => p.toLowerCase() === t.toLowerCase()) ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>
      )}
    </>
  );
}

export function HomePage({
  query,
  phase,
  anatomyView,
  anatomyRegion,
  onUpdateSearch,
  onUpdateExplorer,
  onNavigate,
}: HomePageProps) {
  const { catalog, error } = useCatalog();
  const { atlas } = useAnatomyAtlas();
  const [draft, setDraft] = useState(query);
  const [labQueryDraft, setLabQueryDraft] = useState('');
  const [labTabIdx, setLabTabIdx] = useState(0);
  const [fulltext, setFulltext] = useState<FulltextRecord[] | null>(null);
  const [loadingFulltext, setLoadingFulltext] = useState(false);
  const labTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setDraft(query);
  }, [query]);

  const terms = useMemo(
    () => norm(query).split(/[\s,，、/]+/).filter(Boolean),
    [query]
  );

  useEffect(() => {
    if (terms.length === 0 || fulltext) return;
    let alive = true;
    setLoadingFulltext(true);
    fetchFulltextIndex()
      .then((data) => {
        if (alive) {
          setFulltext(data);
          setLoadingFulltext(false);
        }
      })
      .catch(() => {
        if (alive) setLoadingFulltext(false);
      });
    return () => {
      alive = false;
    };
  }, [terms.length, fulltext]);

  const topicIdByTitle = useMemo(() => {
    const map = new Map<string, number>();
    if (!catalog) return map;
    for (const t of catalog.topics) {
      const existing = map.get(t.t);
      if (existing === undefined || (t.ch !== 'ch-19' && catalog.topics.find((x) => x.id === existing)?.ch === 'ch-19')) {
        map.set(t.t, t.id);
      }
    }
    return map;
  }, [catalog]);

  const chapterSamples = useMemo(() => {
    const map = new Map<string, CatalogTopic[]>();
    if (!catalog) return map;
    for (const t of catalog.topics) {
      const list = map.get(t.ch) || [];
      if (list.length < 4 && !t.t.endsWith('的诊治') && !t.t.endsWith('检查方法')) {
        list.push(t);
        map.set(t.ch, list);
      }
    }
    return map;
  }, [catalog]);

  const results = useMemo<SearchResult[]>(() => {
    if (!catalog || terms.length === 0) return [];
    const byId = new Map<number, CatalogTopic>(catalog.topics.map((t) => [t.id, t]));
    const out = new Map<number, SearchResult>();

    for (const t of catalog.topics) {
      if (phase && !t.p.includes(phase)) continue;
      const tLow = norm(t.t);
      const aLows = t.a.map(norm);
      const cLows = t.c.map(norm);
      const hLows = t.h.map(norm);
      const combined = [tLow, ...aLows, ...cLows, ...hLows, norm(t.s)].join(' ');

      const exactTitle = terms.length === 1 && tLow === terms[0];
      const exactAlias = terms.length === 1 && aLows.some((a) => a === terms[0]);
      const exactCode = terms.length === 1 && cLows.some((c) => c === terms[0]);
      const allInTitle = terms.every((term) => tLow.includes(term));
      const allInMeta = terms.every((term) => combined.includes(term));

      if (!allInMeta) continue;
      let score = 10;
      let matchType: SearchResult['matchType'] = 'title';
      if (exactTitle) score = 1000;
      else if (exactAlias || exactCode) {
        score = 920;
        matchType = 'alias';
      } else if (allInTitle) score = 700 - Math.min(tLow.length, 50);
      else if (terms.every((term) => [tLow, ...aLows].join(' ').includes(term))) {
        score = 520;
        matchType = 'alias';
      } else {
        score = 260;
        matchType = 'symptom';
      }

      out.set(t.id, {
        topic: t,
        score,
        snippet: t.s || t.d,
        matchType,
      });
    }

    if (fulltext) {
      for (const rec of fulltext) {
        const topic = byId.get(rec.id);
        if (!topic) continue;
        if (phase && !topic.p.includes(phase)) continue;

        const titleLow = norm(rec.t);
        let bestSecScore = 0;
        let bestHeading = '';
        let bestText = '';

        for (const [secHead, secPhases, secBody] of rec.s) {
          if (phase && !secPhases.includes(phase)) continue;
          const fullSec = norm(`${rec.t} ${secHead} ${secBody}`);
          if (terms.every((term) => fullSec.includes(term))) {
            const bodyLow = norm(secBody);
            const allInBody = terms.every((term) => bodyLow.includes(term));
            const sScore = allInBody ? 380 : 210;
            if (sScore > bestSecScore) {
              bestSecScore = sScore;
              bestHeading = secHead;
              bestText = secBody;
            }
          }
        }

        if (bestSecScore === 0 && terms.length > 1) {
          const joinedAll = norm(titleLow + ' ' + rec.s.map((x) => x[2]).join(' '));
          if (terms.every((term) => joinedAll.includes(term))) {
            bestSecScore = 150;
            bestHeading = rec.s[0]?.[0] || '';
            bestText = rec.s.find((x) => terms.some((t) => norm(x[2]).includes(t)))?.[2] || topic.s;
          }
        }

        if (bestSecScore > 0) {
          const prev = out.get(rec.id);
          if (!prev) {
            out.set(rec.id, {
              topic,
              score: bestSecScore,
              matchedSection: bestHeading,
              snippet: makeSnippet(bestText, terms),
              matchType: 'symptom',
            });
          } else if (bestHeading && !prev.matchedSection) {
            prev.matchedSection = bestHeading;
            if (prev.matchType === 'symptom') {
              prev.snippet = makeSnippet(bestText, terms);
            }
          }
        }
      }
    }

    return Array.from(out.values())
      .sort((a, b) => b.score - a.score || a.topic.id - b.topic.id)
      .slice(0, 60);
  }, [catalog, fulltext, terms, phase]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onUpdateSearch(draft.trim(), phase);
  };

  const handleLabSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = labQueryDraft.trim();
    onNavigate(q ? `/appendices?q=${encodeURIComponent(q)}` : '/appendices');
  };

  const runProgrammaticSearch = (q: string) => {
    setDraft(q);
    onUpdateSearch(q, '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLabTabKey = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (!atlas?.labPreview.length) return;
    const len = atlas.labPreview.length;
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % len;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + len) % len;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = len - 1;
    else return;
    e.preventDefault();
    setLabTabIdx(next);
    labTabRefs.current[next]?.focus();
  };

  const activeLabGroup = atlas?.labPreview[labTabIdx] || atlas?.labPreview[0] || null;

  return (
    <div className="bg-white text-[#1D1D1F]">
      {/* BAND 1: Clinical Command Masthead & Search (Pure White) */}
      <section className="bg-white pt-12 pb-10 sm:pt-16 sm:pb-14">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 space-y-8">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)] lg:items-end">
            <div>
              <p className="m-0 mb-2 font-display-en text-[18px] italic text-[#1F4E5F]">
                Sencium Medical Manual
              </p>
              <h1 className="m-0 font-editorial text-3xl font-bold tracking-[-0.025em] text-[#1D1D1F] sm:text-[42px] sm:leading-[1.14]">
                申椿诊疗手册
              </h1>
              <p className="mt-3 mb-0 text-[15px] leading-[1.78] text-[#515154] max-w-xl">
                收录常见疾病的表现、检查、治疗与临床路径，可查化验参考值。内容仅作医学常识参考，不替代执业医师面诊。
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1 rounded-2xl bg-[#F5F5F7] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#1F4E5F] transition-colors">
                  <Search
                    className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E6E73]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      onUpdateSearch(e.target.value.trim(), phase);
                    }}
                    placeholder="输入疾病名、临床简称或组合症状（如：房颤、右下腹痛 恶心）…"
                    aria-label="搜索疾病或症状"
                    className="h-12 w-full rounded-2xl bg-transparent pl-11 pr-10 text-[14.5px] text-[#1D1D1F] placeholder:text-[#6E6E73] focus:outline-none"
                  />
                  {draft && (
                    <button
                      type="button"
                      aria-label="清空搜索"
                      onClick={() => {
                        setDraft('');
                        onUpdateSearch('', phase);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="press-scale med-chip h-12 shrink-0 justify-center rounded-full bg-[#1D1D1F] px-6 text-[13.5px] font-medium text-white hover:bg-[#333336] transition-colors cursor-pointer"
                >
                  检索条目
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Apple Segmented Phase Filter */}
                <div
                  className="inline-flex flex-wrap items-center gap-0.5 p-1 rounded-full bg-[#F5F5F7]"
                  role="group"
                  aria-label="临床阶段筛选"
                >
                  {PHASES.map((p) => {
                    const active = phase === p.key;
                    return (
                      <button
                        key={p.key || 'all'}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateSearch(draft.trim(), p.key)}
                        className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#1D1D1F] shadow-xs'
                            : 'text-[#515154] hover:text-[#1D1D1F]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!query && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-xs text-[#6E6E73]">
                  <span>常见检索：</span>
                  {QUICK_EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => runProgrammaticSearch(ex)}
                      className="bg-transparent border-0 p-0 text-xs font-medium text-[#1F4E5F] hover:text-[#163A47] hover:underline underline-offset-4 cursor-pointer"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              )}
            </form>
          </div>

          {error && (
            <div className="rounded-2xl bg-[#FEF2F2] p-4 text-sm text-[#7F1D1D]">
              手册目录载入失败：{error}
            </div>
          )}
        </div>
      </section>

      {/* Search Results Mode */}
      {terms.length > 0 ? (
        <section className="mx-auto max-w-[1280px] px-5 sm:px-8 pb-20 space-y-6" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-4">
            <div className="flex items-baseline gap-3">
              <h2 className="m-0 font-editorial text-2xl font-bold text-[#1D1D1F]">
                检索结果
              </h2>
              <span className="font-mono-tab text-xs text-[#6E6E73]">
                {loadingFulltext
                  ? '正在匹配症状与正文段落…'
                  : `找到 ${results.length} 条相关参考`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setDraft('');
                onUpdateSearch('', '');
              }}
              className="press-scale med-chip rounded-full bg-[#F5F5F7] px-4 py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-[#EBEBF0] transition-colors cursor-pointer"
            >
              清空检索，返回部位导览
            </button>
          </div>

          {results.length === 0 && !loadingFulltext ? (
            <div className="py-12 space-y-4">
              <p className="m-0 text-[15px] text-[#515154]">
                未找到与当前关键词匹配的条目。你可以减少组合词、改搜常见简称，或直接返回部位导览点选排查。
              </p>
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  onUpdateSearch('', '');
                }}
                className="press-scale rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-medium text-white hover:bg-[#333336] transition-colors cursor-pointer"
              >
                返回部位导览
              </button>
            </div>
          ) : (
            <div className="divide-y divide-black/[0.07] border-b border-black/[0.07]">
              {results.map((res) => {
                const url = `/topics/${res.topic.id}${
                  query || phase
                    ? `?q=${encodeURIComponent(query)}${phase ? `&phase=${encodeURIComponent(phase)}` : ''}`
                    : ''
                }`;
                return (
                  <a
                    key={res.topic.id}
                    href={url}
                    onClick={(e) => handleLink(e, url)}
                    className="group block py-5 px-3 -mx-3 rounded-xl no-underline hover:bg-[#F5F5F7]/75 transition-colors"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <h3 className="m-0 font-editorial text-[19px] font-bold text-[#1D1D1F] group-hover:text-[#1F4E5F] transition-colors">
                          <HighlightText text={res.topic.t} terms={terms} />
                        </h3>
                        {res.topic.a.length > 0 && (
                          <span className="text-xs text-[#6E6E73]">
                            {res.topic.a.slice(0, 3).join('、')}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#1F4E5F]">
                        <span className="font-mono-tab">
                          第 {Number(res.topic.ch.slice(3))} 章 第 {res.topic.sec} 节
                        </span>
                        <span>{res.topic.d}</span>
                        {res.topic.pw ? (
                          <span className="rounded-full bg-[#1F4E5F]/[0.08] px-2 py-0.5 text-[11px] font-medium">
                            含临床路径
                          </span>
                        ) : null}
                        {res.matchedSection && (
                          <span className="text-[#6E6E73]">{res.matchedSection}</span>
                        )}
                      </div>
                    </div>
                    {res.snippet && (
                      <p className="mt-1.5 mb-0 text-[14px] leading-[1.72] text-[#515154]">
                        <HighlightText text={res.snippet} terms={terms} />
                      </p>
                    )}
                  </a>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* BAND 2: Interactive Anatomy Explorer Workbench (#F5F5F7) */}
          <section className="bg-[#F5F5F7] py-14 sm:py-20">
            <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
              {atlas ? (
                <AnatomyExplorer
                  atlas={atlas}
                  view={anatomyView}
                  regionId={anatomyRegion}
                  onSelectRegion={onUpdateExplorer}
                  onRunGlobalSearch={runProgrammaticSearch}
                  onNavigate={onNavigate}
                />
              ) : (
                <div className="py-20 text-center text-sm text-[#6E6E73]">
                  正在载入身体部位导览…
                </div>
              )}
            </div>
          </section>

          {/* BAND 3: Unboxed 4-Column Symptom Triage Directory (#FFFFFF) */}
          <section id="symptoms" className="bg-white py-16 sm:py-24 scroll-mt-16">
            <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
              <div className="mb-10 max-w-2xl space-y-2">
                <h2 className="m-0 font-editorial text-[28px] sm:text-[34px] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                  常见主诉导引
                </h2>
                <p className="m-0 text-[15px] text-[#515154]">
                  按首发不适或疼痛部位直达病因梳理与鉴别要点。
                </p>
              </div>

              <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
                {SYMPTOM_GUIDE_GROUPS.map((grp) => (
                  <div key={grp.title} className="space-y-3">
                    <h3 className="m-0 text-[13px] font-semibold text-[#1F4E5F] border-b border-black/[0.08] pb-2.5">
                      {grp.title}
                    </h3>
                    <ul className="m-0 list-none p-0 divide-y divide-black/[0.05]">
                      {grp.items.map((item) => {
                        const tid = item.topicTitle
                          ? topicIdByTitle.get(item.topicTitle)
                          : undefined;
                        const href = tid
                          ? `/topics/${tid}`
                          : `/?q=${encodeURIComponent(item.query || item.label)}`;
                        return (
                          <li key={item.label}>
                            <a
                              href={href}
                              onClick={(e) => handleLink(e, href)}
                              className="group flex items-center justify-between py-2.5 text-[14px] text-[#1D1D1F] no-underline hover:text-[#1F4E5F] transition-colors"
                            >
                              <span>{item.label}</span>
                              <ChevronRight
                                className="h-3.5 w-3.5 text-[#6E6E73] opacity-0 group-hover:opacity-100 group-hover:text-[#1F4E5F] transition-opacity"
                                aria-hidden="true"
                              />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* BAND 4: Clinical Laboratory Reference Workbench (#F5F5F7) */}
          {atlas && activeLabGroup && (
            <section className="bg-[#F5F5F7] py-16 sm:py-24">
              <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
                <div className="rounded-[24px] bg-white shadow-[0_2px_20px_rgba(0,0,0,0.04)] p-6 sm:p-10">
                  <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
                    <div className="space-y-1.5">
                      <h2 className="m-0 font-editorial text-[26px] sm:text-[32px] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                        化验参考值速查
                      </h2>
                      <p className="m-0 text-[14px] text-[#515154]">
                        常规检验参考区间与国际单位对照（具体阈值请以就诊医院检验科报告单为准）。
                      </p>
                    </div>

                    <form onSubmit={handleLabSearchSubmit} className="flex w-full sm:w-auto gap-2">
                      <div className="relative flex-1 sm:w-64">
                        <Search
                          className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={labQueryDraft}
                          onChange={(e) => setLabQueryDraft(e.target.value)}
                          placeholder="搜化验项（如：血红蛋白、TSH）…"
                          aria-label="在全部化验参考值中检索"
                          className="h-9 w-full rounded-full bg-[#F5F5F7] border border-transparent pl-9 pr-3.5 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:bg-white focus:border-[#1F4E5F] focus:outline-none transition-colors"
                        />
                      </div>
                      <button
                        type="submit"
                        className="press-scale med-chip h-9 rounded-full bg-[#1D1D1F] px-4 text-xs font-medium text-white hover:bg-[#333336] transition-colors cursor-pointer"
                      >
                        检索全表
                      </button>
                    </form>
                  </div>

                  <div
                    className="med-tablist mt-2"
                    role="tablist"
                    aria-label="常见化验分类"
                  >
                    {atlas.labPreview.map((cat, idx) => {
                      const selected = idx === labTabIdx;
                      return (
                        <button
                          key={cat.category}
                          ref={(el) => {
                            labTabRefs.current[idx] = el;
                          }}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          tabIndex={selected ? 0 : -1}
                          onClick={() => setLabTabIdx(idx)}
                          onKeyDown={(e) => handleLabTabKey(e, idx)}
                          className="med-tab font-medium"
                        >
                          {cat.category}
                        </button>
                      );
                    })}
                  </div>

                  <div role="tabpanel" className="mt-5">
                    <div
                      className="med-table-wrap !my-0"
                      tabIndex={0}
                      role="region"
                      aria-label={`${activeLabGroup.category}正常参考值`}
                    >
                      <table>
                        <caption className="visually-hidden">
                          {activeLabGroup.category}常见项目参考区间与国际单位对照
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">检测项目</th>
                            <th scope="col">标本</th>
                            <th scope="col">常规单位</th>
                            <th scope="col">SI 单位</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeLabGroup.items.map((item) => (
                            <tr key={item.name}>
                              <td className="font-medium text-[#1D1D1F]">{item.name}</td>
                              <td className="text-[#6E6E73]">{item.specimen}</td>
                              <td className="font-mono-tab text-[0.86rem]">{item.conventional}</td>
                              <td className="font-mono-tab text-[0.86rem] text-[#6E6E73]">
                                {item.si}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <span className="text-[#6E6E73]">
                        完整收录血液、尿液、脑脊液、大便、医学换算与常用药物名称对照共 12 项附录。
                      </span>
                      <a
                        href={`/appendices?q=${encodeURIComponent(activeLabGroup.query)}`}
                        onClick={(e) =>
                          handleLink(e, `/appendices?q=${encodeURIComponent(activeLabGroup.query)}`)
                        }
                        className="inline-flex items-center gap-0.5 font-semibold text-[#1F4E5F] no-underline hover:text-[#163A47]"
                      >
                        <span>进入化验参考值与换算全表</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* BAND 5: 23 Organ-System Hairline Directory (#FFFFFF) */}
          <section id="systems" className="bg-white py-16 sm:py-24 scroll-mt-16">
            <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-12">
                <div className="space-y-1.5">
                  <h2 className="m-0 font-editorial text-[28px] sm:text-[34px] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                    临床分科目录
                  </h2>
                  <p className="m-0 text-[15px] text-[#515154]">
                    按二十三个器官系统与医学学科浏览全书条目。
                  </p>
                </div>
                <a
                  href="/appendices"
                  onClick={(e) => handleLink(e, '/appendices')}
                  className="inline-flex items-center gap-0.5 text-[14px] font-semibold text-[#1F4E5F] no-underline hover:text-[#163A47]"
                >
                  <span>查看实验室参考值与换算表</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>

              {!catalog ? (
                <div className="text-sm text-[#6E6E73]">正在载入目录…</div>
              ) : (
                <div className="space-y-14">
                  {SYSTEM_GROUPS.map((grp) => {
                    const items = grp.nums
                      .map((n) => catalog.chapters.find((c) => c.num === n))
                      .filter((x): x is NonNullable<typeof x> => Boolean(x));
                    return (
                      <div key={grp.title} className="space-y-5">
                        <h3 className="m-0 text-[13px] font-semibold text-[#6E6E73]">
                          {grp.title}
                        </h3>
                        <div className="grid gap-x-10 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                          {items.map((ch) => {
                            const samples = chapterSamples.get(ch.id) || [];
                            return (
                              <div
                                key={ch.id}
                                className="group border-t border-black/[0.08] py-5 space-y-2.5"
                              >
                                <a
                                  href={`/chapters/${ch.id}`}
                                  onClick={(e) => handleLink(e, `/chapters/${ch.id}`)}
                                  className="flex items-baseline justify-between gap-3 no-underline"
                                >
                                  <span className="font-editorial text-[19px] font-bold text-[#1D1D1F] group-hover:text-[#1F4E5F] transition-colors">
                                    第 {ch.num} 章 {ch.title}
                                  </span>
                                  <span className="font-mono-tab shrink-0 text-xs text-[#6E6E73]">
                                    {ch.count} 篇
                                  </span>
                                </a>

                                {samples.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#515154]">
                                    {samples.slice(0, 3).map((s) => (
                                      <a
                                        key={s.id}
                                        href={`/topics/${s.id}`}
                                        onClick={(e) => handleLink(e, `/topics/${s.id}`)}
                                        className="text-[#515154] no-underline hover:text-[#1F4E5F] hover:underline underline-offset-4 transition-colors"
                                      >
                                        {s.t}
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
