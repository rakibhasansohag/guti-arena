import { useSyncExternalStore } from 'react';
import gameBn from './game.bn.ts';
import gameEn from './game.en.ts';
import landingBn from './landing.bn.ts';
import landingEn from './landing.en.ts';
import roomBn from './room.bn.ts';
import roomEn from './room.en.ts';

export type Lang = 'bn' | 'en';
export type Dict = Record<string, string>;

const dictionaries = {
  landing: { bn: landingBn, en: landingEn },
  game: { bn: gameBn, en: gameEn },
  room: { bn: roomBn, en: roomEn },
} satisfies Record<string, Record<Lang, Dict>>;

export type Namespace = keyof typeof dictionaries;

const KEY = 'lang';
const listeners = new Set<() => void>();

const inBrowser = typeof document !== 'undefined';

/** English pages live under this prefix (`/en/how-to-play`); the rest of the site is Bangla. */
export const EN_PREFIX = '/en';

/** The path under `/en`, or null when `pathname` is not an English page. */
export function stripEn(pathname: string): string | null {
  if (pathname === EN_PREFIX) return '/';
  return pathname.startsWith(`${EN_PREFIX}/`) ? pathname.slice(EN_PREFIX.length) : null;
}

/** Pages that have an `/en` copy; the rest (rooms) keep one URL in both languages. */
const BOTH = /^\/(how-to-play(\/[a-z-]+)?|play|rooms)?$/;

/** The same page's path in `lang`: under `/en` for English where there is a copy. */
export function pathIn(lang: Lang, pathname: string): string {
  const base = stripEn(pathname) ?? pathname;
  return lang === 'en' && BOTH.test(base) ? EN_PREFIX + (base === '/' ? '/' : base) : base;
}

/**
 * An `/en/...` page is English; then a `?lang=bn|en` link wins and is remembered; otherwise the
 * stored choice; default Bangla. Both URL forms are remembered for the pages that have no `/en` copy.
 */
function readLang(): Lang {
  if (!inBrowser) return 'bn'; // build-time prerender: see `prerenderIn`
  if (stripEn(location.pathname) !== null) {
    store('en');
    return 'en';
  }
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'bn' || fromUrl === 'en') {
    store(fromUrl);
    return fromUrl;
  }
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'bn';
  } catch {
    return 'bn';
  }
}

function store(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // private mode or blocked storage: the choice lasts for this page only
  }
}

let current: Lang = readLang();
if (inBrowser) {
  document.documentElement.lang = current;
  // An English reader on a Bangla URL (or an old `?lang=en` link) moves to the English URL
  // before the router starts, so the address and a copied link match the page.
  const to = pathIn(current, location.pathname);
  if (to !== location.pathname) {
    const query = new URLSearchParams(location.search);
    query.delete('lang');
    const q = query.toString();
    history.replaceState(history.state, '', `${to}${q ? `?${q}` : ''}${location.hash}`);
  }
}

export const getLang = (): Lang => current;

/** Build-time only: the language the prerender renders the next page in. */
export function prerenderIn(lang: Lang): void {
  current = lang;
}

export function setLang(lang: Lang): void {
  current = lang;
  document.documentElement.lang = lang;
  store(lang);
  for (const l of listeners) l();
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    // A prerendered page is in its URL's language, which is `current` on first load (the
    // prerender's guard renders fresh when the visitor's language differs).
    () => current,
  );
}

/** `t('key', { name: 'Rakib' })` fills `{name}` in the string. Falls back to English, then the key. */
export function useT(namespace: Namespace) {
  const lang = useLang();
  const dict: Dict = dictionaries[namespace][lang];
  const fallback: Dict = dictionaries[namespace].en;
  return (key: string, vars?: Record<string, string | number>): string => {
    const text = dict[key] ?? fallback[key] ?? key;
    return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : text;
  };
}
