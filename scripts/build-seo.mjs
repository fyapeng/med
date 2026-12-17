import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const ORIGIN = 'https://med.sencium.org';
const template = await readFile('dist/index.html', 'utf8');
const catalog = JSON.parse(await readFile('public/data/catalog.json', 'utf8'));

const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

function injectRoute(html, { title, description, canonical, heading, navLinks, body, jsonLd }) {
  let out = html
    .replace(/<title>.*?<\/title>/s, () => `<title>${esc(title)}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*/i, (_, a) => a + esc(description))
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*/i, (_, a) => a + esc(title))
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*/i, (_, a) => a + esc(description))
    .replace(/(<meta\s+property="og:url"\s+content=")[^"]*/i, (_, a) => a + esc(canonical))
    .replace(/(<link\s+rel="canonical"\s+href=")[^"]*/i, (_, a) => a + esc(canonical));

  if (jsonLd) {
    out = out.replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
      () => `<script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll('<', '\\u003c')}</script>`
    );
  }

  const crawlBlock = `<main class="manual-document"><h1>${esc(heading)}</h1>${body || '<p>'+esc(description)+'</p>'}<nav>${navLinks
    .map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`)
    .join('')}</nav></main>`;
  out = out.replace('<div id="root"></div>', () => `<div id="root">${crawlBlock}</div>`);
  return out;
}

const topNavLinks = [
  ['/', '申椿诊疗手册 · Sencium Medical Manual'],
  ['/appendices', '实验室正常参考值与医学换算'],
  ...catalog.chapters.map((c) => [`/chapters/${c.id}`, `第 ${c.num} 章 · ${c.title}`]),
];

// 1. Enrich root index.html with crawlable nav fallback
await writeFile(
  'dist/index.html',
  injectRoute(template, {
    title: '申椿诊疗手册 · Sencium Medical Manual',
    description: '收录常见疾病的症状表现、检查诊断、常规治疗与临床路径，可查实验室正常参考值与医学换算。',
    canonical: `${ORIGIN}/`,
    heading: '申椿诊疗手册 · Sencium Medical Manual',
    navLinks: topNavLinks,
  })
);

const urls = [`${ORIGIN}/`, `${ORIGIN}/appendices`];

// 2. Appendices route

await writeFile(
  'dist/appendices.html',
  injectRoute(template, {
    title: '化验参考值 · Sencium Medical Manual',
    description: '血液、血浆、血清、尿液、脑脊液正常参考值及公制与温标换算表。',
    canonical: `${ORIGIN}/appendices`,
    heading: '实验室正常参考值与医学换算',
    navLinks: topNavLinks,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'MedicalWebPage',
      url: `${ORIGIN}/appendices`,
      name: '实验室正常参考值与医学换算 · 申椿诊疗手册',
      inLanguage: 'zh-CN',
      publisher: { '@id': 'https://sencium.org/#organization' },
    },
  })
);

// 3. All 23 Organ-System Chapters (with Chapter Number)
for (const ch of catalog.chapters) {
  const canonical = `${ORIGIN}/chapters/${ch.id}`;
  urls.push(canonical);
  const chTopics = catalog.topics.filter((t) => t.ch === ch.id);
  const outPath = join('dist', 'chapters', ch.id + '.html');
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(
    outPath,
    injectRoute(template, {
      title: `第 ${ch.num} 章 ${ch.title} · 申椿诊疗手册`,
      description: `第 ${ch.num} 章 ${ch.title}临床参考条目目录，检索常见症状体征、检查诊断、治疗处理及临床路径。`,
      canonical,
      heading: `第 ${ch.num} 章 · ${ch.title}`,
      navLinks: [
        ['/', '申椿诊疗手册'],
        ...chTopics.map((t) => [`/topics/${t.id}`, t.t]),
      ],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        url: canonical,
        name: `第 ${ch.num} 章 · ${ch.title} · 申椿诊疗手册`,
        inLanguage: 'zh-CN',
        publisher: { '@id': 'https://sencium.org/#organization' },
      },
    })
  );
}

