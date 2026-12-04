import { CODE_RE } from './room-logic.ts';

/** The prerendered room page (web/scripts/prerender.mjs), served for every /r/<code>. */
export const SHELL_PATH = '/r/_shell';
const SITE = 'Guti Arena';
const OG_IMAGE = '/og/guti-arena.png';

type Lang = 'bn' | 'en';

/** What a link preview (WhatsApp, Messenger, Telegram) shows for a room link. */
export function roomPreview(code: string, lang: Lang): { title: string; description: string } {
  if (code === 'NEW') {
    return lang === 'en'
      ? {
          title: `Make a game room | ${SITE}`,
          description: 'Make a room, send the link to friends and play Sholo Guti together.',
        }
      : {
          title: `খেলার রুম বানান | ${SITE}`,
          description: 'রুম বানিয়ে বন্ধুদের লিংক পাঠান, তারপর একসঙ্গে ষোলো গুটি খেলুন।',
        };
  }
  return lang === 'en'
    ? {
        title: `Join my game, room ${code} | ${SITE}`,
        description: `Tap to join room ${code} and play Sholo Guti in your browser. Free, no sign-up.`,
      }
    : {
        title: `আমার খেলায় যোগ দাও, রুম ${code} | ${SITE}`,
        description: `রুম ${code}-এ যোগ দিতে ট্যাপ করুন, ব্রাউজারেই ষোলো গুটি খেলুন। বিনা মূল্যে, অ্যাকাউন্ট ছাড়াই।`,
      };
}

/** `/r/<code>` → the upper-cased code, `NEW`, or null when it can't be a room. */
export function roomCodeOf(pathname: string): string | null {
  const m = pathname.match(/^\/r\/([A-Za-z]+)\/?$/);
  const code = m?.[1]?.toUpperCase();
  return code && (code === 'NEW' || CODE_RE.test(code)) ? code : null;
}

/**
 * The room shell with this room's title and share preview. The room itself is not looked up:
 * a preview must not wake a Durable Object. An impossible code gets 404 (the app says so too).
 */
export function roomPage(shell: Response, url: URL): Response {
  const code = roomCodeOf(url.pathname);
  const lang: Lang = url.searchParams.get('lang') === 'en' ? 'en' : 'bn';
  const headers = new Headers(shell.headers);
  // The shell is the same for every room, but the page is not: keep shared caches from mixing them.
  headers.set('cache-control', 'public, max-age=0, must-revalidate');
  headers.delete('etag');
  // Rooms are private games, not pages to find. Crawlable (link previews), never indexed.
  headers.set('x-robots-tag', 'noindex');
  const status = !shell.ok ? shell.status : code ? 200 : 404;
  const out = new Response(shell.body, { status, headers });
  if (!code || !shell.ok) return out;

  const { title, description } = roomPreview(code, lang);
  const page = `${url.origin}/r/${code === 'NEW' ? 'new' : code}`;
  const image = `${url.origin}${OG_IMAGE}`;
  const meta: [string, string, string][] = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', SITE],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', page],
    ['property', 'og:locale', lang === 'en' ? 'en_US' : 'bn_BD'],
    ['property', 'og:image', image],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
  ];
  const tags = meta
    .map(([k, v, c]) => `<meta data-prerender ${k}="${v}" content="${escapeAttr(c)}">`)
    .join('');
  return new HTMLRewriter()
    .on('title', { element: (e) => void e.setInnerContent(title) })
    .on('head', { element: (e) => void e.append(tags, { html: true }) })
    .transform(out);
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
