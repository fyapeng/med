import { useEffect, useState, type FormEvent } from 'react';
import { Activity, BookMarked, ClipboardList, FlaskConical, Search, Stethoscope } from 'lucide-react';
import { SenciumMark } from './SenciumMark';

interface MedHeaderProps {
  currentPath: string;
  initialQuery?: string;
  onNavigate: (to: string) => void;
  onQuickSearch: (q: string) => void;
}

export function MedHeader({
  currentPath,
  initialQuery = '',
  onNavigate,
  onQuickSearch,
}: MedHeaderProps) {
  const [draft, setDraft] = useState(initialQuery);

  useEffect(() => {
    setDraft(initialQuery);
  }, [initialQuery]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onQuickSearch(draft.trim());
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--med-border)] bg-[var(--med-paper)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <a
            href="/"
            onClick={(e) => handleLink(e, '/')}
            className="flex shrink-0 items-center gap-2.5 text-[var(--med-ink)] no-underline hover:opacity-85"
          >
            <SenciumMark className="h-6 w-6 text-[var(--med-green)]" />
            <span className="font-editorial text-[1.06rem] font-semibold tracking-tight">
              申椿诊疗手册
            </span>
          </a>

          <nav className="hidden items-center gap-5 text-sm md:flex" aria-label="主导航">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className={`inline-flex items-center gap-1.5 no-underline transition-colors ${
                currentPath === '/'
                  ? 'font-medium text-[var(--med-green)]'
                  : 'text-[var(--med-muted)] hover:text-[var(--med-ink)]'
              }`}
            >
              <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
              <span>部位导览</span>
            </a>
            <a
              href="/#symptoms"
              onClick={(e) => handleLink(e, '/#symptoms')}
              className="inline-flex items-center gap-1.5 text-[var(--med-muted)] no-underline transition-colors hover:text-[var(--med-ink)]"
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>常见主诉</span>
            </a>
            <a
              href="/#systems"
              onClick={(e) => handleLink(e, '/#systems')}
              className="inline-flex items-center gap-1.5 text-[var(--med-muted)] no-underline transition-colors hover:text-[var(--med-ink)]"
            >
              <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
              <span>临床分科</span>
            </a>
            <a
              href="/pathways"
              onClick={(e) => handleLink(e, '/pathways')}
              className={`inline-flex items-center gap-1.5 no-underline transition-colors ${
                currentPath.startsWith('/pathways')
                  ? 'font-medium text-[var(--med-green)]'
                  : 'text-[var(--med-muted)] hover:text-[var(--med-ink)]'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              <span>临床与手术路径</span>
            </a>
            <a
              href="/appendices"
              onClick={(e) => handleLink(e, '/appendices')}
              className={`inline-flex items-center gap-1.5 no-underline transition-colors ${
                currentPath.startsWith('/appendices')
                  ? 'font-medium text-[var(--med-green)]'
                  : 'text-[var(--med-muted)] hover:text-[var(--med-ink)]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              <span>化验参考值</span>
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {currentPath !== '/' && (
            <form onSubmit={handleSubmit} className="hidden sm:flex items-center">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--med-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="搜病名、症状或简称"
                  aria-label="快速搜索疾病或症状"
                  className="h-8 w-44 rounded-md border border-[var(--med-border-strong)] bg-white pl-8 pr-2.5 text-xs text-[var(--med-ink)] placeholder:text-[var(--med-muted)] focus:border-[var(--med-green)] focus:outline-none lg:w-56"
                />
              </div>
            </form>
          )}

          <a
            href="https://sencium.org/"
            className="shrink-0 text-xs text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
          >
            申椿主站
          </a>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        className="flex items-center gap-4 overflow-x-auto border-t border-[var(--med-border)]/70 px-4 py-1.5 text-xs md:hidden"
        aria-label="快捷栏目"
      >
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className={`shrink-0 no-underline ${
            currentPath === '/' ? 'font-medium text-[var(--med-green)]' : 'text-[var(--med-muted)]'
          }`}
        >
          部位导览
        </a>
        <a
          href="/#symptoms"
          onClick={(e) => handleLink(e, '/#symptoms')}
          className="shrink-0 text-[var(--med-muted)] no-underline"
        >
          常见主诉
        </a>
        <a
          href="/#systems"
          onClick={(e) => handleLink(e, '/#systems')}
          className="shrink-0 text-[var(--med-muted)] no-underline"
        >
          临床分科
        </a>
        <a
          href="/pathways"
          onClick={(e) => handleLink(e, '/pathways')}
          className={`shrink-0 no-underline ${
            currentPath.startsWith('/pathways')
              ? 'font-medium text-[var(--med-green)]'
              : 'text-[var(--med-muted)]'
          }`}
        >
          临床与手术路径
        </a>
        <a
          href="/appendices"
          onClick={(e) => handleLink(e, '/appendices')}
          className={`shrink-0 no-underline ${
            currentPath.startsWith('/appendices')
              ? 'font-medium text-[var(--med-green)]'
              : 'text-[var(--med-muted)]'
          }`}
        >
          化验参考值
        </a>
      </nav>
    </header>
  );
}
