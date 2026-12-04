import { describe, expect, it } from 'vitest';
import { withNonce } from '../src/nonce.ts';

const CSP = "default-src 'self'; script-src 'self' 'sha256-abc'; style-src 'self'";
const page = (type = 'text/html; charset=utf-8') =>
  new Response('<!doctype html><p>hi</p>', {
    headers: { 'content-type': type, 'content-security-policy': CSP, etag: '"x"' },
  });

describe('withNonce', () => {
  it('adds a fresh nonce to a page’s script-src and keeps the rest', async () => {
    const a = withNonce(page());
    const b = withNonce(page());
    const csp = a.headers.get('content-security-policy')!;
    expect(csp).toMatch(/script-src 'nonce-[A-Za-z0-9+/]{22}==' 'self' 'sha256-abc';/);
    expect(csp).toContain("style-src 'self'");
    expect(csp).not.toBe(b.headers.get('content-security-policy'));
    expect(a.headers.get('etag')).toBeNull();
    expect(await a.text()).toBe('<!doctype html><p>hi</p>');
  });

  it('leaves files and pages without a policy alone', () => {
    const js = page('text/javascript');
    expect(withNonce(js)).toBe(js);
    const bare = new Response('x', { headers: { 'content-type': 'text/html' } });
    expect(withNonce(bare)).toBe(bare);
  });
});
