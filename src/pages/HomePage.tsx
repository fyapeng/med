import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, FlaskConical, Search, X } from 'lucide-react';
import { fetchFulltextIndex, useCatalog } from '../hooks/useManualData';
import type { CatalogTopic, FulltextRecord } from '../types/manual';

interface HomePageProps {
  query: string;
  phase: string;
  onUpdateSearch: (q: string, phase: string) => void;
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
  { key: '', label: '全部内容' },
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
  '慢阻肺',
  '带状疱疹',
];

const SYSTEM_GROUPS = [
  {
    title: '内科与临床系统',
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
    title: '急危重症、药理、创伤中毒与特殊问题',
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

export function HomePage({ query, phase, onUpdateSearch, onNavigate }: HomePageProps) {
  const { catalog, error } = useCatalog();
  const [draft, setDraft] = useState(query);
  const [fulltext, setFulltext] = useState<FulltextRecord[] | null>(null);
  const [loadingFulltext, setLoadingFulltext] = useState(false);

  useEffect(() => {
    setDraft(query);
  }, [query]);

  const terms = useMemo(
    () => norm(query).split(/[\s,，、/]+/).filter(Boolean),
    [query]
  );

  // Lazy-load fulltext index once user types a search query
  useEffect(() => {
    if (terms.length === 0 || fulltext || loadingFulltext) return;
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
  }, [terms.length, fulltext, loadingFulltext]);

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

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onUpdateSearch(draft.trim(), phase);
  };

  return (
    <main className="mx-auto max-w-[1160px] px-5 py-12 sm:px-8 sm:py-16">
      {/* Editorial Hero + Search */}
      <section className="border-b border-[var(--med-border)] pb-12">
        <div className="max-w-3xl">
          <h1 className="font-editorial text-4xl font-semibold tracking-tight text-[var(--med-ink)] sm:text-5xl">
            申椿诊疗手册
          </h1>
          <p className="mt-2 font-display-en text-xl italic text-[var(--med-muted)] sm:text-2xl">
            Sencium Medical Manual
          </p>
          <p className="mt-4 text-[1.02rem] leading-[1.85] text-[var(--med-ink-soft)]">
            整理常见疾病的症状体征、检查诊断与常规治疗参考，附常用医学换算与实验室参考值检索。内容供日常医学常识查阅，不替代执业医师面诊与个体化诊疗建议。
          </p>
        </div>

        {/* Unified Self-Check & Disease Search */}
        <form onSubmit={handleSubmit} className="mt-8 max-w-3xl">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--med-muted)]" />
              <input
                type="search"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  onUpdateSearch(e.target.value.trim(), phase);
                }}
                placeholder="输入疾病名称、别名或组合症状（如：房颤、右下腹痛 恶心、K35）"
                aria-label="搜索疾病或症状"
                className="h-12 w-full rounded-lg border border-[var(--med-border-strong)] bg-white pl-10 pr-9 text-[15px] text-[var(--med-ink)] shadow-xs placeholder:text-[var(--med-muted)] focus:border-[var(--med-green)] focus:outline-none"
              />
              {draft && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setDraft('');
                    onUpdateSearch('', phase);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--med-muted)] hover:text-[var(--med-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-12 shrink-0 rounded-lg bg-[var(--med-green)] px-6 text-sm font-medium text-white hover:opacity-92 cursor-pointer"
            >
              检索条目
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {PHASES.map((p) => {
              const active = phase === p.key;
              return (
                <button
                  key={p.key || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateSearch(draft.trim(), p.key)}
                  className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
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

          {!query && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[var(--med-muted)]">
              <span>常用检索：</span>
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setDraft(ex);
                    onUpdateSearch(ex, '');
                  }}
                  className="rounded border border-[var(--med-border)] bg-[var(--med-surface)]/70 px-2.5 py-1 text-xs text-[var(--med-ink-soft)] hover:border-[var(--med-green)] hover:text-[var(--med-green)] cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}
        </form>
      </section>

      {error && (
        <div className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          手册目录加载失败：{error}
        </div>
      )}

      {/* Search Results Panel */}
      {terms.length > 0 && (
        <section className="py-8 border-b border-[var(--med-border)]" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <h2 className="m-0 font-editorial text-xl font-semibold text-[var(--med-ink)]">
              检索结果
            </h2>
            <span className="text-xs text-[var(--med-muted)]">
              {loadingFulltext
                ? '正在匹配症状与正文段落…'
                : `找到 ${results.length} 条相关参考`}
            </span>
          </div>

          {results.length === 0 && !loadingFulltext ? (
            <p className="text-sm text-[var(--med-muted)] py-6">
              未找到完全匹配的条目。可尝试减少组合词数量，或改用常见临床简称（如“房颤”“慢阻肺”）。
            </p>
          ) : (
            <div className="divide-y divide-[var(--med-border)] rounded-lg border border-[var(--med-border)] bg-white">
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
                            {res.topic.a.slice(0, 3).join(' · ')}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[var(--med-teal)]">
                        {res.topic.d}
                        {res.matchedSection ? ` · ${res.matchedSection}` : ''}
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
      )}

      {/* Organ-System Directory */}
      <section id="systems" className="py-12">
        <div className="flex flex-wrap items-baseline justify-between gap-4 mb-8">
          <h2 className="m-0 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
            按临床学科与系统浏览
          </h2>
          <a
            href="/appendices"
            onClick={(e) => handleLink(e, '/appendices')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--med-green)] no-underline hover:underline"
          >
            <FlaskConical className="h-4 w-4" />
            <span>实验室正常参考值与换算表</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        {!catalog ? (
          <div className="text-sm text-[var(--med-muted)]">正在载入目录…</div>
        ) : (
          <div className="space-y-10">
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
                    {items.map((ch) => (
                      <a
                        key={ch.id}
                        href={`/chapters/${ch.id}`}
                        onClick={(e) => handleLink(e, `/chapters/${ch.id}`)}
                        className="group flex items-center justify-between rounded-lg border border-[var(--med-border)] bg-white px-4 py-3.5 no-underline transition-colors hover:border-[var(--med-green)]"
                      >
                        <span className="font-editorial text-[1.02rem] font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                          {ch.title}
                        </span>
                        <ArrowRight className="h-4 w-4 text-[var(--med-muted)] group-hover:text-[var(--med-green)]" />
                      </a>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
