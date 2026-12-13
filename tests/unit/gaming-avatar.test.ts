import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearGamingAvatarCacheForTests,
  handleGamingAvatarRequest,
} from '@/src/server/gamingAvatarProxy';

afterEach(() => {
  clearGamingAvatarCacheForTests();
});

describe('gamingAvatarProxy', () => {
  it('resolves character icons directly from wiki API and proxies image bytes with Referer', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('genshin-impact.fandom.com/api.php')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '447943': {
                  title: 'File:Zibai Icon.png',
                  imageinfo: [
                    {
                      thumburl:
                        'https://static.wikia.nocookie.net/gensin-impact/images/2/22/Zibai_Icon.png/revision/latest/scale-to-width-down/128?cb=2026',
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.startsWith('https://static.wikia.nocookie.net/')) {
        expect((init?.headers as Record<string, string>)?.Referer).toBe(
          'https://genshin-impact.fandom.com/',
        );
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { 'Content-Type': 'image/webp' },
        });
      }

      return new Response('Not found', { status: 404 });
    });

    const response = await handleGamingAvatarRequest(
      new Request('http://localhost/api/gaming/avatar?gameId=genshin-impact&name=Zibai'),
      { fetchImpl: fetchMock as unknown as typeof fetch, nowMs: 1_797_000_000_000 },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('Cache-Control')).toContain('max-age=604800');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it('rejects SVG payloads and oversized image responses to prevent XSS and memory DoS', async () => {
    const wikiPayload = JSON.stringify({
      query: {
        pages: {
          '1': {
            title: 'File:Test Icon.png',
            imageinfo: [{ thumburl: 'https://static.wikia.nocookie.net/test/images/Test_Icon.png' }],
          },
        },
      },
    });

    const svgFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.php')) return new Response(wikiPayload, { status: 200, headers: { 'Content-Type': 'application/json' } });
      return new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    });

    const svgResponse = await handleGamingAvatarRequest(
      new Request('http://localhost/api/gaming/avatar?gameId=genshin-impact&name=SvgTest'),
      { fetchImpl: svgFetch as unknown as typeof fetch },
    );
    expect(svgResponse.status).toBe(404);

    const hugeFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.php')) return new Response(wikiPayload, { status: 200, headers: { 'Content-Type': 'application/json' } });
      return new Response(new Uint8Array(2 * 1024 * 1024 + 16), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    });

    const hugeResponse = await handleGamingAvatarRequest(
      new Request('http://localhost/api/gaming/avatar?gameId=genshin-impact&name=HugeTest'),
      { fetchImpl: hugeFetch as unknown as typeof fetch },
    );
    expect(hugeResponse.status).toBe(413);
  });

  it('falls back to MediaWiki file search when character name differs from file title (e.g. Dan Heng IL)', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('prop=imageinfo') && url.includes('Character_Dan_Heng_IL_Icon.png')) {
        return new Response(
          JSON.stringify({
            query: { pages: { '-1': { missing: '' } } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('list=search')) {
        return new Response(
          JSON.stringify({
            query: {
              search: [
                { title: 'File:Character Dan Heng • Imbibitor Lunae Icon.png' },
                { title: 'File:Character Dan Heng Icon.png' },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('prop=imageinfo') && url.includes('Imbibitor')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '24500': {
                  title: 'File:Character Dan Heng • Imbibitor Lunae Icon.png',
                  imageinfo: [
                    {
                      thumburl:
                        'https://static.wikia.nocookie.net/houkai-star-rail/images/2/2a/Character_Dan_Heng_IL_Icon.png/revision/latest/scale-to-width-down/128',
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('https://static.wikia.nocookie.net/')) {
        return new Response(new Uint8Array([9, 8]), {
          status: 200,
          headers: { 'Content-Type': 'image/webp' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    const response = await handleGamingAvatarRequest(
      new Request('http://localhost/api/gaming/avatar?gameId=honkai-star-rail&name=Dan%20Heng%20IL'),
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
  });

  it('rejects unsupported gameIds and returns 404 cleanly when no character icon exists', async () => {
    const badGame = await handleGamingAvatarRequest(
      new Request('http://localhost/api/gaming/avatar?gameId=unknown-game&name=Foo'),
    );
    expect(badGame.status).toBe(400);

    const missingFetch = vi.fn(async () =>
      new Response(JSON.stringify({ query: { pages: { '-1': { missing: '' } }, search: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const notFound = await handleGamingAvatarRequest(
      new Request('http://localhost/api/gaming/avatar?gameId=genshin-impact&name=UnknownUnit999'),
      { fetchImpl: missingFetch as unknown as typeof fetch },
    );
    expect(notFound.status).toBe(404);
  });
});
