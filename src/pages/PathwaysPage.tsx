import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, ClipboardList, Scissors, Search, X } from 'lucide-react';
import { usePathwaysCatalog } from '../hooks/useManualData';

interface PathwaysPageProps {
  initialQuery?: string;
  initialSpecialty?: string;
  initialKind?: string;
  onNavigate: (to: string) => void;
}

const KIND_TABS = [
  { key: '', label: '全部路径' },
  { key: 'surgical', label: '手术与操作路径' },
  { key: 'medical', label: '内科住院路径' },
];

export function PathwaysPage({
  initialQuery = '',
  initialSpecialty = '',
  initialKind = '',
  onNavigate,
}: PathwaysPageProps) {
  const { catalog, error } = usePathwaysCatalog();
  const [query, setQuery] = useState(initialQuery);
  const [specialty, setSpecialty] = useState(initialSpecialty);
  const [kind, setKind] = useState(initialKind);

  useEffect(() => {
    setQuery(initialQuery);
    setSpecialty(initialSpecialty);
    setKind(initialKind);
  }, [initialQuery, initialSpecialty, initialKind]);

  useEffect(() => {
    document.title = '临床与手术路径 · 申椿诊疗手册 · Sencium Medical Manual';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
  };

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

  const filtered = useMemo(() => {
    if (!catalog) return [];
    return catalog.pathways.filter((pw) => {
      if (specialty && pw.sp !== specialty) return false;
      if (kind === 'surgical' && !pw.sg) return false;
      if (kind === 'medical' && pw.sg) return false;
      if (terms.length > 0) {
        const hay = [
          pw.t,
          pw.sp,
          pw.pr,
          pw.st,
          ...pw.c10,
          ...pw.c9,
          ...pw.rt.map((r) => r.title),
        ]
          .join(' ')
          .toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [catalog, specialty, kind, terms]);

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8 sm:py-10 space-y-8">
      {/* Header & Search */}
      <section className="grid gap-6 border-b border-[var(--med-border)] pb-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-end">
        <div>
          <nav className="mb-2 flex items-center gap-2 text-xs text-[var(--med-muted)]" aria-label="面包屑导航">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              申椿诊疗手册
            </a>
            <span>/</span>
            <span className="text-[var(--med-ink)]">临床与手术路径</span>
          </nav>
          <h1 className="m-0 font-editorial text-3xl font-semibold tracking-tight text-[var(--med-ink)] sm:text-4xl">
            临床与手术路径
          </h1>
          <p className="mt-2.5 mb-0 max-w-xl text-sm leading-[1.78] text-[var(--med-ink-soft)]">
            收录国家卫生健康委发布的常见病种住院与外科手术临床路径，整理适用对象、术前准备、手术日处理、抗菌药物应用、住院日程表单及出院标准。
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--med-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜病种、手术操作或疾病编码（如：腹腔镜阑尾、白内障、剖宫产、K35）"
              aria-label="筛选临床与手术路径"
              className="h-11 w-full rounded-lg border border-[var(--med-border-strong)] bg-white pl-10 pr-9 text-sm text-[var(--med-ink)] shadow-xs placeholder:text-[var(--med-muted)] focus:border-[var(--med-green)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="清空筛选关键词"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--med-muted)] hover:text-[var(--med-ink)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="路径类型筛选">
            {KIND_TABS.map((tab) => {
              const active = kind === tab.key;
              return (
                <button
                  key={tab.key || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setKind(tab.key)}
                  className={`med-chip rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                      : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </form>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          临床路径数据载入失败：{error}
        </div>
      )}

      {/* Specialty Chips */}
      {catalog && (
        <section aria-label="临床专科筛选">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={specialty === ''}
              onClick={() => setSpecialty('')}
              className={`med-chip rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                specialty === ''
                  ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                  : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
              }`}
            >
              全部专科（{catalog.pathways.length}）
            </button>
            {catalog.specialties.map((sp) => {
              const active = specialty === sp.name;
              return (
                <button
                  key={sp.name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSpecialty(active ? '' : sp.name)}
                  className={`med-chip rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--med-green)] bg-[var(--med-green)] font-medium text-white'
                      : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                  }`}
                >
                  {sp.name}（{sp.count}）
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Result Summary & Grid */}
      {!catalog ? (
        <div className="py-12 text-center text-sm text-[var(--med-muted)]">正在载入临床路径目录…</div>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--med-muted)]">
            <span>
              当前显示 {filtered.length} 项临床路径
              {specialty ? ` · ${specialty}` : ''}
              {kind === 'surgical' ? ' · 手术与操作路径' : kind === 'medical' ? ' · 内科住院路径' : ''}
            </span>
            {(query || specialty || kind) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSpecialty('');
                  setKind('');
                }}
                className="med-chip rounded border border-[var(--med-border-strong)] bg-white px-2.5 py-0.5 text-xs text-[var(--med-ink-soft)] hover:border-[var(--med-green)] hover:text-[var(--med-green)] cursor-pointer"
              >
                重置全部筛选
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[var(--med-border)] bg-white p-10 text-center text-sm text-[var(--med-muted)]">
              未找到匹配的临床路径，请调整关键词或切换专科筛选。
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filtered.map((pw) => (
                <article
                  key={pw.id}
                  className="group flex flex-col justify-between rounded-xl border border-[var(--med-border)] bg-white p-5 transition-colors hover:border-[var(--med-green)]"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <a
                        href={`/pathways/${pw.id}`}
                        onClick={(e) => handleLink(e, `/pathways/${pw.id}`)}
                        className="font-editorial text-lg font-semibold text-[var(--med-ink)] no-underline group-hover:text-[var(--med-green)]"
                      >
                        {pw.t}
                      </a>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                          pw.sg
                            ? 'bg-[#edf3f0] text-[var(--med-green)]'
                            : 'bg-[var(--med-surface)] text-[var(--med-muted)]'
                        }`}
                      >
                        {pw.sg ? (
                          <Scissors className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ClipboardList className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{pw.sp}</span>
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--med-muted)]">
                      {pw.pr && <span className="text-[var(--med-teal)]">主要操作：{pw.pr}</span>}
                      {pw.st && <span>标准住院日：{pw.st}</span>}
                      {pw.c10.length > 0 && (
                        <span className="font-mono-tab">ICD-10：{pw.c10.slice(0, 2).join(' / ')}</span>
                      )}
                      {pw.c9.length > 0 && (
                        <span className="font-mono-tab">ICD-9-CM-3：{pw.c9[0]}</span>
                      )}
                    </div>

                    {pw.s && (
                      <p className="mt-2.5 mb-0 text-xs leading-[1.7] text-[var(--med-ink-soft)]">
                        {pw.s}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--med-border)]/75 pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pw.rt.slice(0, 2).map((rt) => (
                        <a
                          key={rt.id}
                          href={`/topics/${rt.id}`}
                          onClick={(e) => handleLink(e, `/topics/${rt.id}`)}
                          className="rounded border border-[var(--med-border)] bg-[var(--med-paper)] px-2 py-0.5 text-[11px] text-[var(--med-ink-soft)] no-underline hover:border-[var(--med-green)] hover:text-[var(--med-green)]"
                        >
                          病症条目：{rt.title}
                        </a>
                      ))}
                    </div>

                    <a
                      href={`/pathways/${pw.id}`}
                      onClick={(e) => handleLink(e, `/pathways/${pw.id}`)}
                      className="inline-flex items-center gap-1 font-medium text-[var(--med-green)] no-underline hover:underline"
                    >
                      <span>查看流程与表单</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
