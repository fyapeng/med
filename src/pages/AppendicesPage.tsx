import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { useAppendices } from '../hooks/useManualData';

interface AppendicesPageProps {
  selectedId?: number;
  onNavigate: (to: string) => void;
}

export function AppendicesPage({ selectedId, onNavigate }: AppendicesPageProps) {
  const { appendices, error } = useAppendices();
  const [filterText, setFilterText] = useState('');

  const active = useMemo(() => {
    if (!appendices || appendices.length === 0) return null;
    if (selectedId) {
      return appendices.find((a) => a.id === selectedId) || appendices[0];
    }
    return appendices.find((a) => a.id === 21) || appendices[0];
  }, [appendices, selectedId]);

  useEffect(() => {
    if (active) {
      document.title = `${active.title} · 申椿诊疗手册 · Sencium Medical Manual`;
    }
  }, [active]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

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

  const q = filterText.trim().toLowerCase();

  return (
    <main className="mx-auto max-w-[1160px] px-5 py-10 sm:px-8 sm:py-12">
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

      <div className="mt-4 border-b border-[var(--med-border)] pb-8">
        <h1 className="m-0 font-editorial text-3xl font-semibold text-[var(--med-ink)]">
          实验室正常参考值与医学换算
        </h1>
        <p className="mt-2 font-display-en text-lg italic text-[var(--med-muted)]">
          Clinical Reference Values &amp; Conversions
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          {appendices.map((a) => {
            const isCurrent = a.id === active.id;
            return (
              <a
                key={a.id}
                href={`/appendices/${a.id}`}
                onClick={(e) => handleLink(e, `/appendices/${a.id}`)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium no-underline transition-colors ${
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

      <section className="py-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="m-0 font-editorial text-2xl font-semibold text-[var(--med-ink)]">
              {active.title}
            </h2>
            {active.intro.map((p, i) => (
              <p key={i} className="mt-2 mb-0 max-w-3xl text-sm leading-[1.75] text-[var(--med-ink-soft)]">
                {p}
              </p>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--med-muted)]" />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="过滤检验项目或单位..."
              aria-label="过滤检验项目或单位"
              className="h-9 w-full rounded-md border border-[var(--med-border-strong)] bg-white pl-8 pr-3 text-sm focus:border-[var(--med-green)] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-8">
          {active.groups.map((grp, gi) => {
            const rows = q
              ? grp.rows.filter((r) => r.some((c) => c.toLowerCase().includes(q)) || grp.name.toLowerCase().includes(q))
              : grp.rows;
            if (rows.length === 0) return null;

            return (
              <div key={`${grp.name}-${gi}`}>
                {grp.name && (
                  <h3 className="m-0 mb-2 font-editorial text-lg font-semibold text-[var(--med-green)]">
                    {grp.name}
                  </h3>
                )}
                <div className="med-table-wrap" tabIndex={0}>
                  <table>
                    {active.columns.length > 0 && (
                      <thead>
                        <tr>
                          {active.columns.map((col, ci) => (
                            <th key={ci}>{col}</th>
                          ))}
                        </tr>
                      </thead>
                    )}
                    <tbody>
                      {rows.map((row, ri) => (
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
            );
          })}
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
    </main>
  );
}
