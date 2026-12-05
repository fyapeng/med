import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const ORIGIN = 'https://med.sencium.org';
const template = await readFile('dist/index.html', 'utf8');
const catalog = JSON.parse(await readFile('public/data/catalog.json', 'utf8'));
const pwCatalog = JSON.parse(await readFile('public/data/pathways-catalog.json', 'utf8'));

const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

function injectRoute(html, { title, description, canonical, heading, navLinks, jsonLd }) {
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
      () => `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    );
  }

  const crawlBlock = `<main class="sr-only" aria-hidden="true"><h1>${esc(heading)}</h1><p>${esc(description)}</p><nav>${navLinks
    .map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`)
    .join('')}</nav></main>`;
  out = out.replace('<div id="root"></div>', () => `<div id="root">${crawlBlock}</div>`);
  return out;
}

const topNavLinks = [
  ['/', '申椿诊疗手册 · Sencium Medical Manual'],
  ['/pathways', '临床与手术路径'],
  ['/appendices', '实验室正常参考值与医学换算'],
  ...catalog.chapters.map((c) => [`/chapters/${c.id}`, c.title]),
];

// 1. Enrich root index.html with crawlable nav fallback
await writeFile(
  'dist/index.html',
  injectRoute(template, {
    title: '申椿诊疗手册 · Sencium Medical Manual',
    description: '整理常见疾病的症状体征、检查诊断与常规治疗参考，附临床与手术路径及实验室正常参考值检索。',
    canonical: `${ORIGIN}/`,
    heading: '申椿诊疗手册 · Sencium Medical Manual',
    navLinks: topNavLinks,
  })
);

const urls = [`${ORIGIN}/`, `${ORIGIN}/pathways`, `${ORIGIN}/appendices`];

// 2. Pathways directory route
await mkdir('dist/pathways', { recursive: true });
await writeFile(
  'dist/pathways/index.html',
  injectRoute(template, {
    title: '临床与手术路径 · 申椿诊疗手册 · Sencium Medical Manual',
    description: '常见病种住院与外科手术临床路径，整理适用对象、术前准备、手术日处理、抗菌药物及出院标准。',
    canonical: `${ORIGIN}/pathways`,
    heading: '临床与手术路径',
    navLinks: [
      ['/', '申椿诊疗手册'],
      ...pwCatalog.pathways.slice(0, 60).map((pw) => [`/pathways/${pw.id}`, `${pw.t}临床路径`]),
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      url: `${ORIGIN}/pathways`,
      name: '临床与手术路径 · 申椿诊疗手册',
      inLanguage: 'zh-CN',
      publisher: { '@id': 'https://sencium.org/#organization' },
    },
  })
);

// 2. Appendices route
await mkdir('dist/appendices', { recursive: true });
await writeFile(
  'dist/appendices/index.html',
  injectRoute(template, {
    title: '实验室正常参考值与医学换算 · 申椿诊疗手册 · Sencium Medical Manual',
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

// 3. All 23 Organ-System Chapters
for (const ch of catalog.chapters) {
  const canonical = `${ORIGIN}/chapters/${ch.id}`;
  urls.push(canonical);
  const chTopics = catalog.topics.filter((t) => t.ch === ch.id);
  const outPath = join('dist', 'chapters', ch.id, 'index.html');
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(
    outPath,
    injectRoute(template, {
      title: `${ch.title} · 申椿诊疗手册 · Sencium Medical Manual`,
      description: `${ch.title}临床参考条目目录，检索常见症状体征、检查诊断与治疗处理。`,
      canonical,
      heading: ch.title,
      navLinks: [
        ['/', '申椿诊疗手册'],
        ...chTopics.slice(0, 60).map((t) => [`/topics/${t.id}`, t.t]),
      ],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        url: canonical,
        name: `${ch.title} · 申椿诊疗手册`,
        inLanguage: 'zh-CN',
        publisher: { '@id': 'https://sencium.org/#organization' },
      },
    })
  );
}

// 4. Add topic & clinical pathway URLs to sitemap.xml and emit robots.txt
for (const t of catalog.topics) {
  urls.push(`${ORIGIN}/topics/${t.id}`);
}
for (const pw of pwCatalog.pathways) {
  urls.push(`${ORIGIN}/pathways/${pw.id}`);
}

await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sencium.org/schemas/sitemap/0.9">\n'
    .replace('www.sencium.org', 'www.sitemaps.org') +
    urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n') +
    '\n</urlset>\n'
);

await writeFile(
  'dist/robots.txt',
  `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`
);

console.log(`Built med SEO pages & sitemap (${urls.length} URLs).`);
