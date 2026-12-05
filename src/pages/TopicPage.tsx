import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useCatalog, useChapterBundle } from '../hooks/useManualData';
import type { TopicDetail } from '../types/manual';
import { HighlightText } from './HomePage';

interface TopicPageProps {
  topicId: number;
  query?: string;
  initialPhase?: string;
  onNavigate: (to: string) => void;
}

const PHASE_OPTIONS = [
  { key: '', label: '全部章节' },
  { key: '症状体征', label: '症状与体征' },
  { key: '检查诊断', label: '检查与诊断' },
  { key: '治疗', label: '治疗与处理' },
  { key: '病因与预后', label: '病因与预后' },
];

export function TopicPage({ topicId, query = '', initialPhase = '', onNavigate }: TopicPageProps) {
  const { catalog } = useCatalog();
  const [selectedPhase, setSelectedPhase] = useState(initialPhase);

  useEffect(() => {
    setSelectedPhase(initialPhase);
  }, [topicId, initialPhase]);

  const topicMeta = useMemo(
    () => catalog?.topics.find((t) => t.id === topicId) || null,
    [catalog, topicId]
  );

  const { bundle, error } = useChapterBundle(topicMeta?.ch);

  const topic = useMemo<TopicDetail | null>(() => {
    if (!bundle) return null;
    return bundle.topics.find((t) => t.id === topicId) || null;
  }, [bundle, topicId]);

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
      document.title = `${topic.title} · 申椿诊疗手册 · Sencium Medical Manual`;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [topic]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-sm text-red-700">
        条目读取失败：{error}
      </main>
    );
  }

  if (!topic) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-sm text-[var(--med-muted)]">
        {catalog && !topicMeta ? '未找到对应条目。' : '正在载入条目内容…'}
      </main>
    );
  }

  const visibleSections = selectedPhase
    ? topic.sections.filter((s) => s.phases.includes(selectedPhase))
    : topic.sections;

  const sectionsToRender = visibleSections.length > 0 ? visibleSections : topic.sections;

  return (
    <main className="mx-auto max-w-[1160px] px-5 py-10 sm:px-8 sm:py-12">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_220px] lg:gap-12">
        <article className="min-w-0">
          {/* Breadcrumb */}
          <nav className="flex flex-wrap items-center gap-2 text-xs text-[var(--med-muted)]" aria-label="面包屑导航">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              申椿诊疗手册
            </a>
            <span>/</span>
            <a
              href={`/chapters/${topic.chapterId}`}
              onClick={(e) => handleLink(e, `/chapters/${topic.chapterId}`)}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              {topic.discipline}
            </a>
          </nav>

          <h1 className="mt-3 font-editorial text-3xl font-semibold text-[var(--med-ink)] sm:text-4xl">
            {topic.title}
          </h1>

          {(topic.aliases.length > 0 || topic.codes.length > 0) && (
            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--med-muted)]">
              {topic.aliases.length > 0 && (
                <span>别名 / 简称：{topic.aliases.join('、')}</span>
              )}
              {topic.codes.length > 0 && (
                <span className="font-mono-tab">ICD-10：{topic.codes.slice(0, 6).join(' / ')}</span>
              )}
            </div>
          )}

          {/* Clinical phase selector */}
          {topic.sections.length > 1 && (
            <div className="mt-6 flex flex-wrap gap-2 border-b border-[var(--med-border)] pb-5">
              {PHASE_OPTIONS.map((opt) => {
                if (opt.key && !topic.sections.some((s) => s.phases.includes(opt.key))) {
                  return null;
                }
                const active = selectedPhase === opt.key;
                return (
                  <button
                    key={opt.key || 'all'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedPhase(opt.key)}
                    className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                        : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Child topics if grouping entry */}
          {topic.children.length > 0 && (
            <div className="mt-6 rounded-lg border border-[var(--med-border)] bg-[var(--med-surface)]/55 p-5">
              <h2 className="m-0 text-sm font-semibold text-[var(--med-green)]">相关分条</h2>
              <ul className="m-0 mt-3 grid gap-2 list-none p-0 sm:grid-cols-2">
                {topic.children.map((ch) => (
                  <li key={ch.id}>
                    <a
                      href={`/topics/${ch.id}`}
                      onClick={(e) => handleLink(e, `/topics/${ch.id}`)}
                      className="text-sm font-medium text-[var(--med-ink)] no-underline hover:text-[var(--med-green)] hover:underline"
                    >
                      {ch.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Sections */}
          <div className="med-prose mt-8 space-y-8">
            {sectionsToRender.map((sec, idx) => (
              <section key={`${sec.heading}-${idx}`} id={`sec-${idx}`} className="scroll-mt-20">
                {sec.heading && (
                  <h2 className="mt-0 mb-3 font-editorial text-xl font-semibold text-[var(--med-ink)] border-b border-[var(--med-border)] pb-1.5">
                    {sec.heading}
                  </h2>
                )}
                {sec.blocks.map((blk, bIdx) => {
                  if (blk.type === 'p') {
                    return (
                      <p key={bIdx}>
                        <HighlightText text={blk.text} terms={terms} />
                      </p>
                    );
                  }
                  if (blk.type === 'ul') {
                    return (
                      <ul key={bIdx}>
                        {blk.items.map((item, k) => (
                          <li key={k}>
                            <HighlightText text={item} terms={terms} />
                          </li>
                        ))}
                      </ul>
                    );
                  }
                  return (
                    <div key={bIdx} className="med-table-wrap" tabIndex={0} role="region" aria-label={sec.heading || '参考表格'}>
                      <table>
                        {blk.headers.length > 0 && (
                          <thead>
                            <tr>
                              {blk.headers.map((h, hi) => (
                                <th key={hi}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                        )}
                        <tbody>
                          {blk.rows.map((row, ri) => (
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
                  );
                })}
              </section>
            ))}
          </div>

          <aside className="mt-10 rounded-lg border border-[var(--med-border)] bg-[var(--med-surface)]/55 p-4 text-xs leading-[1.7] text-[var(--med-muted)]">
            本手册整理《默克诊疗手册》临床参考条目，仅用于医学常识查阅与健康知识梳理，不构成针对个人的临床诊断、用药或治疗方案。如遇急症或持续不适，请及时前往正规医疗机构就诊。
          </aside>

          {/* Prev / Next Navigation */}
          <div className="mt-8 grid gap-4 border-t border-[var(--med-border)] pt-6 sm:grid-cols-2">
            {prevTopic ? (
              <a
                href={`/topics/${prevTopic.id}`}
                onClick={(e) => handleLink(e, `/topics/${prevTopic.id}`)}
                className="group flex flex-col gap-1 rounded-lg border border-[var(--med-border)] bg-white p-4 no-underline hover:border-[var(--med-green)]"
              >
                <span className="inline-flex items-center gap-1 text-xs text-[var(--med-muted)]">
                  <ArrowLeft className="h-3 w-3" /> 上一条目
                </span>
                <span className="font-editorial text-sm font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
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
                className="group flex flex-col items-end gap-1 rounded-lg border border-[var(--med-border)] bg-white p-4 text-right no-underline hover:border-[var(--med-green)]"
              >
                <span className="inline-flex items-center gap-1 text-xs text-[var(--med-muted)]">
                  下一条目 <ArrowRight className="h-3 w-3" />
                </span>
                <span className="font-editorial text-sm font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                  {nextTopic.t}
                </span>
              </a>
            )}
          </div>
        </article>

        {/* Right sticky TOC */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 rounded-lg border border-[var(--med-border)] bg-white p-4">
            <h2 className="m-0 mb-3 text-xs font-semibold text-[var(--med-muted)]">本条目结构</h2>
            <ul className="m-0 list-none space-y-2 p-0 text-xs">
              {sectionsToRender.map((sec, idx) => (
                <li key={`${sec.heading}-${idx}`}>
                  <a
                    href={`#sec-${idx}`}
                    className="block text-[var(--med-ink-soft)] no-underline hover:text-[var(--med-green)]"
                  >
                    {sec.heading || '概述'}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
