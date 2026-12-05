import { useEffect, useState } from 'react';
import type {
  AppendixDetail,
  ChapterBundle,
  FulltextRecord,
  ManualCatalog,
} from '../types/manual';

let catalogPromise: Promise<ManualCatalog> | null = null;
const chapterCache = new Map<string, Promise<ChapterBundle>>();
let fulltextPromise: Promise<FulltextRecord[]> | null = null;
let appendicesPromise: Promise<AppendixDetail[]> | null = null;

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
