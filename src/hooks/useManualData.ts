import { useEffect, useState } from 'react';
import type {
  AnatomyAtlas,
  AnatomyView,
  AppendixDetail,
  ChapterBundle,
  FulltextRecord,
  ManualCatalog,
  PathwayCatalog,
  PathwayDetail,
} from '../types/manual';

let catalogPromise: Promise<ManualCatalog> | null = null;
const chapterCache = new Map<string, Promise<ChapterBundle>>();
let fulltextPromise: Promise<FulltextRecord[]> | null = null;
let appendicesPromise: Promise<AppendixDetail[]> | null = null;
let atlasPromise: Promise<AnatomyAtlas> | null = null;
let pathwaysCatalogPromise: Promise<PathwayCatalog> | null = null;
let pathwaysBundlePromise: Promise<PathwayDetail[]> | null = null;
const svgCache = new Map<AnatomyView, Promise<string>>();

export function fetchCatalog(): Promise<ManualCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetch('/data/catalog.json').then((r) => {
      if (!r.ok) throw new Error(`Catalog HTTP ${r.status}`);
      return r.json();
    });
  }
  return catalogPromise;
}

export function fetchChapterBundle(chapterId: string): Promise<ChapterBundle> {
  const cached = chapterCache.get(chapterId);
  if (cached) return cached;
  const p = fetch(`/data/chapters/${chapterId}.json`).then((r) => {
    if (!r.ok) throw new Error(`Chapter ${chapterId} HTTP ${r.status}`);
    return r.json();
  });
  chapterCache.set(chapterId, p);
  return p;
}

export function fetchFulltextIndex(): Promise<FulltextRecord[]> {
  if (!fulltextPromise) {
    fulltextPromise = fetch('/data/fulltext-index.json').then((r) => {
      if (!r.ok) throw new Error(`Fulltext HTTP ${r.status}`);
      return r.json();
    });
  }
  return fulltextPromise;
}

export function fetchAppendices(): Promise<AppendixDetail[]> {
  if (!appendicesPromise) {
    appendicesPromise = fetch('/data/appendices.json').then((r) => {
      if (!r.ok) throw new Error(`Appendices HTTP ${r.status}`);
      return r.json();
    });
  }
  return appendicesPromise;
}

export function fetchAnatomyAtlas(): Promise<AnatomyAtlas> {
  if (!atlasPromise) {
    atlasPromise = fetch('/data/anatomy-atlas.json').then((r) => {
      if (!r.ok) throw new Error(`Atlas HTTP ${r.status}`);
      return r.json();
    });
  }
  return atlasPromise;
}

export function fetchAnatomySvg(view: AnatomyView): Promise<string> {
  const cached = svgCache.get(view);
  if (cached) return cached;
  const p = fetch(`/anatomy/${view}.svg`).then((r) => {
    if (!r.ok) throw new Error(`Anatomy SVG ${view} HTTP ${r.status}`);
    return r.text();
  });
  svgCache.set(view, p);
  return p;
}

export function useCatalog() {
  const [catalog, setCatalog] = useState<ManualCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchCatalog()
      .then((data) => {
        if (alive) setCatalog(data);
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  return { catalog, error };
}

export function useChapterBundle(chapterId: string | undefined) {
  const [bundle, setBundle] = useState<ChapterBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!chapterId) return;
    let alive = true;
    setBundle(null);
    setError(null);
    fetchChapterBundle(chapterId)
      .then((data) => {
        if (alive) setBundle(data);
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, [chapterId]);

  return { bundle, error };
}

export function useAppendices() {
  const [appendices, setAppendices] = useState<AppendixDetail[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchAppendices()
      .then((data) => {
        if (alive) setAppendices(data);
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  return { appendices, error };
}

export function useAnatomyAtlas() {
  const [atlas, setAtlas] = useState<AnatomyAtlas | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchAnatomyAtlas()
      .then((data) => {
        if (alive) setAtlas(data);
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  return { atlas, error };
}

export function useAnatomySvg(view: AnatomyView) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchAnatomySvg(view)
      .then((txt) => {
        if (alive) {
          setSvgMarkup(txt);
          setError(null);
        }
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, [view]);

  return { svgMarkup, error };
}

export function fetchPathwaysCatalog(): Promise<PathwayCatalog> {
  if (!pathwaysCatalogPromise) {
    pathwaysCatalogPromise = fetch('/data/pathways-catalog.json').then((r) => {
      if (!r.ok) throw new Error(`Pathways catalog HTTP ${r.status}`);
      return r.json();
    });
  }
  return pathwaysCatalogPromise;
}

export function fetchPathwaysBundle(): Promise<PathwayDetail[]> {
  if (!pathwaysBundlePromise) {
    pathwaysBundlePromise = fetch('/data/pathways.json').then((r) => {
      if (!r.ok) throw new Error(`Pathways HTTP ${r.status}`);
      return r.json();
    });
  }
  return pathwaysBundlePromise;
}

export function usePathwaysCatalog() {
  const [catalog, setCatalog] = useState<PathwayCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchPathwaysCatalog()
      .then((data) => {
        if (alive) setCatalog(data);
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  return { catalog, error };
}

export function usePathwayDetail(id: number) {
  const [pathway, setPathway] = useState<PathwayDetail | null>(null);
  const [allPathways, setAllPathways] = useState<PathwayDetail[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchPathwaysBundle()
      .then((list) => {
        if (alive) {
          setAllPathways(list);
          setPathway(list.find((p) => p.id === id) || null);
        }
      })
      .catch((err) => {
        if (alive) setError(String(err));
      });
    return () => {
      alive = false;
    };
  }, [id]);

  return { pathway, allPathways, error };
}
