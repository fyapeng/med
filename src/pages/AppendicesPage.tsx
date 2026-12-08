import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { useAppendices } from '../hooks/useManualData';
import { HighlightText } from './HomePage';

interface AppendicesPageProps {
  selectedId?: number;
  initialQuery?: string;
  onNavigate: (to: string) => void;
}

export function AppendicesPage({
  selectedId,
  initialQuery = '',
  onNavigate,
}: AppendicesPageProps) {
  const { appendices, error } = useAppendices();
  const [filterText, setFilterText] = useState(initialQuery);

  useEffect(() => {
    setFilterText(initialQuery);
  }, [initialQuery]);

  const active = useMemo(() => {
    if (!appendices || appendices.length === 0) return null;
    if (selectedId) {
      return appendices.find((a) => a.id === selectedId) || appendices[0];
    }
    return appendices.find((a) => a.id === 21) || appendices[0];
  }, [appendices, selectedId]);

  useEffect(() => {
    if (active) {
      document.title = filterText.trim()
        ? `${filterText.trim()} · 申椿诊疗手册`
        : `${active.title} · 申椿诊疗手册`;
    }
  }, [active, filterText]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const q = filterText.trim().toLowerCase();
  const terms = useMemo(() => (q ? [q] : []), [q]);

  const crossAppendixHits = useMemo(() => {
    if (!appendices || !q) return [];
    return appendices
      .map((app) => {
        const matchedGroups = app.groups
          .map((grp) => {
            const rows = grp.rows.filter(
              (r) =>
                r.some((c) => c.toLowerCase().includes(q)) ||
                grp.name.toLowerCase().includes(q)
            );
            return rows.length > 0 ? { ...grp, rows } : null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
        if (matchedGroups.length === 0) return null;
        return { appendix: app, groups: matchedGroups };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [appendices, q]);

  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-sm text-[#B91C1C]">
        附录载入失败：{error}
      </main>
    );
  }

  if (!appendices || !active) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-sm text-[#6E6E73]">
        正在载入实验室参考值与附录…
      </main>
    );
  }

  const totalMatchingRows = crossAppendixHits.reduce(
    (sum, h) => sum + h.groups.reduce((s, g) => s + g.rows.length, 0),
    0
  );

  return (
    <main className="mx-auto max-w-[1240px] px-5 py-10 sm:px-8 sm:py-14 bg-white text-[#1D1D1F]">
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

      <div className="mt-5 border-b border-black/[0.08] pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="m-0 font-display-en text-[18px] italic text-[#1F4E5F]">
              Clinical Reference Values &amp; Conversions
            </p>
            <h1 className="m-0 font-editorial text-3xl font-bold tracking-[-0.025em] text-[#1D1D1F] sm:text-[38px]">
              实验室正常参考值与医学换算
            </h1>
          </div>

          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="跨表检索检验项、药物或单位…"
              aria-label="跨表检索检验项、药物或单位"
              className="h-10 w-full rounded-full bg-[#F5F5F7] border border-transparent pl-9 pr-9 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73] focus:bg-white focus:border-[#1F4E5F] focus:outline-none transition-colors"
            />
            {filterText && (
              <button
                type="button"
                aria-label="清空过滤词"
                onClick={() => setFilterText('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile single-row scrollable selector */}
        <div className="mt-6 flex lg:hidden gap-1.5 overflow-x-auto pb-1 [scroll-snap-type:x_proximity]">
          {appendices.map((a) => {
            const isCurrent = !q && a.id === active.id;
            return (
              <a
                key={a.id}
                href={`/appendices/${a.id}`}
                onClick={(e) => {
                  if (q) setFilterText('');
                  handleLink(e, `/appendices/${a.id}`);
                }}
                className={`med-chip shrink-0 snap-start rounded-full px-3.5 py-1.5 text-xs font-medium no-underline transition-colors ${
                  isCurrent
                    ? 'bg-[#1D1D1F] text-white'
                    : 'bg-[#F5F5F7] text-[#515154]'
                }`}
              >
                {a.title}
              </a>
            );
          })}
        </div>
      </div>

      {/* Desktop Dual-Rail: Left Sticky Index + Right Booktabs Tables */}
      <div className="pt-8 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12 lg:items-start">
        <aside className="hidden lg:block sticky top-20 pr-4 border-r border-black/[0.08]">
          <div className="text-xs font-semibold text-[#6E6E73] mb-3 px-2">
            全部 12 项附录
          </div>
          <nav aria-label="实验室附录目录" className="space-y-0.5">
            {appendices.map((a) => {
              const isCurrent = !q && a.id === active.id;
              return (
                <a
                  key={a.id}
                  href={`/appendices/${a.id}`}
                  onClick={(e) => {
                    if (q) setFilterText('');
                    handleLink(e, `/appendices/${a.id}`);
                  }}
                  className={`block rounded-xl px-3 py-2 text-[13px] leading-snug no-underline transition-colors ${
                    isCurrent
                      ? 'bg-[#F5F5F7] font-semibold text-[#1F4E5F]'
                      : 'text-[#515154] hover:bg-[#F5F5F7]/70 hover:text-[#1D1D1F]'
                  }`}
                >
                  {a.title}
                </a>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0">
          {q ? (
            <section className="space-y-8" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="m-0 text-sm text-[#515154]">
                  跨全部 12 项附录匹配「<strong className="text-[#1D1D1F]">{filterText.trim()}</strong>」：共找到{' '}
                  <span className="font-mono-tab font-semibold text-[#1F4E5F]">
                    {totalMatchingRows}
                  </span>{' '}
                  条记录
                </p>
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  className="press-scale med-chip rounded-full bg-[#F5F5F7] px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-[#EBEBF0] transition-colors cursor-pointer"
                >
                  清空筛选，返回单篇浏览
                </button>
              </div>

              {crossAppendixHits.length === 0 ? (
                <div className="py-12 space-y-4">
                  <p className="m-0 text-sm text-[#6E6E73]">
                    未找到匹配检验项目，可尝试改用中文名称或英文简称（如 ALT、TSH、BNP、肌酐、血红蛋白）。
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilterText('')}
                    className="press-scale rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-medium text-white hover:bg-[#333336] transition-colors cursor-pointer"
                  >
                    清空搜索词
                  </button>
                </div>
              ) : (
                crossAppendixHits.map(({ appendix, groups }) => (
                  <div key={appendix.id} className="space-y-5">
                    <div className="flex items-baseline justify-between gap-2 border-b border-black/[0.08] pb-2.5">
                      <h2 className="m-0 font-editorial text-xl font-bold text-[#1D1D1F]">
                        {appendix.title}
                      </h2>
                      <span className="text-xs text-[#6E6E73]">{appendix.group}</span>
                    </div>

                    {groups.map((grp, gi) => (
                      <div key={`${appendix.id}-${grp.name}-${gi}`}>
                        {grp.name && (
                          <h3 className="m-0 mb-2 font-editorial text-base font-bold text-[#1F4E5F]">
                            <HighlightText text={grp.name} terms={terms} />
                          </h3>
                        )}
                        <div
                          className="med-table-wrap !my-0"
                          tabIndex={0}
                          role="region"
                          aria-label={grp.name || appendix.title}
                        >
                          <table>
                            <caption className="visually-hidden">
                              {appendix.title} {grp.name}
                            </caption>
                            {appendix.columns.length > 0 && (
                              <thead>
                                <tr>
                                  {appendix.columns.map((col, ci) => (
                                    <th key={ci} scope="col">
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                            )}
                            <tbody>
                              {grp.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td
                                      key={ci}
                                      className={ci > 0 ? 'font-mono-tab text-[0.86rem]' : 'font-medium text-[#1D1D1F]'}
                                    >
                                      <HighlightText text={cell} terms={terms} />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </section>
          ) : (
            <section>
              <div className="mb-8">
                <h2 className="m-0 font-editorial text-2xl sm:text-[28px] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                  {active.title}
                </h2>
                {active.intro.map((p, i) => (
                  <p key={i} className="mt-2.5 mb-0 max-w-3xl text-sm leading-[1.78] text-[#515154]">
                    {p}
                  </p>
                ))}
              </div>

              <div className="space-y-10">
                {active.groups.map((grp, gi) => (
                  <div key={`${grp.name}-${gi}`}>
                    {grp.name && (
                      <h3 className="m-0 mb-2.5 font-editorial text-lg font-bold text-[#1F4E5F]">
                        {grp.name}
                      </h3>
                    )}
                    <div
                      className="med-table-wrap"
                      tabIndex={0}
                      role="region"
                      aria-label={grp.name || active.title}
                    >
                      <table>
                        <caption className="visually-hidden">
                          {active.title} {grp.name}
                        </caption>
                        {active.columns.length > 0 && (
                          <thead>
                            <tr>
                              {active.columns.map((col, ci) => (
                                <th key={ci} scope="col">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                        )}
                        <tbody>
                          {grp.rows.map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  className={ci > 0 ? 'font-mono-tab text-[0.86rem]' : 'font-medium text-[#1D1D1F]'}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>

              {active.notes.length > 0 && (
                <div className="mt-10 rounded-2xl bg-[#F5F5F7] p-5 text-xs leading-[1.78] text-[#515154] space-y-1.5">
                  {active.notes.map((n, i) => (
                    <p key={i} className="m-0">
                      {n}
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
