import { useCallback, useEffect, useState } from 'react';
import { MedCommandPalette } from './components/MedCommandPalette';
import { MedHeader } from './components/MedHeader';
import { AppendicesPage } from './pages/AppendicesPage';
import { ChapterPage } from './pages/ChapterPage';
import { HomePage } from './pages/HomePage';
import { TopicPage } from './pages/TopicPage';
import type { AnatomyView } from './types/manual';

interface RouteState {
  pathname: string;
  search: string;
  hash: string;
}

function readLocation(): RouteState {
  return {
    pathname: window.location.pathname.replace(/\/+$/, '') || '/',
    search: window.location.search,
    hash: window.location.hash,
  };
}

function parseView(raw: string | null): AnatomyView {
  if (raw === 'male' || raw === 'brain') return raw;
  return 'female';
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() => readLocation());
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onPop = () => setRoute(readLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    window.history.pushState(null, '', url.pathname + url.search + url.hash);
    setRoute({
      pathname: url.pathname.replace(/\/+$/, '') || '/',
      search: url.search,
      hash: url.hash,
    });
    if (url.hash) {
      window.requestAnimationFrame(() => {
        document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const params = new URLSearchParams(route.search);
  const query = params.get('q') || '';
  const phase = params.get('phase') || '';
  const activeView = parseView(params.get('view'));
  const activeRegion =
    params.get('region') || (activeView === 'brain' ? 'brain-frontal' : 'heart-vessels');

  const updateSearch = useCallback(
    (q: string, nextPhase: string) => {
      const sp = new URLSearchParams(window.location.search);
      if (q) sp.set('q', q);
      else sp.delete('q');
      if (nextPhase) sp.set('phase', nextPhase);
      else sp.delete('phase');
      const qs = sp.toString();
      const target = '/' + (qs ? `?${qs}` : '');
      window.history.replaceState(null, '', target);
      setRoute({ pathname: '/', search: qs ? `?${qs}` : '', hash: '' });
    },
    []
  );

  const updateExplorer = useCallback(
    (nextRegion: string, nextView?: AnatomyView) => {
      const sp = new URLSearchParams(window.location.search);
      sp.delete('q');
      sp.delete('phase');
      const viewToSet = nextView || parseView(sp.get('view'));
      if (viewToSet === 'female') sp.delete('view');
      else sp.set('view', viewToSet);
      sp.set('region', nextRegion);
      const qs = sp.toString();
      const target = '/' + (qs ? `?${qs}` : '');
      window.history.replaceState(null, '', target);
      setRoute({ pathname: '/', search: qs ? `?${qs}` : '', hash: '' });
    },
    []
  );

  useEffect(() => {
    if (route.pathname.startsWith('/pathways')) {
      window.history.replaceState(null, '', '/');
      setRoute({ pathname: '/', search: '', hash: '' });
    }
  }, [route.pathname]);

  useEffect(() => {
    const canonical = new URL(route.pathname, 'https://med.sencium.org').href;
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical);
  }, [route.pathname]);

  const chapterMatch = route.pathname.match(/^\/chapters\/(ch-\d{2})$/i);
  const topicMatch = route.pathname.match(/^\/topics\/(\d+)$/i);
  const appendixMatch = route.pathname.match(/^\/appendices(?:\/(\d+))?$/i);
  const isHome = route.pathname === '/' || route.pathname.startsWith('/pathways');

  useEffect(() => {
    if (isHome) {
      document.title = '申椿诊疗手册 · Sencium Medical Manual';
    }
  }, [isHome]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1D1D1F]">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-[#1F4E5F] px-3.5 py-2 text-xs font-medium text-white shadow"
      >
        跳至正文内容
      </a>

      <MedHeader
        currentPath={route.pathname}
        onNavigate={navigate}
        onOpenSearch={() => setPaletteOpen(true)}
      />

      <div id="main-content" className="flex-1" tabIndex={-1}>
        {isHome && (
          <HomePage
            query={query}
            phase={phase}
            anatomyView={activeView}
            anatomyRegion={activeRegion}
            onUpdateSearch={updateSearch}
            onUpdateExplorer={updateExplorer}
            onNavigate={navigate}
          />
        )}
        {chapterMatch && (
          <ChapterPage chapterId={chapterMatch[1].toLowerCase()} onNavigate={navigate} />
        )}
        {topicMatch && (
          <TopicPage
            topicId={Number(topicMatch[1])}
            query={query}
            initialPhase={phase}
            regionHint={params.get('region') || ''}
            onNavigate={navigate}
          />
        )}
        {appendixMatch && (
          <AppendicesPage
            selectedId={appendixMatch[1] ? Number(appendixMatch[1]) : undefined}
            initialQuery={params.get('q') || ''}
            onNavigate={navigate}
          />
        )}
        {!isHome && !chapterMatch && !topicMatch && !appendixMatch && (
          <main className="mx-auto max-w-2xl px-6 py-28 text-center space-y-4">
            <h1 className="font-editorial text-3xl font-bold tracking-[-0.02em]">页面未找到</h1>
            <p className="text-[15px] text-[#515154]">
              该诊疗条目链接可能已变更，你可以返回首页继续查询或按下 ⌘K 快速搜索。
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
                className="press-scale inline-block rounded-full bg-[#1D1D1F] px-5 py-2.5 text-sm font-medium text-white no-underline hover:bg-[#333336] transition-colors"
              >
                返回诊疗手册首页
              </a>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="press-scale rounded-full bg-[#F5F5F7] px-5 py-2.5 text-sm font-medium text-[#1D1D1F] hover:bg-[#EBEBF0] transition-colors cursor-pointer"
              >
                全站快搜
              </button>
            </div>
          </main>
        )}
      </div>

      <footer className="border-t border-black/[0.06] bg-[#F5F5F7] py-10 text-xs text-[#6E6E73]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-editorial text-[15px] font-bold text-[#1D1D1F]">
              申椿诊疗手册
            </span>
            <span className="font-display-en text-[14px] italic text-[#6E6E73]">
              Sencium Medical Manual
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-[13px]">
            <a href="https://sencium.org/" className="text-[#515154] no-underline hover:text-[#1D1D1F] transition-colors">
              申椿主站
            </a>
            <a
              href="/appendices"
              onClick={(e) => {
                e.preventDefault();
                navigate('/appendices');
              }}
              className="text-[#515154] no-underline hover:text-[#1D1D1F] transition-colors"
            >
              实验室参考值
            </a>
            <a href="https://life.sencium.org/" className="text-[#515154] no-underline hover:text-[#1D1D1F] transition-colors">
              申椿生活季刊
            </a>
          </div>
        </div>
      </footer>

      <MedCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigate}
      />
    </div>
  );
}

export default App;
