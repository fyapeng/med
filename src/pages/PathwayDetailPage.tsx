import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, ClipboardList, Scissors } from 'lucide-react';
import { usePathwayDetail } from '../hooks/useManualData';

interface PathwayDetailPageProps {
  pathwayId: number;
  onNavigate: (to: string) => void;
}

const STAGE_FILTERS = [
  { key: '', label: '全部流程' },
  { key: '诊断与入径', label: '诊断与入径' },
  { key: '术前准备', label: '术前准备' },
  { key: '手术与治疗', label: '手术与治疗' },
  { key: '术后与出院', label: '术后与出院' },
  { key: '变异分析', label: '变异与原因' },
];

export function PathwayDetailPage({ pathwayId, onNavigate }: PathwayDetailPageProps) {
  const { pathway, allPathways, error } = usePathwayDetail(pathwayId);
  const [selectedStage, setSelectedStage] = useState('');

  useEffect(() => {
    setSelectedStage('');
  }, [pathwayId]);

  useEffect(() => {
    if (pathway) {
      document.title = `${pathway.title}临床路径 · 申椿诊疗手册 · Sencium Medical Manual`;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathway]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const siblingPathways = useMemo(() => {
    if (!pathway || !allPathways) return [];
    return allPathways
      .filter((p) => p.specialty === pathway.specialty && p.id !== pathway.id)
      .slice(0, 6);
  }, [pathway, allPathways]);

  const { prevPathway, nextPathway } = useMemo(() => {
    if (!allPathways) return { prevPathway: null, nextPathway: null };
    const idx = allPathways.findIndex((p) => p.id === pathwayId);
    if (idx < 0) return { prevPathway: null, nextPathway: null };
    return {
      prevPathway: idx > 0 ? allPathways[idx - 1] : null,
      nextPathway: idx + 1 < allPathways.length ? allPathways[idx + 1] : null,
    };
  }, [allPathways, pathwayId]);

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-sm text-red-700">
        临床路径载入失败：{error}
      </main>
    );
  }

  if (!pathway) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16 text-sm text-[var(--med-muted)]">
        {allPathways ? '未找到对应的临床路径条目。' : '正在载入临床路径与住院表单…'}
      </main>
    );
  }

  const visibleSections = selectedStage
    ? pathway.sections.filter((s) => s.stage === selectedStage)
    : pathway.sections;
  const sectionsToRender = visibleSections.length > 0 ? visibleSections : pathway.sections;

  return (
    <main className="mx-auto max-w-[1160px] px-5 py-10 sm:px-8 sm:py-12">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_265px] lg:gap-10">
        <article className="min-w-0">
          {/* Breadcrumb */}
          <nav className="flex flex-wrap items-center gap-2 text-xs text-[var(--med-muted)]" aria-label="面包屑导航">
            <a
              href="/"
              onClick={(e) => handleLink(e, '/')}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              申椿诊疗手册
            </a>
            <span>/</span>
            <a
              href="/pathways"
              onClick={(e) => handleLink(e, '/pathways')}
              className="text-[var(--med-muted)] no-underline hover:text-[var(--med-ink)]"
            >
              临床与手术路径
            </a>
            <span>/</span>
            <a
              href={`/pathways?specialty=${encodeURIComponent(pathway.specialty)}`}
              onClick={(e) =>
                handleLink(e, `/pathways?specialty=${encodeURIComponent(pathway.specialty)}`)
              }
              className="text-[var(--med-green)] no-underline hover:underline"
            >
              {pathway.specialty}
            </a>
          </nav>

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 rounded bg-[#edf3f0] px-2.5 py-0.5 text-xs font-medium text-[var(--med-green)]">
              {pathway.isSurgical ? (
                <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{pathway.isSurgical ? '外科 / 手术操作路径' : '内科住院临床路径'}</span>
            </span>
            <span className="text-xs text-[var(--med-muted)]">
              国家卫生健康委临床路径（2019年版）
            </span>
          </div>

          <h1 className="mt-2.5 font-editorial text-3xl font-semibold text-[var(--med-ink)] sm:text-4xl">
            {pathway.title}临床路径
          </h1>

          {/* Clinical Key Metadata */}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[var(--med-muted)]">
            <span>专科：{pathway.specialty}</span>
            {pathway.procedure && (
              <span className="font-medium text-[var(--med-teal)]">主要手术/操作：{pathway.procedure}</span>
            )}
            {pathway.stayDays && <span>标准住院日：{pathway.stayDays}</span>}
            {pathway.icd10.length > 0 && (
              <span className="font-mono-tab">ICD-10：{pathway.icd10.join(' / ')}</span>
            )}
            {pathway.icd9cm3.length > 0 && (
              <span className="font-mono-tab">ICD-9-CM-3：{pathway.icd9cm3.join(' / ')}</span>
            )}
          </div>

          {/* Linked Merck Disease Cards on mobile/inline */}
          {pathway.relatedTopics.length > 0 && (
            <div className="mt-5 rounded-lg border border-[var(--med-border)] bg-[var(--med-surface)]/55 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-[var(--med-green)]">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>关联疾病病因与诊疗条目</span>
                </h2>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {pathway.relatedTopics.map((rt) => (
                  <a
                    key={rt.id}
                    href={`/topics/${rt.id}`}
                    onClick={(e) => handleLink(e, `/topics/${rt.id}`)}
                    className="med-chip rounded-md border border-[var(--med-border-strong)] bg-white px-3 py-1 text-xs font-medium text-[var(--med-ink)] no-underline hover:border-[var(--med-green)] hover:text-[var(--med-green)]"
                  >
                    {rt.title}（{rt.discipline}）
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Stage Filter Controls */}
          {pathway.sections.length > 1 && (
            <div className="mt-6 flex flex-wrap gap-2 border-b border-[var(--med-border)] pb-5">
              {STAGE_FILTERS.map((opt) => {
                if (opt.key && !pathway.sections.some((s) => s.stage === opt.key)) {
                  return null;
                }
                const active = selectedStage === opt.key;
                return (
                  <button
                    key={opt.key || 'all'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedStage(opt.key)}
                    className={`med-chip rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--med-green)] bg-[var(--med-green)] text-white'
                        : 'border-[var(--med-border)] bg-white text-[var(--med-ink-soft)] hover:border-[var(--med-border-strong)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              {pathway.schedules.length > 0 && (
                <a
                  href="#pathway-schedules"
                  className="med-chip rounded-md border border-[var(--med-border)] bg-[var(--med-surface)] px-3 py-1 text-xs font-medium text-[var(--med-green)] no-underline hover:border-[var(--med-green)]"
                >
                  跳至住院日程表单
                </a>
              )}
            </div>
          )}

          {/* Standardized Workflow Sections */}
          <div className="med-prose mt-8 space-y-7">
            {sectionsToRender.map((sec, idx) => (
              <section key={`${sec.heading}-${idx}`} id={`pw-sec-${idx}`} className="scroll-mt-20">
                <h2 className="mt-0 mb-3 font-editorial text-xl font-semibold text-[var(--med-ink)] border-b border-[var(--med-border)] pb-1.5">
                  {sec.heading}
                </h2>
                <div className="space-y-2">
                  {sec.items.map((item, k) => (
                    <p key={k} className="m-0">
                      {item}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* Inpatient Day-by-Day Clinical Pathway Schedule Tables */}
          {pathway.schedules.length > 0 && (
            <section id="pathway-schedules" className="mt-10 scroll-mt-20">
              <h2 className="flex items-center gap-2 font-editorial text-2xl font-semibold text-[var(--med-ink)] border-b border-[var(--med-border)] pb-2">
                <CalendarDays className="h-5 w-5 text-[var(--med-green)]" aria-hidden="true" />
                <span>临床路径住院日程与重点医嘱表</span>
              </h2>
              <div className="mt-4 space-y-6">
                {pathway.schedules.map((tbl, ti) => (
                  <div
                    key={ti}
                    className="med-table-wrap med-pathway-schedule"
                    tabIndex={0}
                    role="region"
                    aria-label={`${pathway.title}住院日程表 ${ti + 1}`}
                  >
                    <table>
                      <caption className="visually-hidden">
                        {pathway.title}临床路径表单第 {ti + 1} 表
                      </caption>
                      {tbl.headers.length > 0 && (
                        <thead>
                          <tr>
                            {tbl.headers.map((h, hi) => (
                              <th key={hi} scope="col">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                      )}
                      <tbody>
                        {tbl.rows.map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td key={ci}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </section>
          )}

          <aside className="mt-10 rounded-lg border border-[var(--med-border)] bg-[var(--med-surface)]/55 p-4 text-xs leading-[1.7] text-[var(--med-muted)]">
            本页面整理自国家卫生健康委《有关病种临床路径（2019年版）》，供临床诊疗流程与健康知识查阅参考；具体住院诊治与手术方案须由经治医师结合患者个体病情实时制定与调整。
          </aside>

          {/* Prev / Next Pathway */}
          <div className="mt-8 grid gap-4 border-t border-[var(--med-border)] pt-6 sm:grid-cols-2">
            {prevPathway ? (
              <a
                href={`/pathways/${prevPathway.id}`}
                onClick={(e) => handleLink(e, `/pathways/${prevPathway.id}`)}
                className="group flex flex-col gap-1 rounded-lg border border-[var(--med-border)] bg-white p-4 no-underline hover:border-[var(--med-green)]"
              >
                <span className="inline-flex items-center gap-1 text-xs text-[var(--med-muted)]">
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" /> 上一条路径
                </span>
                <span className="font-editorial text-sm font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                  {prevPathway.title}
                </span>
              </a>
            ) : (
              <div />
            )}

            {nextPathway && (
              <a
                href={`/pathways/${nextPathway.id}`}
                onClick={(e) => handleLink(e, `/pathways/${nextPathway.id}`)}
                className="group flex flex-col items-end gap-1 rounded-lg border border-[var(--med-border)] bg-white p-4 text-right no-underline hover:border-[var(--med-green)]"
              >
                <span className="inline-flex items-center gap-1 text-xs text-[var(--med-muted)]">
                  下一条路径 <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
                <span className="font-editorial text-sm font-semibold text-[var(--med-ink)] group-hover:text-[var(--med-green)]">
                  {nextPathway.title}
                </span>
              </a>
            )}
          </div>
        </article>

        {/* Right Sticky Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 space-y-4">
            <div className="rounded-lg border border-[var(--med-border)] bg-white p-4">
              <h2 className="m-0 mb-3 text-xs font-semibold text-[var(--med-muted)]">
                路径流程导航
              </h2>
              <ul className="m-0 list-none space-y-2 p-0 text-xs">
                {sectionsToRender.map((sec, idx) => (
                  <li key={`${sec.heading}-${idx}`}>
                    <a
                      href={`#pw-sec-${idx}`}
                      className="block text-[var(--med-ink-soft)] no-underline hover:text-[var(--med-green)]"
                    >
                      {sec.heading}
                    </a>
                  </li>
                ))}
                {pathway.schedules.length > 0 && (
                  <li className="border-t border-[var(--med-border)] pt-2">
                    <a
                      href="#pathway-schedules"
                      className="block font-medium text-[var(--med-green)] no-underline hover:underline"
                    >
                      临床路径住院表单
                    </a>
                  </li>
                )}
              </ul>
            </div>

            {(pathway.relatedTopics.length > 0 || siblingPathways.length > 0) && (
              <div className="rounded-lg border border-[var(--med-border)] bg-white p-4 space-y-4">
                {pathway.relatedTopics.length > 0 && (
                  <div className="border-b border-[var(--med-border)] pb-3">
                    <h2 className="m-0 mb-2 text-xs font-semibold text-[var(--med-muted)]">
                      关联诊疗手册条目
                    </h2>
                    <ul className="m-0 list-none space-y-1.5 p-0 text-xs">
                      {pathway.relatedTopics.map((rt) => (
                        <li key={rt.id}>
                          <a
                            href={`/topics/${rt.id}`}
                            onClick={(e) => handleLink(e, `/topics/${rt.id}`)}
                            className="block font-medium text-[var(--med-green)] no-underline hover:underline"
                          >
                            {rt.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {siblingPathways.length > 0 && (
                  <div>
                    <h2 className="m-0 mb-2 text-xs font-semibold text-[var(--med-muted)]">
                      同专科临床路径（{pathway.specialty}）
                    </h2>
                    <ul className="m-0 list-none space-y-1.5 p-0 text-xs">
                      {siblingPathways.map((sp) => (
                        <li key={sp.id}>
                          <a
                            href={`/pathways/${sp.id}`}
                            onClick={(e) => handleLink(e, `/pathways/${sp.id}`)}
                            className="block text-[var(--med-ink-soft)] no-underline hover:text-[var(--med-green)]"
                          >
                            {sp.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
