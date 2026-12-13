type GamingAvatarGameId =
  | 'genshin-impact'
  | 'zenless-zone-zero'
  | 'wuthering-waves'
  | 'honkai-star-rail';

interface WikiAvatarRule {
  apiBase: string;
  referer: string;
  buildCandidateFiles: (name: string) => string[];
  buildSearchQuery: (name: string) => string;
  pickSearchTitle: (titles: string[], rawName: string) => string | null;
}

interface CachedAvatarResolution {
  imageUrl: string | null;
  expiresAt: number;
}

const AVATAR_RESOLVE_TIMEOUT_MS = 8000;
const AVATAR_CACHE_HIT_TTL_MS = 24 * 60 * 60 * 1000;
const AVATAR_CACHE_MISS_TTL_MS = 10 * 60 * 1000;
const AVATAR_CACHE_MAX_ENTRIES = 250;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
]);
const AVATAR_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const avatarResolutionCache = new Map<string, CachedAvatarResolution>();

function sanitizeCharacterName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function toUnderscoreTitle(value: string): string {
  return value.trim().replace(/\s+/g, '_');
}

function stripColonsAndSymbols(value: string): string {
  return value.replace(/[:•★・·]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function dedupeStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function extractNameTokens(name: string): string[] {
  return stripColonsAndSymbols(name)
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

const WIKI_AVATAR_RULES: Record<GamingAvatarGameId, WikiAvatarRule> = {
  'genshin-impact': {
    apiBase: 'https://genshin-impact.fandom.com/api.php',
    referer: 'https://genshin-impact.fandom.com/',
    buildCandidateFiles: (name) => {
      const clean = stripColonsAndSymbols(name);
      return dedupeStrings([
        `File:${toUnderscoreTitle(name)}_Icon.png`,
        `File:${toUnderscoreTitle(clean)}_Icon.png`,
      ]);
    },
    buildSearchQuery: (name) => `${stripColonsAndSymbols(name)} Icon`,
    pickSearchTitle: (titles, rawName) => {
      const tokens = extractNameTokens(rawName);
      return (
        titles.find(
          (title) =>
            /^File:.*Icon\.png$/i.test(title) &&
            !/Weapon|Artifact|Item|Food|Constellation|Talent|Card|Preview/i.test(title) &&
            tokens.every((token) => title.toLowerCase().includes(token)),
        ) ?? null
      );
    },
  },
  'zenless-zone-zero': {
    apiBase: 'https://zenless-zone-zero.fandom.com/api.php',
    referer: 'https://zenless-zone-zero.fandom.com/',
    buildCandidateFiles: (name) => {
      const clean = stripColonsAndSymbols(name);
      return dedupeStrings([
        `File:Agent_${toUnderscoreTitle(name)}_Icon.png`,
        `File:Agent_${toUnderscoreTitle(clean)}_Icon.png`,
      ]);
    },
    buildSearchQuery: (name) => `Agent ${stripColonsAndSymbols(name)} Icon`,
    pickSearchTitle: (titles, rawName) => {
      const tokens = extractNameTokens(rawName);
      return (
        titles.find(
          (title) =>
            /^File:Agent\b.*Icon\.png$/i.test(title) &&
            tokens.every((token) => title.toLowerCase().includes(token)),
        ) ?? null
      );
    },
  },
  'wuthering-waves': {
    apiBase: 'https://wutheringwaves.fandom.com/api.php',
    referer: 'https://wutheringwaves.fandom.com/',
    buildCandidateFiles: (name) => {
      const clean = stripColonsAndSymbols(name);
      return dedupeStrings([
        `File:Resonator_${toUnderscoreTitle(clean)}.png`,
        `File:Resonator_${toUnderscoreTitle(name)}.png`,
      ]);
    },
    buildSearchQuery: (name) => `Resonator ${stripColonsAndSymbols(name)}`,
    pickSearchTitle: (titles, rawName) => {
      const tokens = extractNameTokens(rawName);
      return (
        titles.find(
          (title) =>
            /^File:Resonator\b.*\.(?:png|webp|jpe?g)$/i.test(title) &&
            !/Preview|Card|Full/i.test(title) &&
            tokens.every((token) => title.toLowerCase().includes(token)),
        ) ?? null
      );
    },
  },
  'honkai-star-rail': {
    apiBase: 'https://honkai-star-rail.fandom.com/api.php',
    referer: 'https://honkai-star-rail.fandom.com/',
    buildCandidateFiles: (name) => {
      const clean = stripColonsAndSymbols(name);
      return dedupeStrings([
        `File:Character_${toUnderscoreTitle(name)}_Icon.png`,
        `File:Character_${toUnderscoreTitle(clean)}_Icon.png`,
      ]);
    },
    buildSearchQuery: (name) => `${stripColonsAndSymbols(name)} Icon`,
    pickSearchTitle: (titles) =>
      titles.find(
        (title) =>
          /^File:Character\b.*Icon\.png$/i.test(title) &&
          !/Currency Wars|Voyage/i.test(title),
      ) ?? null,
  },
};

function isAllowedAvatarCdnUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      (parsed.hostname === 'static.wikia.nocookie.net' ||
        parsed.hostname.endsWith('.fandom.com'))
    );
  } catch {
    return false;
  }
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return null;
  }
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    return buffer.byteLength <= maxBytes ? buffer : null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function setCachedAvatarResolution(key: string, entry: CachedAvatarResolution): void {
  if (avatarResolutionCache.size >= AVATAR_CACHE_MAX_ENTRIES) {
    const oldestKey = avatarResolutionCache.keys().next().value;
    if (oldestKey !== undefined) {
      avatarResolutionCache.delete(oldestKey);
    }
  }
  avatarResolutionCache.set(key, entry);
}

