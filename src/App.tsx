import { useCallback, useEffect, useState } from 'react';
import { MedHeader } from './components/MedHeader';
import { AppendicesPage } from './pages/AppendicesPage';
import { ChapterPage } from './pages/ChapterPage';
import { HomePage } from './pages/HomePage';
import { PathwayDetailPage } from './pages/PathwayDetailPage';
import { PathwaysPage } from './pages/PathwaysPage';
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

  useEffect(() => {
    const onPop = () => setRoute(readLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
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

  const chapterMatch = route.pathname.match(/^\/chapters\/(ch-\d{2})$/i);
  const topicMatch = route.pathname.match(/^\/topics\/(\d+)$/i);
  const appendixMatch = route.pathname.match(/^\/appendices(?:\/(\d+))?$/i);
  const pathwayDetailMatch = route.pathname.match(/^\/pathways\/(\d+)$/i);
  const isPathwaysList = route.pathname === '/pathways';
  const isHome = route.pathname === '/';

  useEffect(() => {
    if (isHome) {
      document.title = '申椿诊疗手册 · Sencium Medical Manual';
    }
  }, [isHome]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--med-paper)] text-[var(--med-ink)]">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-md bg-[var(--med-green)] px-3 py-2 text-xs font-medium text-white shadow"
      >
        跳至正文内容
      </a>

      <MedHeader
        currentPath={route.pathname}
        initialQuery={query}
        onNavigate={navigate}
        onQuickSearch={(q) => navigate(q ? `/?q=${encodeURIComponent(q)}` : '/')}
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
        {isPathwaysList && (
          <PathwaysPage
            initialQuery={params.get('q') || ''}
            initialSpecialty={params.get('specialty') || ''}
            initialKind={params.get('kind') || ''}
            onNavigate={navigate}
          />
        )}
        {pathwayDetailMatch && (
          <PathwayDetailPage
            pathwayId={Number(pathwayDetailMatch[1])}
            onNavigate={navigate}
          />
        )}
        {!isHome && !chapterMatch && !topicMatch && !appendixMatch && !isPathwaysList && !pathwayDetailMatch && (
          <main className="mx-auto max-w-2xl px-6 py-24 text-center">
            <h1 className="font-editorial text-2xl font-semibold">未找到对应条目</h1>
            <p className="mt-3 text-sm text-[var(--med-muted)]">
              请返回申椿诊疗手册首页继续查询。
            </p>
            <div className="mt-6">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
                className="inline-block rounded-md bg-[var(--med-green)] px-5 py-2 text-sm font-medium text-white no-underline"
              >
                返回首页
              </a>
            </div>
          </main>
        )}
      </div>

      <footer className="border-t border-[var(--med-border)] bg-[var(--med-surface)]/55 py-8 text-xs text-[var(--med-muted)]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-editorial text-sm font-semibold text-[var(--med-ink)]">
              申椿诊疗手册
            </span>
            <span className="font-display-en text-sm italic text-[var(--med-muted)]">
              Sencium Medical Manual
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="https://sencium.org/" className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]">
              申椿主站
            </a>
            <a
              href="/pathways"
              onClick={(e) => {
                e.preventDefault();
                navigate('/pathways');
              }}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              临床与手术路径
            </a>
            <a
              href="/appendices"
              onClick={(e) => {
                e.preventDefault();
                navigate('/appendices');
              }}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              实验室参考值
            </a>
            <a href="https://bing.sencium.org/" className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]">
              申椿 · 病
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
