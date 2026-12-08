import { Search } from 'lucide-react';
import { SenciumMark } from './SenciumMark';

interface MedHeaderProps {
  currentPath: string;
  onNavigate: (to: string) => void;
  onOpenSearch: () => void;
}

export function MedHeader({
  currentPath,
  onNavigate,
  onOpenSearch,
}: MedHeaderProps) {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const isHome = currentPath === '/';
  const isAppendices = currentPath.startsWith('/appendices');

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/85 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex items-center gap-7 lg:gap-9">
          <a
            href="/"
            onClick={(e) => handleLink(e, '/')}
            className="flex shrink-0 items-center gap-2 text-[#1D1D1F] no-underline group"
          >
            <SenciumMark className="h-6 w-6 text-[#1F4E5F] transition-transform duration-200 group-hover:scale-105" />
            <span className="font-editorial text-[18px] font-bold tracking-[-0.02em]">
              申椿诊疗手册
            </span>
          </a>

          <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className={`relative h-14 inline-flex items-center px-3 text-[13.5px] font-medium no-underline transition-colors ${
                isHome ? 'text-[#1D1D1F]' : 'text-[#515154] hover:text-[#1D1D1F]'
              }`}
            >
              <span>部位导览</span>
              {isHome && (
                <span className="pointer-events-none absolute bottom-0 left-3 right-3 h-[2px] bg-[#1F4E5F]" />
              )}
            </a>
            <a
              href="/#symptoms"
              onClick={(e) => handleLink(e, '/#symptoms')}
              className="h-14 inline-flex items-center px-3 text-[13.5px] font-medium text-[#515154] no-underline transition-colors hover:text-[#1D1D1F]"
            >
              常见主诉
            </a>
            <a
              href="/#systems"
              onClick={(e) => handleLink(e, '/#systems')}
              className="h-14 inline-flex items-center px-3 text-[13.5px] font-medium text-[#515154] no-underline transition-colors hover:text-[#1D1D1F]"
            >
              临床分科
            </a>
            <a
              href="/appendices"
              onClick={(e) => handleLink(e, '/appendices')}
              className={`relative h-14 inline-flex items-center px-3 text-[13.5px] font-medium no-underline transition-colors ${
                isAppendices ? 'text-[#1D1D1F]' : 'text-[#515154] hover:text-[#1D1D1F]'
              }`}
            >
              <span>化验参考值</span>
              {isAppendices && (
                <span className="pointer-events-none absolute bottom-0 left-3 right-3 h-[2px] bg-[#1F4E5F]" />
              )}
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="全局搜索诊疗条目与化验参考值"
            title="全站快搜 (⌘K / Ctrl+K)"
            className="press-scale inline-flex items-center gap-2 h-8 px-3 rounded-full bg-[#F5F5F7] hover:bg-[#EBEBF0] text-[12.5px] text-[#515154] hover:text-[#1D1D1F] transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
            <span className="hidden sm:inline">搜病名、症状或化验项</span>
            <kbd className="hidden lg:inline-block font-mono-tab text-[11px] text-[#6E6E73] bg-white/80 px-1.5 py-0.5 rounded">
              ⌘K
            </kbd>
          </button>

          <a
            href="https://sencium.org/"
            className="shrink-0 px-2.5 py-1 text-[12.5px] font-medium text-[#515154] no-underline hover:text-[#1D1D1F] transition-colors"
          >
            申椿主站
          </a>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        className="flex items-center gap-4 overflow-x-auto border-t border-black/[0.05] px-5 py-2 text-[12.5px] md:hidden"
        aria-label="快捷栏目"
      >
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className={`shrink-0 no-underline ${
            isHome ? 'font-semibold text-[#1F4E5F]' : 'text-[#515154]'
          }`}
        >
          部位导览
        </a>
        <a
          href="/#symptoms"
          onClick={(e) => handleLink(e, '/#symptoms')}
          className="shrink-0 text-[#515154] no-underline"
        >
          常见主诉
        </a>
        <a
          href="/#systems"
          onClick={(e) => handleLink(e, '/#systems')}
          className="shrink-0 text-[#515154] no-underline"
        >
          临床分科
        </a>
        <a
          href="/appendices"
          onClick={(e) => handleLink(e, '/appendices')}
          className={`shrink-0 no-underline ${
            isAppendices ? 'font-semibold text-[#1F4E5F]' : 'text-[#515154]'
          }`}
        >
          化验参考值
        </a>
      </nav>
    </header>
  );
}
