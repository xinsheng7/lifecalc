import type {
  GamingNewsScheduleOverride,
  GamingPostCategory,
  GamingPostItem,
  GamingPostsSnapshot,
  GamingPostsSourceStatus,
} from '../types/gamingPosts.ts';
import {
  extractHoYoLabPostBody,
  extractKuroArticleBody,
  GAMING_POSTS_GAMES,
  GAMING_POSTS_PARTIAL_REFRESH_MS,
  GAMING_POSTS_REFRESH_MS,
  getWuWaArticleDetailUrl,
  HOYOLAB_NEWS_API_BASE,
  HOYOLAB_POST_FULL_URL,
  isScheduleCandidatePostTitle,
  isValidGamingPostsSnapshot,
  mergeGamingPosts,
  parseHoYoLabNewsList,
  parseOfficialScheduleFromArticle,
  parseScheduleFromYouTubeBroadcast,
  parseWuWaArticleMenu,
  parseWuWaYouTubeAtom,
  parseWuWaYouTubeBrowsePosts,
  parseWuWaYouTubeBrowseVideos,
  parseWuWaYouTubePostsHtml,
  parseWuWaYouTubeVideosHtml,
  WUWA_NEWS_API_URL,
  WUWA_YOUTUBE_ATOM_URL,
  WUWA_YOUTUBE_CHANNEL_ID,
  WUWA_YOUTUBE_INNERTUBE_BROWSE_URL,
  WUWA_YOUTUBE_LIVE_PARAMS,
  WUWA_YOUTUBE_POSTS_PARAMS,
  WUWA_YOUTUBE_POSTS_URL,
  WUWA_YOUTUBE_VIDEOS_PARAMS,
  WUWA_YOUTUBE_VIDEOS_URL,
} from '../utils/gamingPosts.ts';

const HOYOLAB_FEED_TYPES: readonly { type: 1 | 2 | 3; category: GamingPostCategory }[] = [
  { type: 1, category: 'notice' },
  { type: 2, category: 'event' },
  { type: 3, category: 'info' },
];

const UPSTREAM_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const YOUTUBE_INNERTUBE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Origin: 'https://www.youtube.com',
  Referer: 'https://www.youtube.com/',
  'User-Agent': UPSTREAM_HEADERS['User-Agent'],
};

const YOUTUBE_PAGE_HEADERS: Record<string, string> = {
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  Cookie: 'CONSENT=YES+cb',
  'User-Agent': UPSTREAM_HEADERS['User-Agent'],
};