// Generate a distinct initial document at each extensionless Pages URL.
await mkdir('dist/topics', { recursive: true });
const chapters = new Map(catalog.chapters.map(ch => [ch.id, ch]));
// Use the same chapter files as the interactive reader. No separate crawler markup.
const details = new Map();
for (const ch of catalog.chapters) {
  const file = JSON.parse(await readFile(join('public/data/chapters', ch.id + '.json'), 'utf8'));
  for (const item of file.topics) details.set(String(item.id), item);
}
function renderBlock(b) {
  const cells = (items, tag) => items.map(i => '<'+tag+'>'+esc(i)+'</'+tag+'>').join('');
  switch (b.type) {
    case 'p': return '<p>'+esc(b.text)+'</p>';
    case 'ul': return '<ul>'+cells(b.items,'li')+'</ul>';
    case 'figure':
      if (!b.src.startsWith('/figures/')) throw Error('Unexpected figure source');
      return `<figure><img loading="lazy" src="${esc(b.src)}" alt="${esc(b.caption)}"><figcaption>${esc(b.caption)} ${esc(b.legend || '')}</figcaption></figure>`;
    case 'table':
      return '<div class="scroll-table"><table><thead><tr>'+cells(b.headers,'th')+'</tr></thead><tbody>'+
        b.rows.map(r => '<tr>'+cells(r,'td')+'</tr>').join('')+'</tbody></table></div>'+cells(b.footnotes || [],'p');
    default: throw Error('Unexpected block: '+b.type);
  }
}
for (const t of catalog.topics) {
  const chapter = chapters.get(t.ch);
  const canonical = `${ORIGIN}/topics/${t.id}`;
  const title = `${t.t} · ${chapter.title} · 申椿诊疗手册`;
  const detail = details.get(String(t.id));
  if (!detail || detail.chapterId !== t.ch) throw Error('Topic mismatch: '+t.id);
  const children = detail.children.map(c => ['/topics/'+c.id, c.title]);
  if (children.some(([href]) => !details.has(href.split('/').pop()))) throw Error('Missing child');
  const headings = [...new Set([...detail.sections.map(s=>s.heading), ...detail.children.map(c=>c.title)])]
    .filter(h=>h && h!=='概述' && h!==t.t);
  const outline = headings.slice(0,5).join('、');
  const lead = (t.s || '').replace(/\s+/g, ' ').trim();
  const summary = lead.match(/^.{12,85}?[。！？]/u)?.[0] || (lead.length <= 85 ? lead : '');
  const description = [summary || t.t+'（'+chapter.title+'）。', outline && outline.length<=100 ? '本条目涵盖'+outline+'。' : '', '申椿诊疗手册，供医学知识查阅。'].join('');
  const body = '<p>本手册供医学知识查阅，部分资料具有时效性，请以现行指南和医生意见为准。</p>'+
    detail.sections.map(s => '<section><h2>'+esc(s.heading || '概述')+'</h2>'+s.blocks.map(renderBlock).join('')+'</section>').join('');
  const html = injectRoute(template, {
    title, description, canonical, heading: t.t,
    body, navLinks: [['/', '申椿诊疗手册'], [`/chapters/${t.ch}`, chapter.title], ...children],
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'MedicalWebPage',
      name: title, url: canonical, description, inLanguage: 'zh-CN',
      isPartOf: { '@id': `${ORIGIN}/chapters/${t.ch}` },
    },
  });
  await writeFile(join('dist', 'topics', t.id + '.html'), html);
  urls.push(canonical);
}

if (new Set(urls).size !== urls.length) throw new Error('Duplicate canonical URL');
await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n') +
    '\n</urlset>\n'
);

await writeFile(
  'dist/robots.txt',
  `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`
);

console.log(`Built med SEO pages & sitemap (${urls.length} URLs).`);
