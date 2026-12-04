import { describe, expect, it } from 'vitest';
import { roomCodeOf, roomPage, roomPreview } from '../src/room-page.ts';

const SHELL =
  '<!doctype html><html><head><title data-prerender>খেলার রুম | Guti Arena</title></head><body><div id="root"></div></body></html>';
const shell = () =>
  new Response(SHELL, {
    headers: {
      'content-type': 'text/html',
      etag: '"x"',
      'content-security-policy': "default-src 'self'",
    },
  });

describe('room page', () => {
  it('reads room codes from paths', () => {
    expect(roomCodeOf('/r/bcdfg')).toBe('BCDFG');
    expect(roomCodeOf('/r/BCDFG/')).toBe('BCDFG');
    expect(roomCodeOf('/r/new')).toBe('NEW');
    expect(roomCodeOf('/r/AEIOU')).toBeNull();
    expect(roomCodeOf('/r/BCDF')).toBeNull();
    expect(roomCodeOf('/r/BCDFG/x')).toBeNull();
  });

  it("puts the room's title and preview in the shell", async () => {
    const res = roomPage(shell(), new URL('https://example.com/r/bcdfg'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    expect(res.headers.get('etag')).toBeNull();
    expect(res.headers.get('content-security-policy')).toBe("default-src 'self'");
    const html = await res.text();
    const { title } = roomPreview('BCDFG', 'bn');
    expect(html).toContain(`<title data-prerender>${title}</title>`);
    expect(html).toContain('property="og:url" content="https://example.com/r/BCDFG"');
    expect(html).toContain('property="og:image" content="https://example.com/og/guti-arena.png"');
  });

  it('previews in English with ?lang=en', async () => {
    const html = await roomPage(shell(), new URL('https://example.com/r/BCDFG?lang=en')).text();
    expect(html).toContain('Join my game, room BCDFG');
    expect(html).toContain('content="en_US"');
  });

  it('answers 404 for a code no room can have', async () => {
    const res = roomPage(shell(), new URL('https://example.com/r/AEIOU'));
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('og:title');
  });
});