export function createGamingPostsService(provider: typeof fetch = fetch, clock = Date.now) {
  let saved: GamingPostsSnapshot | undefined;
  let pending: Promise<GamingPostsSnapshot> | undefined;
  let retryAt = 0;

  const fetchHoYoLabGame = async (
    gameId: 'genshin-impact' | 'zenless-zone-zero' | 'honkai-star-rail',
    gids: number,
  ): Promise<{ posts: GamingPostItem[]; status: GamingPostsSourceStatus }> => {
    const settled = await Promise.allSettled(
      HOYOLAB_FEED_TYPES.map(async ({ type, category }) => {
        const url = `${HOYOLAB_NEWS_API_BASE}?gids=${gids}&page_size=8&type=${type}`;
        const res = await provider(url, {
          headers: { ...UPSTREAM_HEADERS, 'x-rpc-language': 'en-us' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload: unknown = await res.json();
        return parseHoYoLabNewsList(payload, gameId, category);
      }),
    );

    const lists: GamingPostItem[][] = [];
    let succeededCount = 0;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        succeededCount += 1;
        lists.push(outcome.value);
      }
    }

    if (succeededCount === 0) {
      return {
        posts: [],
        status: { gameId, source: 'hoyolab', ok: false, count: 0, error: 'HoYoLAB feed unreachable' },
      };
    }

    const merged = mergeGamingPosts(lists, 15);
    return {
      posts: merged,
      status: { gameId, source: 'hoyolab', ok: true, count: merged.length },
    };
  };

  const fetchWuWaWebsite = async (now: number): Promise<GamingPostItem[]> => {
    const minuteToken = Math.floor(now / 60_000);
    const res = await provider(`${WUWA_NEWS_API_URL}?t=${minuteToken}`, {
      headers: UPSTREAM_HEADERS,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload: unknown = await res.json();
    return parseWuWaArticleMenu(payload, 15);
  };

  const fetchYouTubeInnertubeBrowse = async (params: string): Promise<unknown> => {
    const res = await provider(WUWA_YOUTUBE_INNERTUBE_BROWSE_URL, {
      method: 'POST',
      headers: YOUTUBE_INNERTUBE_HEADERS,
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20251201.00.00',
            hl: 'en',
            gl: 'US',
          },
        },
        browseId: WUWA_YOUTUBE_CHANNEL_ID,
        params,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const fetchWuWaYouTubeAtom = async (): Promise<GamingPostItem[]> => {
    const atomRes = await provider(WUWA_YOUTUBE_ATOM_URL, {
      headers: { Accept: 'application/atom+xml,application/xml,text/xml', 'User-Agent': UPSTREAM_HEADERS['User-Agent'] },
      signal: AbortSignal.timeout(8_000),
    });
    if (!atomRes.ok) throw new Error(`HTTP ${atomRes.status}`);
    const xml = await atomRes.text();
    return parseWuWaYouTubeAtom(xml, 12);
  };

  const fetchWuWaYouTubeVideos = async (now: number): Promise<GamingPostItem[]> => {
    try {
      const data = await fetchYouTubeInnertubeBrowse(WUWA_YOUTUBE_VIDEOS_PARAMS);
      const parsed = parseWuWaYouTubeBrowseVideos(data, now, 12);
      if (parsed.length > 0) return parsed;
    } catch {
      // Fall through to HTML channel page if Innertube browse fails.
    }

    const htmlRes = await provider(WUWA_YOUTUBE_VIDEOS_URL, {
      headers: YOUTUBE_PAGE_HEADERS,
      signal: AbortSignal.timeout(10_000),
    });
    if (!htmlRes.ok) throw new Error(`HTTP ${htmlRes.status}`);
    const html = await htmlRes.text();
    return parseWuWaYouTubeVideosHtml(html, now, 12);
  };

  const fetchWuWaYouTubeLive = async (now: number): Promise<GamingPostItem[]> => {
    const data = await fetchYouTubeInnertubeBrowse(WUWA_YOUTUBE_LIVE_PARAMS);
    return parseWuWaYouTubeBrowseVideos(data, now, 6);
  };

  const fetchWuWaYouTubePosts = async (now: number): Promise<GamingPostItem[]> => {
    try {
      const data = await fetchYouTubeInnertubeBrowse(WUWA_YOUTUBE_POSTS_PARAMS);
      const parsed = parseWuWaYouTubeBrowsePosts(data, now, 10);
      if (parsed.length > 0) return parsed;
    } catch {
      // Fall through to HTML posts page if Innertube browse fails.
    }

    const htmlRes = await provider(WUWA_YOUTUBE_POSTS_URL, {
      headers: YOUTUBE_PAGE_HEADERS,
      signal: AbortSignal.timeout(10_000),
    });
    if (!htmlRes.ok) throw new Error(`HTTP ${htmlRes.status}`);
    const html = await htmlRes.text();
    return parseWuWaYouTubePostsHtml(html, now, 10);
  };

  const fetchWuWaGame = async (now: number): Promise<{ posts: GamingPostItem[]; status: GamingPostsSourceStatus }> => {
    const settled = await Promise.allSettled([
      fetchWuWaWebsite(now),
      fetchWuWaYouTubeAtom(),
      fetchWuWaYouTubeVideos(now),
      fetchWuWaYouTubeLive(now),
      fetchWuWaYouTubePosts(now),
    ]);

    const websitePosts = settled[0].status === 'fulfilled' ? settled[0].value : [];
    const youtubeLists = settled
      .slice(1)
      .filter((o): o is PromiseFulfilledResult<GamingPostItem[]> => o.status === 'fulfilled')
      .map(o => o.value);
    const youtubeCount = youtubeLists.reduce((sum, list) => sum + list.length, 0);

    const lists: GamingPostItem[][] = [websitePosts, ...youtubeLists];
    const succeededCount = settled.filter(o => o.status === 'fulfilled').length;

    if (succeededCount === 0) {
      return {
        posts: [],
        status: { gameId: 'wuthering-waves', source: 'kurogames', ok: false, count: 0, error: 'Kuro Games feed unreachable' },
      };
    }

    const posts = mergeGamingPosts(lists, 15);
    return {
      posts,
      status: {
        gameId: 'wuthering-waves',
        source: 'kurogames',
        ok: true,
        count: posts.length,
        ...(youtubeCount === 0 ? { error: 'WuWa YouTube updates unreachable' } : {}),
      },
    };
  };

  const fetchArticleSchedule = async (post: GamingPostItem): Promise<GamingNewsScheduleOverride | null> => {
    const rawId = post.id.split(':')[1] ?? '';
    if (!/^\d+$/.test(rawId)) return null;

    if (post.source === 'hoyolab') {
      const res = await provider(`${HOYOLAB_POST_FULL_URL}?post_id=${rawId}`, {
        headers: { ...UPSTREAM_HEADERS, 'x-rpc-language': 'en-us' },
        signal: AbortSignal.timeout(6_000),
      });
      if (!res.ok) return null;
      const bodyText = extractHoYoLabPostBody(await res.json());
      return parseOfficialScheduleFromArticle(post, bodyText);
    }

    if (post.source === 'kurogames') {
      const res = await provider(getWuWaArticleDetailUrl(rawId), {
        headers: UPSTREAM_HEADERS,
        signal: AbortSignal.timeout(6_000),
      });
      if (!res.ok) return null;
      const bodyText = extractKuroArticleBody(await res.json());
      return parseOfficialScheduleFromArticle(post, bodyText);
    }

    return null;
  };

  const extractSchedulesForPosts = async (posts: readonly GamingPostItem[]): Promise<GamingNewsScheduleOverride[]> => {
    const candidatesByGame = new Map<string, GamingPostItem[]>();
    const directSchedules: GamingNewsScheduleOverride[] = [];

    for (const post of posts) {
      if (post.source === 'youtube') {
        const ytSchedule = parseScheduleFromYouTubeBroadcast(post);
        if (ytSchedule) directSchedules.push(ytSchedule);
        continue;
      }
      if (post.source !== 'hoyolab' && post.source !== 'kurogames') continue;
      if (!isScheduleCandidatePostTitle(post.title)) continue;
      const list = candidatesByGame.get(post.gameId) ?? [];
      if (list.length < 6) {
        list.push(post);
        candidatesByGame.set(post.gameId, list);
      }
    }

    const candidates = Array.from(candidatesByGame.values()).flat();
    if (candidates.length === 0 && directSchedules.length === 0) return [];

    const settled = candidates.length > 0
      ? await Promise.allSettled(candidates.map(fetchArticleSchedule))
      : [];
    const extracted: GamingNewsScheduleOverride[] = [...directSchedules];
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled' && outcome.value) {
        extracted.push(outcome.value);
      }
    }

    const byGameVersion = new Map<string, GamingNewsScheduleOverride>();

    for (const parsed of extracted) {
      const key = `${parsed.gameId}::${parsed.version ?? 'latest'}`;
      const existing = byGameVersion.get(key);
      if (!existing) {
        byGameVersion.set(key, parsed);
        continue;
      }
      const mergedBanners = Array.from(
        new Set([...(existing.bannerStarts ?? []), ...(parsed.bannerStarts ?? [])]),
      ).slice(0, 6);
      const preferNewPhase2 = !existing.phase2StartAt && Boolean(parsed.phase2StartAt);
      byGameVersion.set(key, {
        gameId: parsed.gameId,
        version: existing.version ?? parsed.version,
        ...(existing.livestreamAt || parsed.livestreamAt
          ? { livestreamAt: existing.livestreamAt ?? parsed.livestreamAt }
          : {}),
        ...(existing.phase2StartAt || parsed.phase2StartAt
          ? { phase2StartAt: existing.phase2StartAt ?? parsed.phase2StartAt }
          : {}),
        ...(mergedBanners.length > 0 ? { bannerStarts: mergedBanners } : {}),
        ...(existing.nextUpdateAt || parsed.nextUpdateAt
          ? { nextUpdateAt: existing.nextUpdateAt ?? parsed.nextUpdateAt }
          : {}),
        ...(existing.nextUpdateEndAt || parsed.nextUpdateEndAt
          ? { nextUpdateEndAt: existing.nextUpdateEndAt ?? parsed.nextUpdateEndAt }
          : {}),
        sourceTitle: preferNewPhase2 ? parsed.sourceTitle : existing.sourceTitle,
        sourceUrl: preferNewPhase2 ? parsed.sourceUrl : existing.sourceUrl,
        detectedAt: preferNewPhase2 ? parsed.detectedAt : existing.detectedAt,
      });
    }

    return Array.from(byGameVersion.values());
  };

  const load = (now: number, force: boolean) => {
    const ttlMs = saved?.warning ? GAMING_POSTS_PARTIAL_REFRESH_MS : GAMING_POSTS_REFRESH_MS;
    if (saved && !force && now - Date.parse(saved.fetchedAt) < ttlMs) {
      return Promise.resolve({ ...saved, cached: true });
    }
    if (pending) return pending;

    const task = (async () => {
      const fetchedAt = new Date(now).toISOString();
      const results = await Promise.all(
        GAMING_POSTS_GAMES.map(game =>
          game.source === 'kurogames'
            ? fetchWuWaGame(now)
            : fetchHoYoLabGame(
                game.gameId as 'genshin-impact' | 'zenless-zone-zero' | 'honkai-star-rail',
                game.hoyolabGids ?? 2,
              ),
        ),
      );

      const sources = results.map(r => r.status);
      const anyOk = sources.some(s => s.ok);
      if (!anyOk) {
        throw new Error('Official game news feeds could not be reached right now.');
      }

      const failedNames = sources
        .filter(s => !s.ok)
        .map(s => GAMING_POSTS_GAMES.find(g => g.gameId === s.gameId)?.shortTitle ?? s.gameId);
      const partialNotes = sources
        .filter(s => s.ok && s.error)
        .map(s => s.error!);

      const warningParts: string[] = [];
      if (failedNames.length > 0) {
        warningParts.push(`Could not load latest posts for ${failedNames.join(', ')}. Showing available feeds.`);
      }
      if (partialNotes.length > 0) {
        warningParts.push(`${partialNotes.join('; ')}; showing official website notices only.`);
      }

      const posts = mergeGamingPosts(
        results.map(r => r.posts),
        15,
      );
      const schedules = await extractSchedulesForPosts(posts).catch(() => []);

      const snapshot: GamingPostsSnapshot = {
        version: 1,
        fetchedAt,
        cached: false,
        ...(warningParts.length > 0 ? { warning: warningParts.join(' ') } : {}),
        sources,
        posts,
        ...(schedules.length > 0 ? { schedules } : {}),
      };

      if (!isValidGamingPostsSnapshot(snapshot)) {
        throw new Error('Official game news feed could not be validated.');
      }

      saved = snapshot;
      return snapshot;
    })().finally(() => {
      pending = undefined;
    });

    pending = task;
    return task;
  };

  return async (request: Request) => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const url = new URL(request.url);
    const now = clock();
    if (url.pathname !== '/api/gaming/posts') return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    }
    if ([...url.searchParams].some(([key, value]) => key !== 'refresh' || value !== '1')) {
      return Response.json({ error: 'Invalid gaming posts request.' }, { status: 400, headers });
    }

    try {
      if (now < retryAt) throw new Error('Official game news feeds are temporarily unavailable.');
      const snapshot = await load(now, url.searchParams.get('refresh') === '1');
      return Response.json(snapshot, { headers });
    } catch {
      retryAt = Math.max(retryAt, now + 60_000);
      if (saved) {
        return Response.json(
          { ...saved, cached: true, warning: 'Could not refresh live posts right now. Showing the last fetched feed.' },
          { headers: { ...headers, 'Retry-After': '60' } },
        );
      }
      return Response.json(
        { error: 'Official game news feeds are temporarily unavailable.' },
        { status: 502, headers: { ...headers, 'Retry-After': '60' } },
      );
    }
  };
}

export const handleGamingPostsRequest = createGamingPostsService();