async function fetchWikiImageUrlForTitles(
  rule: WikiAvatarRule,
  titles: readonly string[],
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<string | null> {
  if (titles.length === 0) return null;
  const queryUrl = `${rule.apiBase}?action=query&titles=${encodeURIComponent(
    titles.join('|'),
  )}&redirects=1&prop=imageinfo&iiprop=url&iiurlwidth=128&format=json`;
  const response = await fetchImpl(queryUrl, {
    headers: { 'User-Agent': 'LifeCalc/1.0' },
    signal,
  });
  if (!response.ok) return null;
  const json = (await response.json()) as {
    query?: {
      pages?: Record<
        string,
        { imageinfo?: Array<{ thumburl?: string; url?: string }> }
      >;
    };
  };
  const pages = Object.values(json.query?.pages ?? {});
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const candidate = info?.thumburl || info?.url;
    if (candidate && isAllowedAvatarCdnUrl(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function searchWikiAvatarFileTitle(
  rule: WikiAvatarRule,
  characterName: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<string | null> {
  const searchUrl = `${rule.apiBase}?action=query&list=search&srnamespace=6&srsearch=${encodeURIComponent(
    rule.buildSearchQuery(characterName),
  )}&srlimit=6&format=json`;
  const response = await fetchImpl(searchUrl, {
    headers: { 'User-Agent': 'LifeCalc/1.0' },
    signal,
  });
  if (!response.ok) return null;
  const json = (await response.json()) as {
    query?: { search?: Array<{ title?: string }> };
  };
  const titles = (json.query?.search ?? [])
    .map((item) => item.title ?? '')
    .filter(Boolean);
  return rule.pickSearchTitle(titles, characterName);
}

export async function resolveGamingCharacterAvatarUrl(
  gameId: GamingAvatarGameId,
  characterName: string,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<string | null> {
  const rule = WIKI_AVATAR_RULES[gameId];
  const cleanName = sanitizeCharacterName(characterName);
  if (!rule || !cleanName || cleanName.length > 80) return null;

  const nowMs = options.nowMs ?? Date.now();
  const cacheKey = `${gameId}::${cleanName.toLowerCase()}`;
  const cached = avatarResolutionCache.get(cacheKey);
  if (cached && cached.expiresAt > nowMs) {
    return cached.imageUrl;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AVATAR_RESOLVE_TIMEOUT_MS);

  try {
    let resolvedUrl = await fetchWikiImageUrlForTitles(
      rule,
      rule.buildCandidateFiles(cleanName),
      fetchImpl,
      controller.signal,
    );

    if (!resolvedUrl) {
      const searchedTitle = await searchWikiAvatarFileTitle(
        rule,
        cleanName,
        fetchImpl,
        controller.signal,
      );
      if (searchedTitle) {
        resolvedUrl = await fetchWikiImageUrlForTitles(
          rule,
          [searchedTitle],
          fetchImpl,
          controller.signal,
        );
      }
    }

    setCachedAvatarResolution(cacheKey, {
      imageUrl: resolvedUrl,
      expiresAt:
        nowMs + (resolvedUrl ? AVATAR_CACHE_HIT_TTL_MS : AVATAR_CACHE_MISS_TTL_MS),
    });
    return resolvedUrl;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function clearGamingAvatarCacheForTests(): void {
  avatarResolutionCache.clear();
}

export async function handleGamingAvatarRequest(
  request: Request,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<Response> {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const url = new URL(request.url, 'http://localhost');
  const gameId = url.searchParams.get('gameId') ?? '';
  const name = url.searchParams.get('name') ?? '';

  if (!Object.prototype.hasOwnProperty.call(WIKI_AVATAR_RULES, gameId)) {
    return Response.json({ error: 'Unsupported gameId' }, { status: 400 });
  }

  const cleanName = sanitizeCharacterName(name);
  if (!cleanName || cleanName.length > 80) {
    return Response.json({ error: 'Invalid character name' }, { status: 400 });
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const typedGameId = gameId as GamingAvatarGameId;
  const avatarUrl = await resolveGamingCharacterAvatarUrl(typedGameId, cleanName, {
    fetchImpl,
    nowMs: options.nowMs,
  });
  if (!avatarUrl) {
    return Response.json(
      { error: 'Character avatar not found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rule = WIKI_AVATAR_RULES[typedGameId];
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AVATAR_RESOLVE_TIMEOUT_MS);
  try {
    const imageResponse = await fetchImpl(avatarUrl, {
      headers: {
        'User-Agent': AVATAR_USER_AGENT,
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        Referer: rule.referer,
      },
      signal: controller.signal,
    });
    const mediaType = (imageResponse.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (
      !imageResponse.ok ||
      !ALLOWED_AVATAR_CONTENT_TYPES.has(mediaType) ||
      (imageResponse.url && !isAllowedAvatarCdnUrl(imageResponse.url))
    ) {
      return Response.json(
        { error: 'Avatar image unavailable' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const bytes = await readBoundedBytes(imageResponse, MAX_AVATAR_BYTES);
    if (!bytes) {
      return Response.json(
        { error: 'Avatar image exceeds size limit' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return new Response(bytes as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': mediaType,
        'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch {
    return Response.json(
      { error: 'Avatar image request timed out' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
