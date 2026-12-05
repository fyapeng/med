import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  ClipboardList,
  FlaskConical,
  Scissors,
  Search,
  X,
} from 'lucide-react';
import { AnatomyExplorer } from '../components/AnatomyExplorer';
import {
  fetchFulltextIndex,
  useAnatomyAtlas,
  useCatalog,
  usePathwaysCatalog,
} from '../hooks/useManualData';
import type { AnatomyView, CatalogTopic, FulltextRecord, PathwayCatalogItem } from '../types/manual';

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
    title: '急危重症、药理、创伤与特殊医学',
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
  const { catalog: pathwaysCatalog } = usePathwaysCatalog();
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

  // Lazy-load fulltext index once user enters a search query (do not put loadingFulltext in deps!)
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

  // Lookup adult Merck topic IDs cleanly by exact title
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

  // Representative 3 topics per chapter for upgraded directory cards
  const chapterSamples = useMemo(() => {
    const map = new Map<string, CatalogTopic[]>();
    if (!catalog) return map;
    for (const t of catalog.topics) {
      const list = map.get(t.ch) || [];
      // Skip generic "…的诊治" overview first entries if there are concrete diseases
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

    // Pass 1: Title, aliases, codes, section headings match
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

    // Pass 2: Deep full-text section & symptom matching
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

        // Cross-section multi-symptom fallback on topic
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

  const pathwayMatches = useMemo<PathwayCatalogItem[]>(() => {
    if (!pathwaysCatalog || terms.length === 0) return [];
    const scored: Array<{ pw: PathwayCatalogItem; score: number }> = [];
    for (const pw of pathwaysCatalog.pathways) {
      const hay = norm(
        [pw.t, pw.sp, pw.pr, ...pw.c10, ...pw.c9, ...pw.rt.map((r) => r.title), pw.s].join(' ')
      );
      if (!terms.every((t) => hay.includes(t))) continue;
      let sc = 10;
      const tLow = norm(pw.t);
      if (terms.length === 1 && tLow === terms[0]) sc = 100;
      else if (terms.every((t) => tLow.includes(t))) sc = 60;
      else if (terms.every((t) => norm(pw.pr).includes(t))) sc = 45;
      scored.push({ pw, score: sc });
    }
    return scored
      .sort((a, b) => b.score - a.score || a.pw.id - b.pw.id)
      .slice(0, 8)
      .map((x) => x.pw);
  }, [pathwaysCatalog, terms]);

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
    <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8 sm:py-10 space-y-12">
      {/* Compact Masthead & Unified Clinical Search */}
      <section className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)] lg:items-end border-b border-[var(--med-border)] pb-7">
        <div>
          <h1 className="m-0 font-editorial text-3xl font-semibold tracking-tight text-[var(--med-ink)] sm:text-4xl">
            申椿诊疗手册
          </h1>
          <p className="mt-1 mb-0 font-display-en text-lg italic text-[var(--med-muted)] sm:text-xl">
            Sencium Medical Manual
          </p>
          <p className="mt-2.5 mb-0 text-sm leading-[1.75] text-[var(--med-ink-soft)] max-w-xl">
            涵盖各器官系统常见疾病表现、检查诊断与常规治疗参考，支持按身体部位点选排查与实验室正常值检索；内容供日常医学常识参考，不替代执业医师面诊。
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--med-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  onUpdateSearch(e.target.value.trim(), phase);
                }}
                placeholder="输入疾病名、简称或组合症状（如：房颤、右下腹痛 恶心）"
                aria-label="搜索疾病或症状"
                className="h-11 w-full rounded-lg border border-[var(--med-border-strong)] bg-white pl-10 pr-9 text-sm text-[var(--med-ink)] shadow-xs placeholder:text-[var(--med-muted)] focus:border-[var(--med-green)] focus:outline-none"
              />
              {draft && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setDraft('');
                    onUpdateSearch('', phase);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--med-muted)] hover:text-[var(--med-ink)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="med-chip h-11 shrink-0 justify-center rounded-lg bg-[var(--med-green)] px-5 text-sm font-medium text-white hover:opacity-92 cursor-pointer"
            >
              检索条目
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="临床阶段筛选">
              {PHASES.map((p) => {
                const active = phase === p.key;
                return (
                  <button
                    key={p.key || 'all'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSearch(draft.trim(), p.key)}
                    className={`med-chip rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                        : 'border-[var(--med-border)] bg-white text-[var(--med-muted)] hover:border-[var(--med-border-strong)] hover:text-[var(--med-ink)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!query && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--med-muted)]">
              <span>常用检索：</span>
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => runProgrammaticSearch(ex)}
                  className="med-chip rounded border border-[var(--med-border)] bg-white/85 px-2.5 py-0.5 text-xs text-[var(--med-ink-soft)] hover:border-[var(--med-green)] hover:text-[var(--med-green)] cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}
        </form>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          手册目录加载失败：{error}
        </div>
      )}

      {/* Search Results Mode */}
      {terms.length > 0 ? (
        <section className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h2 className="m-0 font-editorial text-xl font-semibold text-[var(--med-ink)]">
                检索结果
              </h2>
              <span className="text-xs text-[var(--med-muted)]">
                {loadingFulltext
                  ? '正在匹配症状与正文段落…'
                  : `找到 ${results.length} 条诊疗条目${pathwayMatches.length ? `与 ${pathwayMatches.length} 项临床路径` : ''}`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setDraft('');
                onUpdateSearch('', '');
              }}
              className="med-chip rounded-md border border-[var(--med-border-strong)] bg-white px-3 py-1 text-xs font-medium text-[var(--med-ink-soft)] hover:border-[var(--med-green)] hover:text-[var(--med-green)] cursor-pointer"
            >
              清空检索，返回部位导览
            </button>
          </div>

          {pathwayMatches.length > 0 && (
            <div className="rounded-xl border border-[var(--med-border)] bg-[var(--med-surface)]/45 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-[var(--med-green)]">
                  <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>匹配的临床与手术路径</span>
                </h3>
                <a
                  href={`/pathways?q=${encodeURIComponent(query)}`}
                  onClick={(e) => handleLink(e, `/pathways?q=${encodeURIComponent(query)}`)}
                  className="text-xs text-[var(--med-green)] no-underline hover:underline"
                >
                  在路径库查看 →
                </a>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {pathwayMatches.map((pw) => (
                  <a
                    key={pw.id}
                    href={`/pathways/${pw.id}`}
                    onClick={(e) => handleLink(e, `/pathways/${pw.id}`)}
                    className="group flex flex-col justify-between rounded-lg border border-[var(--med-border)] bg-white p-3 no-underline hover:border-[var(--med-green)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-editorial text-sm font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                        <HighlightText text={pw.t} terms={terms} />
                      </span>
                      {pw.sg && (
                        <Scissors className="h-3.5 w-3.5 shrink-0 text-[var(--med-green)]" aria-hidden="true" />
                      )}
                    </div>
                    <span className="mt-1.5 text-[11px] text-[var(--med-muted)]">
                      {pw.sp}
                      {pw.pr ? ` · ${pw.pr}` : pw.st ? ` · ${pw.st}` : ''}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {results.length === 0 && pathwayMatches.length === 0 && !loadingFulltext ? (
            <div className="rounded-xl border border-[var(--med-border)] bg-white p-8 text-sm text-[var(--med-muted)]">
              <p className="m-0">
                未找到与当前关键词完全匹配的条目。可尝试减少组合词数量、核对常见临床简称，或改用下方的身体部位导览。
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--med-border)] rounded-xl border border-[var(--med-border)] bg-white">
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
                    className="group block px-5 py-4 no-underline hover:bg-[var(--med-surface)]/55 transition-colors"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <h3 className="m-0 font-editorial text-lg font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                          <HighlightText text={res.topic.t} terms={terms} />
                        </h3>
                        {res.topic.a.length > 0 && (
                          <span className="text-xs text-[var(--med-muted)]">
                            {res.topic.a.slice(0, 3).join('、')}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[var(--med-teal)]">
                        {res.topic.d}
                        {res.matchedSection ? ` / ${res.matchedSection}` : ''}
                      </span>
                    </div>
                    {res.snippet && (
                      <p className="mt-1.5 mb-0 text-sm leading-[1.7] text-[var(--med-ink-soft)]">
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
          {/* SECTION 1: Interactive Human Anatomical Explorer */}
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
            <section className="rounded-xl border border-[var(--med-border)] bg-[var(--med-plate)] p-12 text-center text-sm text-[var(--med-muted)]">
              正在载入身体部位导览…
            </section>
          )}

          {/* SECTION 2: Common Chief-Complaint & Symptom Triage Matrix */}
          <section id="symptoms" className="scroll-mt-20">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-5">
              <div>
                <h2 className="m-0 flex items-center gap-2 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
                  <Activity className="h-5 w-5 text-[var(--med-green)]" aria-hidden="true" />
                  <span>常见主诉导引</span>
                </h2>
                <p className="mt-1 mb-0 text-sm text-[var(--med-muted)]">
                  按首发不适或疼痛部位直达病因梳理与鉴别要点
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SYMPTOM_GUIDE_GROUPS.map((grp) => (
                <div
                  key={grp.title}
                  className="rounded-xl border border-[var(--med-border)] bg-white p-4 flex flex-col justify-between"
                >
                  <div>
                    <h3 className="m-0 mb-3 text-sm font-semibold text-[var(--med-green)] border-b border-[var(--med-border)] pb-2">
                      {grp.title}
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.items.map((item) => {
                        const tid = item.topicTitle
                          ? topicIdByTitle.get(item.topicTitle)
                          : undefined;
                        const href = tid
                          ? `/topics/${tid}`
                          : `/?q=${encodeURIComponent(item.query || item.label)}`;
                        return (
                          <a
                            key={item.label}
                            href={href}
                            onClick={(e) => handleLink(e, href)}
                            className="med-chip rounded-md border border-[var(--med-border)] bg-[var(--med-paper)] px-2.5 py-1 text-xs text-[var(--med-ink-soft)] no-underline hover:border-[var(--med-green)] hover:text-[var(--med-green)]"
                          >
                            {item.label}
                          </a>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 3: Clinical Laboratory Reference Preview Widget */}
          {atlas && activeLabGroup && (
            <section className="rounded-xl border border-[var(--med-border)] bg-white p-5 sm:p-7">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--med-border)] pb-4">
                <div>
                  <h2 className="m-0 flex items-center gap-2 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
                    <FlaskConical className="h-5 w-5 text-[var(--med-green)]" aria-hidden="true" />
                    <span>化验参考值速查</span>
                  </h2>
                  <p className="mt-1 mb-0 text-sm text-[var(--med-muted)]">
                    常规检验参考区间与医学单位对照（不同医疗机构检验试剂与仪器标准可能存在差异）
                  </p>
                </div>

                <form onSubmit={handleLabSearchSubmit} className="flex w-full sm:w-auto gap-2">
                  <div className="relative flex-1 sm:w-60">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--med-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={labQueryDraft}
                      onChange={(e) => setLabQueryDraft(e.target.value)}
                      placeholder="搜化验项（如：血红蛋白、TSH）"
                      aria-label="在全部化验参考值中检索"
                      className="h-9 w-full rounded-md border border-[var(--med-border-strong)] bg-[var(--med-paper)] pl-8 pr-3 text-xs text-[var(--med-ink)] focus:border-[var(--med-green)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="med-chip h-9 rounded-md border border-[var(--med-green)] bg-[var(--med-green)] px-3.5 text-xs font-medium text-white hover:opacity-92 cursor-pointer"
                  >
                    检索附录
                  </button>
                </form>
              </div>

              <div
                className="med-tablist mt-4"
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

              <div role="tabpanel" className="mt-4">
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
                          <td className="font-medium text-[var(--med-ink)]">{item.name}</td>
                          <td className="text-[var(--med-muted)]">{item.specimen}</td>
                          <td className="font-mono-tab text-[0.86rem]">{item.conventional}</td>
                          <td className="font-mono-tab text-[0.86rem] text-[var(--med-muted)]">
                            {item.si}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--med-muted)]">
                    完整收录血液、尿液、脑脊液、大便、医学单位换算与常用药物名称对照共 12 项附录。
                  </span>
                  <a
                    href={`/appendices?q=${encodeURIComponent(activeLabGroup.query)}`}
                    onClick={(e) =>
                      handleLink(e, `/appendices?q=${encodeURIComponent(activeLabGroup.query)}`)
                    }
                    className="inline-flex items-center gap-1 font-medium text-[var(--med-green)] no-underline hover:underline"
                  >
                    <span>进入实验室参考值与换算全表</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </section>
          )}

          {/* SECTION 3.5: NHC 2019 Clinical & Surgical Pathways Highlight */}
          {pathwaysCatalog && (
            <section className="rounded-xl border border-[var(--med-border)] bg-white p-5 sm:p-7">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--med-border)] pb-4">
                <div>
                  <h2 className="m-0 flex items-center gap-2 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
                    <ClipboardList className="h-5 w-5 text-[var(--med-green)]" aria-hidden="true" />
                    <span>临床与手术路径</span>
                  </h2>
                  <p className="mt-1 mb-0 text-sm text-[var(--med-muted)]">
                    对照国家卫生健康委发布的常见病种住院与手术路径，快速查看术前评估、手术日流程、住院医嘱与出院标准
                  </p>
                </div>
                <a
                  href="/pathways"
                  onClick={(e) => handleLink(e, '/pathways')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--med-green)] no-underline hover:underline"
                >
                  <span>进入临床与手术路径库</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {pathwaysCatalog.specialties.slice(0, 8).map((sp) => (
                  <a
                    key={sp.name}
                    href={`/pathways?specialty=${encodeURIComponent(sp.name)}`}
                    onClick={(e) =>
                      handleLink(e, `/pathways?specialty=${encodeURIComponent(sp.name)}`)
                    }
                    className="group flex items-center justify-between rounded-lg border border-[var(--med-border)] bg-[var(--med-paper)] px-4 py-3 no-underline transition-colors hover:border-[var(--med-green)]"
                  >
                    <div>
                      <span className="block font-editorial text-sm font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                        {sp.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[var(--med-muted)]">
                        含 {sp.surgicalCount} 项手术与操作路径
                      </span>
                    </div>
                    <span className="font-mono-tab shrink-0 rounded bg-white px-2 py-0.5 text-[11px] text-[var(--med-muted)]">
                      {sp.count} 项
                    </span>
                  </a>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[var(--med-muted)]">常见手术与住院示例：</span>
                {[2149, 2195, 2073, 2131, 2061, 2248].map((sampleId) => {
                  const pw = pathwaysCatalog.pathways.find((x) => x.id === sampleId);
                  if (!pw) return null;
                  return (
                    <a
                      key={pw.id}
                      href={`/pathways/${pw.id}`}
                      onClick={(e) => handleLink(e, `/pathways/${pw.id}`)}
                      className="med-chip inline-flex items-center gap-1 rounded border border-[var(--med-border)] bg-white px-2.5 py-0.5 text-xs text-[var(--med-ink-soft)] no-underline hover:border-[var(--med-green)] hover:text-[var(--med-green)]"
                    >
                      <Scissors className="h-3 w-3 text-[var(--med-green)]" aria-hidden="true" />
                      <span>{pw.t}</span>
                    </a>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 4: Upgraded 23 Organ-System Directory */}
          <section id="systems" className="scroll-mt-20">
            <div className="flex flex-wrap items-baseline justify-between gap-4 mb-6">
              <div>
                <h2 className="m-0 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
                  临床分科目录
                </h2>
                <p className="mt-1 mb-0 text-sm text-[var(--med-muted)]">
                  按二十三个器官系统与医学学科浏览全书条目
                </p>
              </div>
              <a
                href="/appendices"
                onClick={(e) => handleLink(e, '/appendices')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--med-green)] no-underline hover:underline"
              >
                <FlaskConical className="h-4 w-4" aria-hidden="true" />
                <span>查看实验室参考值与换算表</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>

            {!catalog ? (
              <div className="text-sm text-[var(--med-muted)]">正在载入目录…</div>
            ) : (
              <div className="space-y-9">
                {SYSTEM_GROUPS.map((grp) => {
                  const items = grp.nums
                    .map((n) => catalog.chapters.find((c) => c.num === n))
                    .filter((x): x is NonNullable<typeof x> => Boolean(x));
                  return (
                    <div key={grp.title}>
                      <h3 className="m-0 mb-4 text-sm font-semibold text-[var(--med-muted)] border-b border-[var(--med-border)] pb-2">
                        {grp.title}
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {items.map((ch) => {
                          const samples = chapterSamples.get(ch.id) || [];
                          return (
                            <div
                              key={ch.id}
                              className="group flex flex-col justify-between rounded-xl border border-[var(--med-border)] bg-white p-4 transition-colors hover:border-[var(--med-green)]"
                            >
                              <div>
                                <a
                                  href={`/chapters/${ch.id}`}
                                  onClick={(e) => handleLink(e, `/chapters/${ch.id}`)}
                                  className="flex items-center justify-between gap-2 no-underline"
                                >
                                  <span className="font-editorial text-[1.06rem] font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                                    {ch.title}
                                  </span>
                                  <span className="font-mono-tab shrink-0 rounded bg-[var(--med-surface)] px-2 py-0.5 text-[11px] text-[var(--med-muted)]">
                                    {ch.count} 篇
                                  </span>
                                </a>

                                {samples.length > 0 && (
                                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                                    {samples.slice(0, 3).map((s) => (
                                      <a
                                        key={s.id}
                                        href={`/topics/${s.id}`}
                                        onClick={(e) => handleLink(e, `/topics/${s.id}`)}
                                        className="rounded border border-[var(--med-border)] bg-[var(--med-paper)] px-2 py-0.5 text-[11.5px] text-[var(--med-ink-soft)] no-underline hover:border-[var(--med-green)] hover:text-[var(--med-green)]"
                                      >
                                        {s.t}
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
