import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, FlaskConical, Search, X } from 'lucide-react';
import { fetchAppendices, fetchCatalog } from '../hooks/useManualData';
import type { AppendixDetail, ManualCatalog } from '../types/manual';

interface MedCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (to: string) => void;
}

interface SearchRow {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  to: string;
  kind: 'topic' | 'lab' | 'fulltext';
}

const QUICK_PICKS = [
  { label: '急性阑尾炎', to: '/?q=阑尾炎' },
  { label: '心房颤动', to: '/?q=房颤' },
  { label: '右下腹痛 恶心', to: '/?q=右下腹痛%20恶心' },
  { label: '甲状腺功能亢进', to: '/?q=甲状腺功能亢进' },
  { label: '化验参考值：血常规', to: '/appendices?q=血常规' },
];

export function MedCommandPalette({ open, onClose, onNavigate }: MedCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [catalog, setCatalog] = useState<ManualCatalog | null>(null);
  const [appendices, setAppendices] = useState<AppendixDetail[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchCatalog()
      .then((c) => {
        if (alive) setCatalog(c);
      })
      .catch(() => {});
    fetchAppendices()
      .then((a) => {
        if (alive) setAppendices(a);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [open]);

  const rows = useMemo<SearchRow[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return QUICK_PICKS.map((p, idx) => ({
        id: `quick-${idx}`,
        title: p.label,
        subtitle: idx === 4 ? '进入化验参考值全表' : '按常见临床条目检索',
        badge: idx === 4 ? '化验附录' : '常用检索',
        to: p.to,
        kind: idx === 4 ? 'lab' : 'topic',
      }));
    }

    const out: SearchRow[] = [];

    if (catalog) {
      const scored: Array<{ score: number; row: SearchRow }> = [];
      for (const t of catalog.topics) {
        const titleLow = t.t.toLowerCase();
        const aliasLow = t.a.map((a) => a.toLowerCase());
        const codeLow = t.c.map((c) => c.toLowerCase());
        let score = 0;
        if (titleLow === q) score = 100;
        else if (aliasLow.some((a) => a === q) || codeLow.some((c) => c === q)) score = 90;
        else if (titleLow.includes(q)) score = 70 - Math.min(titleLow.length, 30) * 0.2;
        else if (aliasLow.some((a) => a.includes(q)) || codeLow.some((c) => c.includes(q))) score = 55;
        else if (t.s.toLowerCase().includes(q) || t.h.some((h) => h.toLowerCase().includes(q))) score = 35;

        if (score > 0) {
          scored.push({
            score,
            row: {
              id: `topic-${t.id}`,
              title: t.t,
              subtitle: t.s || (t.a.length > 0 ? t.a.slice(0, 4).join('、') : t.d),
              badge: t.d,
              to: `/topics/${t.id}?q=${encodeURIComponent(query.trim())}`,
              kind: 'topic',
            },
          });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      out.push(...scored.slice(0, 7).map((s) => s.row));
    }

    if (appendices) {
      const labHits: SearchRow[] = [];
      for (const app of appendices) {
        for (const grp of app.groups) {
          for (const r of grp.rows) {
            if (
              r.some((cell) => cell.toLowerCase().includes(q)) ||
              grp.name.toLowerCase().includes(q) ||
              app.title.toLowerCase().includes(q)
            ) {
              labHits.push({
                id: `lab-${app.id}-${labHits.length}`,
                title: r[0] || grp.name || app.title,
                subtitle: `${app.title} · ${r.slice(1, 3).filter(Boolean).join('  ') || grp.name}`,
                badge: '化验参考值',
                to: `/appendices?q=${encodeURIComponent(query.trim())}`,
                kind: 'lab',
              });
              break;
            }
          }
          if (labHits.length >= 3) break;
        }
        if (labHits.length >= 3) break;
      }
      out.push(...labHits);
    }

    out.push({
      id: 'fulltext-search',
      title: `在全书正文中检索「${query.trim()}」`,
      subtitle: '匹配症状体征、鉴别诊断与治疗段落（支持空格多词组合）',
      badge: '全文检索',
      to: `/?q=${encodeURIComponent(query.trim())}`,
      kind: 'fulltext',
    });

    return out;
  }, [query, catalog, appendices]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handleSelect = (row: SearchRow) => {
    onClose();
    onNavigate(row.to);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown' && rows.length > 0) {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % rows.length);
      } else if (e.key === 'ArrowUp' && rows.length > 0) {
        e.preventDefault();
        setSelectedIdx((i) => (i - 1 + rows.length) % rows.length);
      } else if (e.key === 'Enter' && rows[selectedIdx]) {
        e.preventDefault();
        handleSelect(rows[selectedIdx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4 overscroll-contain"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="临床条目与化验参考值快搜"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-white/95 backdrop-blur-2xl text-[#1D1D1F] shadow-[0_24px_64px_rgba(0,0,0,0.18)] ring-1 ring-black/[0.06] overflow-hidden"
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-black/[0.07]">
          <Search className="w-4 h-4 text-[#6E6E73] shrink-0" aria-hidden="true" />
          <input
            autoFocus
            type="text"
            aria-label="搜索疾病、症状、ICD-10 或化验参考值"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜病名、临床简称、ICD-10 或化验项（如：房颤、TSH、K35）…"
            className="w-full bg-transparent text-[15px] text-[#1D1D1F] placeholder-[#6E6E73] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer px-1.5 py-0.5 rounded"
            >
              清空
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors cursor-pointer"
            aria-label="关闭搜索"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[56vh] overflow-y-auto overscroll-contain divide-y divide-black/[0.05]">
          {rows.map((row, idx) => (
            <button
              key={row.id}
              type="button"
              onClick={() => handleSelect(row)}
              className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                idx === selectedIdx ? 'bg-[#F5F5F7]' : 'hover:bg-[#F5F5F7]/70'
              }`}
            >
              <div className="min-w-0 flex items-start gap-2.5">
                {row.kind === 'lab' && (
                  <FlaskConical className="w-4 h-4 text-[#1F4E5F] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                {row.kind === 'fulltext' && (
                  <ArrowRight className="w-4 h-4 text-[#1F4E5F] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[#1D1D1F] truncate">
                    {row.title}
                  </div>
                  <div className="text-[12.5px] text-[#6E6E73] truncate mt-0.5">
                    {row.subtitle}
                  </div>
                </div>
              </div>
              <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-[#1F4E5F]/[0.08] text-[#1F4E5F] shrink-0">
                {row.badge}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
