// Writes static HTML for the public pages so crawlers get real content.
// Runs after `vite build` and `vite build --ssr`; see the web build script.
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const ssr = `${web}dist-ssr/entry-server.js`;
const { render } = await import(pathToFileURL(ssr).href);

// Inline the one stylesheet (about 8 KB gzipped): first paint then needs only the HTML.
let template = await readFile(`${web}dist/index.html`, 'utf8');
const sheet = template.match(/<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/);
if (!sheet) throw new Error('stylesheet link not found in dist/index.html');
const css = await readFile(`${web}dist${sheet[1]}`, 'utf8');
template = template.replace(sheet[0], () => `<style>${css}</style>`);
// The app script is started by the guard below instead of the tag Vite wrote.
const entry = template.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/);
if (!entry) throw new Error('module script not found in dist/index.html');
template = template.replace(entry[0], '');
// Bangla faces on the first screen: found only after layout otherwise, which made the headline
// (often the largest paint) wait for a late font swap.
const assets = await readdir(`${web}dist/assets`);
const fonts = ['baloo-da-2-bengali-800', 'anek-bangla-bengali-400']
  .map((face) => assets.find((f) => f.startsWith(`${face}-normal-`) && f.endsWith('.woff2')))
  .filter(Boolean)
  .map((f) => `<link rel="preload" href="/assets/${f}" as="font" type="font/woff2" crossorigin>`);
template = template.replace(
  '<meta charset="UTF-8" />',
  `<meta charset="UTF-8" />\n    ${fonts.join('\n    ')}`,
);
const HEAD_TAG = /<title>[\s\S]*?<\/title>|<meta [^>]*>|<link [^>]*>/g;

// Cloudflare serves /how-to-play from how-to-play.html; index.html is also the SPA fallback.
const GUIDES = [
  'four-colours',
  'three-corners',
  'sholo-guti',
  'quick-guti',
  'lau-kata-kati',
  'bagh-chal',
  'crossroads',
  'big-field',
]; // web/src/share/guides.ts
const pages = [
  ['/', 'index.html'],
  ['/how-to-play', 'how-to-play.html'],
  ...GUIDES.map((slug) => [`/how-to-play/${slug}`, `how-to-play/${slug}.html`]),
  ['/play', 'play.html'],
  ['/rooms', 'rooms.html'],
  // The room page while it connects, for any /r/<code>. The Worker serves it (src/index.ts in
  // worker/) with that room's title and share preview. Rendered for a code no room uses.
  ['/r/BBBBB', 'r/_shell.html', { shell: true }],
];
// Every page but the room shell again in English under /en (`EN_PREFIX` in src/i18n), so
// crawlers and link previews get English HTML. `/en` is served from en/index.html.
for (const [route, file, opts] of [...pages]) {
  if (!opts?.shell) pages.push([`/en${route === '/' ? '/' : route}`, `en/${file}`, { lang: 'en' }]);
}
await mkdir(`${web}dist/how-to-play`, { recursive: true });
await mkdir(`${web}dist/r`, { recursive: true });
await mkdir(`${web}dist/en/how-to-play`, { recursive: true });

const scriptHashes = [];
for (const [route, file, { shell = false, lang = 'bn' } = {}] of pages) {
  const html = await render(route);
  // Tagged so the guard below can drop them when React renders this route fresh.
  const head = (html.match(HEAD_TAG) ?? [])
    .map((tag) => tag.replace(/^<(\w+)/, '<$1 data-prerender'))
    .join('\n    ');
  const body = html.replace(HEAD_TAG, '');
  // A page is prerendered in its URL's language (Bangla, or English under /en). When the fallback serves another route, the visitor reads English,
  // or a `?game=` link asks /play for another board, clear it and its head tags before first
  // paint and start the app at once. Otherwise the page is already readable and its links work,
  // so the app script waits for `load`: on a slow phone the hero paints before React parses and
  // hydrates. A shell (the room page, any code) is never hydrated: it stays on screen, marked
  // `data-shell` for main.tsx, until the app renders over it, and the app starts at once.
  const match = shell ? 'true' : `location.pathname===${JSON.stringify(route)}&&!q.has('game')`;
  // An /en page is English whatever was stored (its URL says so); a Bangla page is cleared for a
  // visitor who reads English.
  const other = lang === 'en' ? '' : "||l==='en'";
  const guard = `<script>(function(){var r=document.getElementById('root'),q=new URLSearchParams(location.search),l;try{l=q.get('lang')||localStorage.getItem('lang')}catch(e){}var fresh=!(${match})${other};if(fresh){r.replaceChildren();document.querySelectorAll('[data-prerender]').forEach(function(n){n.remove()});document.title='Guti Arena'}${shell ? "else r.setAttribute('data-shell','');" : ''}function go(){var s=document.createElement('script');s.type='module';s.crossOrigin='';s.src=${JSON.stringify(entry[1])};document.head.appendChild(s)}if(${shell ? 'true' : 'fresh'}||document.readyState==='complete')go();else addEventListener('load',go,{once:true})})()</script>`;
  scriptHashes.push(`'sha256-${createHash('sha256').update(guard.slice(8, -9)).digest('base64')}'`);
  const out = template
    .replace('<html lang="bn">', `<html lang="${lang}">`)
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace('</head>', `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${body}</div>${guard}`);
  if ((!shell && !out.includes('<h1')) || !out.includes('<title data-prerender>'))
    throw new Error(`prerender of ${route} is missing its h1 or title`);
  await writeFile(`${web}dist/${file}`, out);
  console.log(`prerendered ${route} -> dist/${file} (${out.length} bytes)`);
}

// The guard scripts embed the hashed entry file name, so their CSP hashes change every build.
// Turnstile needs its own script, frames and connections (developers.cloudflare.com/turnstile/reference/content-security-policy/).
const TURNSTILE = 'https://challenges.cloudflare.com';
// Cloudflare Web Analytics, which Cloudflare injects into every page on this zone.
const INSIGHTS = 'https://static.cloudflareinsights.com';
const INSIGHTS_REPORT = 'https://cloudflareinsights.com';
const csp = [
  "default-src 'self'",
  `script-src 'self' ${scriptHashes.join(' ')} ${TURNSTILE} ${INSIGHTS}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${TURNSTILE} ${INSIGHTS_REPORT}`,
  `frame-src ${TURNSTILE}`,
  "worker-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
await appendFile(
  `${web}dist/_headers`,
  `
/*
  Content-Security-Policy: ${csp}
`,
);
console.log('wrote Content-Security-Policy to dist/_headers');
