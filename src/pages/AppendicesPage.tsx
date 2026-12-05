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
        ? `${filterText.trim()} · 实验室参考值 · 申椿诊疗手册`
        : `${active.title} · 申椿诊疗手册 · Sencium Medical Manual`;
    }
  }, [active, filterText]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const q = filterText.trim().toLowerCase();
  const terms = useMemo(() => (q ? [q] : []), [q]);

  // When search query is active, search across ALL 12 appendices simultaneously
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
      <main className="mx-auto max-w-4xl px-6 py-16 text-sm text-red-700">
        附录载入失败：{error}
      </main>
    );
  }

  if (!appendices || !active) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16 text-sm text-[var(--med-muted)]">
        正在载入实验室参考值与附录…
      </main>
    );
  }

  const totalMatchingRows = crossAppendixHits.reduce(
    (sum, h) => sum + h.groups.reduce((s, g) => s + g.rows.length, 0),
    0
  );

  return (
    <main className="mx-auto max-w-[1160px] px-5 py-10 sm:px-8 sm:py-12">
      <div>
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>返回诊疗手册首页</span>
        </a>
      </div>

      <div className="mt-4 border-b border-[var(--med-border)] pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="m-0 font-editorial text-3xl font-semibold text-[var(--med-ink)]">
              实验室正常参考值与医学换算
            </h1>
            <p className="mt-2 mb-0 font-display-en text-lg italic text-[var(--med-muted)]">
              Clinical Reference Values &amp; Conversions
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--med-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="跨表检索检验项、药物或单位..."
              aria-label="跨表检索检验项、药物或单位"
              className="h-10 w-full rounded-md border border-[var(--med-border-strong)] bg-white pl-8 pr-8 text-sm focus:border-[var(--med-green)] focus:outline-none"
            />
            {filterText && (
              <button
                type="button"
                aria-label="清空过滤词"
                onClick={() => setFilterText('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--med-muted)] hover:text-[var(--med-ink)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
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
                className={`med-chip rounded-md border px-3 py-1.5 text-xs font-medium no-underline transition-colors ${
                  isCurrent
                    ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                    : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                }`}
              >
                {a.title}
              </a>
            );
          })}
        </div>
      </div>

      {q ? (
        <section className="py-8 space-y-8" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-sm text-[var(--med-ink-soft)]">
              跨全部 12 项附录匹配「<strong>{filterText.trim()}</strong>」：共找到{' '}
              <span className="font-mono-tab font-semibold text-[var(--med-green)]">
                {totalMatchingRows}
              </span>{' '}
              条记录
            </p>
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="med-chip rounded-md border border-[var(--med-border-strong)] bg-white px-3 py-1 text-xs font-medium text-[var(--med-ink-soft)] hover:border-[var(--med-green)] cursor-pointer"
            >
              清空筛选，返回单篇浏览
            </button>
          </div>

          {crossAppendixHits.length === 0 ? (
            <p className="py-8 text-sm text-[var(--med-muted)]">
              未找到匹配检验项目，可尝试改用中文名称或英文简称（如 ALT、TSH、BNP、肌酐、血红蛋白）。
            </p>
          ) : (
            crossAppendixHits.map(({ appendix, groups }) => (
              <div key={appendix.id} className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 border-b border-[var(--med-border)] pb-2">
                  <h2 className="m-0 font-editorial text-xl font-semibold text-[var(--med-ink)]">
                    {appendix.title}
                  </h2>
                  <span className="text-xs text-[var(--med-muted)]">{appendix.group}</span>
                </div>

                {groups.map((grp, gi) => (
                  <div key={`${appendix.id}-${grp.name}-${gi}`}>
                    {grp.name && (
                      <h3 className="m-0 mb-2 font-editorial text-base font-semibold text-[var(--med-green)]">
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
                                  className={ci > 0 ? 'font-mono-tab text-[0.86rem]' : ''}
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
        <section className="py-8">
          <div className="mb-6">
            <h2 className="m-0 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
              {active.title}
            </h2>
            {active.intro.map((p, i) => (
              <p key={i} className="mt-2 mb-0 max-w-3xl text-sm leading-[1.75] text-[var(--med-ink-soft)]">
                {p}
              </p>
            ))}
          </div>

          <div className="space-y-8">
            {active.groups.map((grp, gi) => (
              <div key={`${grp.name}-${gi}`}>
                {grp.name && (
                  <h3 className="m-0 mb-2 font-editorial text-lg font-semibold text-[var(--med-green)]">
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
                            <td key={ci} className={ci > 0 ? 'font-mono-tab text-[0.86rem]' : ''}>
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
            <div className="mt-8 rounded-lg border border-[var(--med-border)] bg-[var(--med-surface)]/55 p-4 text-xs leading-[1.75] text-[var(--med-muted)] space-y-1">
              {active.notes.map((n, i) => (
                <p key={i} className="m-0">
                  {n}
                </p>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
