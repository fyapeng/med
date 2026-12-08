import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Search, X } from 'lucide-react';
import { useCatalog, useChapterBundle } from '../hooks/useManualData';
import type { CatalogTopic } from '../types/manual';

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

  const chapterNum = meta?.num ?? bundle?.num ?? Number(chapterId.replace(/\D+/g, '') || 0);
  const chapterTitle = bundle?.title || meta?.title || '载入中…';

  useEffect(() => {
    if (meta || bundle) {
      document.title = `第 ${chapterNum} 章 ${chapterTitle} · 申椿诊疗手册`;
    }
  }, [chapterNum, chapterTitle, meta, bundle]);

  const sectionTitleMap = useMemo(() => {
    const map = new Map<number, string>();
    if (!catalog?.sections) return map;
    for (const s of catalog.sections) {
      map.set(s.num, s.title);
    }
    return map;
  }, [catalog]);

  const groupedTopics = useMemo(() => {
    if (!catalog) return [];
    const q = filterText.trim().toLowerCase();
    const list = catalog.topics
      .filter((t) => t.ch === chapterId)
      .filter(
        (t) =>
          !q ||
          t.t.toLowerCase().includes(q) ||
          t.s.toLowerCase().includes(q) ||
          t.a.some((a) => a.toLowerCase().includes(q)) ||
          `第${t.sec}节`.includes(q)
      );

    const groups: Array<{ secNum: number; secTitle: string; topics: CatalogTopic[] }> = [];
    for (const t of list) {
      const secNum = t.sec || 0;
      const last = groups[groups.length - 1];
      if (!last || last.secNum !== secNum) {
        groups.push({
          secNum,
          secTitle: sectionTitleMap.get(secNum) || t.t,
          topics: [t],
        });
      } else {
        last.topics.push(t);
      }
    }
    return groups;
  }, [catalog, chapterId, filterText, sectionTitleMap]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-sm text-[#B91C1C]">
        加载失败：{error}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1080px] px-5 py-10 sm:px-8 sm:py-14 bg-white text-[#1D1D1F]">
      <div>
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#515154] no-underline hover:text-[#1D1D1F] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>返回诊疗手册首页</span>
        </a>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.08] pb-8">
        <div className="space-y-1.5">
          {chapterNum > 0 && (
            <div className="font-mono-tab text-xs font-semibold text-[#1F4E5F]">
              第 {chapterNum} 章
            </div>
          )}
          <h1 className="m-0 font-editorial text-3xl font-bold tracking-[-0.025em] text-[#1D1D1F] sm:text-[40px]">
            {chapterTitle}
          </h1>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="在本章筛选病名或节号…"
            aria-label="在本章筛选病名或节号"
            className="h-10 w-full rounded-full bg-[#F5F5F7] border border-transparent pl-9 pr-9 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73] focus:bg-white focus:border-[#1F4E5F] focus:outline-none transition-colors"
          />
          {filterText && (
            <button
              type="button"
              aria-label="清空筛选"
              onClick={() => setFilterText('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-10 space-y-12">
        {groupedTopics.length === 0 && catalog ? (
          <div className="py-12 text-center space-y-4">
            <p className="m-0 text-[15px] text-[#6E6E73]">
              本章内没有找到与「{filterText.trim()}」匹配的条目。
            </p>
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="press-scale rounded-full bg-[#F5F5F7] px-4 py-2 text-xs font-medium text-[#1D1D1F] hover:bg-[#EBEBF0] transition-colors cursor-pointer"
            >
              清空筛选词
            </button>
          </div>
        ) : (
          groupedTopics.map((grp) => (
            <section key={grp.secNum} id={grp.secNum ? `sec-${grp.secNum}` : undefined} className="scroll-mt-20">
              {grp.secNum > 0 && (
                <h2 className="m-0 mb-3 text-xs font-semibold text-[#1F4E5F]">
                  第 {grp.secNum} 节 {grp.secTitle}
                </h2>
              )}
              <div className="divide-y divide-black/[0.07] border-t border-b border-black/[0.07]">
                {grp.topics.map((t) => (
                  <a
                    key={t.id}
                    href={`/topics/${t.id}`}
                    onClick={(e) => handleLink(e, `/topics/${t.id}`)}
                    className="group flex items-center justify-between gap-4 py-4 no-underline hover:bg-[#F5F5F7]/75 px-3 -mx-3 rounded-xl transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <h3 className="m-0 font-editorial text-[18px] font-bold text-[#1D1D1F] group-hover:text-[#1F4E5F] transition-colors">
                          {t.t}
                        </h3>
                        {t.pw && t.pw > 0 && (
                          <span className="rounded-full bg-[#1F4E5F]/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-[#1F4E5F]">
                            含临床路径
                          </span>
                        )}
                        {t.a.length > 0 && (
                          <span className="text-xs text-[#6E6E73]">
                            {t.a.slice(0, 3).join('、')}
                          </span>
                        )}
                      </div>
                      {t.s && (
                        <p className="m-0 text-[13.5px] leading-[1.7] text-[#515154] line-clamp-2">{t.s}</p>
                      )}
                    </div>
                    <ChevronRight
                      className="h-4 w-4 text-[#6E6E73] group-hover:text-[#1F4E5F] shrink-0 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </main>
  );
}
