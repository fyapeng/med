import { useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { useCatalog, useChapterBundle } from '../hooks/useManualData';

interface ChapterPageProps {
  chapterId: string;
  onNavigate: (to: string) => void;
}

export function ChapterPage({ chapterId, onNavigate }: ChapterPageProps) {
  const { catalog } = useCatalog();
  const { bundle, error } = useChapterBundle(chapterId);
  const [filterText, setFilterText] = useState('');

  const meta = useMemo(
    () => catalog?.chapters.find((c) => c.id === chapterId) || null,
    [catalog, chapterId]
  );

  const chapterTopicsMeta = useMemo(() => {
    if (!catalog) return [];
    const q = filterText.trim().toLowerCase();
    return catalog.topics
      .filter((t) => t.ch === chapterId)
      .filter((t) => !q || t.t.toLowerCase().includes(q) || t.s.toLowerCase().includes(q) || t.a.some((a) => a.toLowerCase().includes(q)));
  }, [catalog, chapterId, filterText]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-sm text-red-700">
        加载失败：{error}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1040px] px-5 py-10 sm:px-8 sm:py-14">
      <div>
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回诊疗手册首页</span>
        </a>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--med-border)] pb-8">
        <div>
          <h1 className="m-0 font-editorial text-3xl font-semibold text-[var(--med-ink)] sm:text-4xl">
            {bundle?.title || meta?.title || '载入中…'}
          </h1>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--med-muted)]" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="在本章筛选病名..."
            aria-label="在本章筛选病名"
            className="h-9 w-full rounded-md border border-[var(--med-border-strong)] bg-white pl-8 pr-3 text-sm focus:border-[var(--med-green)] focus:outline-none"
          />
        </div>
      </div>

      <div className="divide-y divide-[var(--med-border)]">
        {chapterTopicsMeta.map((t) => (
          <a
            key={t.id}
            href={`/topics/${t.id}`}
            onClick={(e) => handleLink(e, `/topics/${t.id}`)}
            className="group block py-4 no-underline hover:bg-[var(--med-surface)]/45 px-2 -mx-2 rounded transition-colors"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 font-editorial text-lg font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                {t.t}
              </h2>
              {t.a.length > 0 && (
                <span className="text-xs text-[var(--med-muted)]">{t.a.slice(0, 3).join(' · ')}</span>
              )}
            </div>
            {t.s && (
              <p className="mt-1 mb-0 text-sm leading-[1.7] text-[var(--med-ink-soft)]">{t.s}</p>
            )}
          </a>
        ))}
      </div>
    </main>
  );
}
