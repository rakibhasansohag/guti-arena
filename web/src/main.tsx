import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
// Only the scripts we set: Latin from Inter and Baloo 2, Bengali from Anek Bangla and Baloo Da 2.
import '@fontsource/inter/latin-400.css';
import '@fontsource/anek-bangla/bengali-400.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-da-2/bengali-800.css';
import './styles/index.css';
// Before the router starts: it settles the language and may move an English reader to /en.
import './i18n/index.ts';
import { App } from './app.tsx';

const root = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);

// A prerendered page left in place by its guard (scripts/prerender.mjs) matches this URL and
// language: hydrate it. A shell (the room page while it connects) is not this URL's markup:
// render over it. Anything else was cleared: render fresh.
if (root.hasChildNodes() && !root.hasAttribute('data-shell')) hydrateRoot(root, app);
else createRoot(root).render(app);

// The service worker (dist/sw.js, written at build) keeps the app and /play for offline games.
// Registered once the page has loaded, so it never competes with the first paint. It fetches about
// 650 KB once per deploy, so not with Data Saver on.
const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
if (import.meta.env.PROD && 'serviceWorker' in navigator && !saveData) {
  const register = () => void navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (document.readyState === 'complete') register();
  else addEventListener('load', register, { once: true });
}
