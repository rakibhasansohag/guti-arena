/**
 * Cloudflare injects an inline script into HTML pages (JavaScript detections, part of Bot Fight
 * Mode). Its text changes on every request, so no CSP hash can allow it; Cloudflare instead adds
 * the nonce it finds in the page's Content-Security-Policy header to the scripts it injects
 * (developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/).
 * Our own inline scripts stay allowed by their hashes (web/scripts/prerender.mjs).
 */
export function withNonce(res: Response): Response {
  const csp = res.headers.get('content-security-policy');
  if (!csp?.includes('script-src') || !res.headers.get('content-type')?.includes('text/html')) {
    return res;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...bytes));
  const headers = new Headers(res.headers);
  headers.set('content-security-policy', csp.replace('script-src', `script-src 'nonce-${nonce}'`));
  // A page is only good with its own nonce: never answer a later visit with 304 and an old body.
  headers.delete('etag');
  headers.delete('last-modified');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
