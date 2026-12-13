import type {
  GamingNewsScheduleOverride,
  GamingPostCategory,
  GamingPostGameId,
  GamingPostItem,
  GamingPostSource,
  GamingPostsSnapshot,
} from '../types/gamingPosts.ts';

export const GAMING_POSTS_REFRESH_MS = 15 * 60_000;
export const GAMING_POSTS_PARTIAL_REFRESH_MS = 2 * 60_000;
export const GAMING_POST_SCHEDULES_CACHE_KEY = 'lifecalc.gamingPostSchedules';
export const GAMING_POSTS_CACHE_KEY = 'lifecalc.gamingPostsCache';
export const GAMING_SCHEDULES_UPDATED_EVENT = 'lifecalc:gaming-schedules-updated';
export const GAMING_POSTS_UPDATED_EVENT = 'lifecalc:gaming-posts-updated';

export const HOYOLAB_NEWS_API_BASE = 'https://bbs-api-os.hoyolab.com/community/post/wapi/getNewsList';
export const HOYOLAB_POST_FULL_URL = 'https://bbs-api-os.hoyolab.com/community/post/wapi/getPostFull';
export const WUWA_NEWS_API_URL = 'https://hw-media-cdn-mingchao.kurogame.com/akiwebsite/website2.0/json/G152/en/ArticleMenu.json';
export function getWuWaArticleDetailUrl(articleId: string): string {
  return `https://hw-media-cdn-mingchao.kurogame.com/akiwebsite/website2.0/json/G152/en/article/${encodeURIComponent(articleId)}.json`;
}
export const WUWA_YOUTUBE_CHANNEL_ID = 'UC0Bi5KMcECRVYis5Gb_ZYZQ';
export const WUWA_YOUTUBE_ATOM_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${WUWA_YOUTUBE_CHANNEL_ID}`;
export const WUWA_YOUTUBE_INNERTUBE_BROWSE_URL = 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false';
export const WUWA_YOUTUBE_VIDEOS_PARAMS = 'EgZ2aWRlb3PyBgQKAjoA';
export const WUWA_YOUTUBE_POSTS_PARAMS = 'EgVwb3N0c_IGBAoCSgA%3D';
export const WUWA_YOUTUBE_LIVE_PARAMS = 'EgdzdHJlYW1z8gYECgJ6AA%3D%3D';
export const WUWA_YOUTUBE_VIDEOS_URL = 'https://www.youtube.com/@WutheringWaves/videos?hl=en';
export const WUWA_YOUTUBE_POSTS_URL = 'https://www.youtube.com/@WutheringWaves/posts?hl=en';

export interface GamingPostGameMeta {
  gameId: GamingPostGameId;
  title: string;
  shortTitle: string;
  accent: 'genshin' | 'zzz' | 'wuwa' | 'hsr';
  source: GamingPostSource;
  sourceLabel: string;
  hoyolabGids?: number;
}

export const GAMING_POSTS_GAMES: readonly GamingPostGameMeta[] = [
  {
    gameId: 'genshin-impact',
    title: 'Genshin Impact',
    shortTitle: 'Genshin',
    accent: 'genshin',
    source: 'hoyolab',
    sourceLabel: 'HoYoLAB',
    hoyolabGids: 2,
  },
  {
    gameId: 'zenless-zone-zero',
    title: 'Zenless Zone Zero',
    shortTitle: 'ZZZ',
    accent: 'zzz',
    source: 'hoyolab',
    sourceLabel: 'HoYoLAB',
    hoyolabGids: 8,
  },
  {
    gameId: 'wuthering-waves',
    title: 'Wuthering Waves',
    shortTitle: 'WuWa',
    accent: 'wuwa',
    source: 'kurogames',
    sourceLabel: 'Kuro Games',
  },
  {
    gameId: 'honkai-star-rail',
    title: 'Honkai: Star Rail',
    shortTitle: 'HSR',
    accent: 'hsr',
    source: 'hoyolab',
    sourceLabel: 'HoYoLAB',
    hoyolabGids: 6,
  },
];

export const GAMING_POSTS_GAME_BY_ID: Record<GamingPostGameId, GamingPostGameMeta> = {
  'genshin-impact': GAMING_POSTS_GAMES[0],
  'zenless-zone-zero': GAMING_POSTS_GAMES[1],
  'wuthering-waves': GAMING_POSTS_GAMES[2],
  'honkai-star-rail': GAMING_POSTS_GAMES[3],
};

const VALID_GAME_IDS = new Set<GamingPostGameId>([
  'genshin-impact',
  'zenless-zone-zero',
  'wuthering-waves',
  'honkai-star-rail',
]);

const VALID_CATEGORIES = new Set<GamingPostCategory>(['notice', 'event', 'info']);
const VALID_SOURCES = new Set<GamingPostSource>(['hoyolab', 'kurogames', 'youtube']);
const CATEGORY_PRIORITY: Record<GamingPostCategory, number> = {
  notice: 3,
  event: 2,
  info: 1,
};
const SOURCE_PRIORITY: Record<GamingPostSource, number> = {
  hoyolab: 3,
  kurogames: 3,
  youtube: 1,
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanPostTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 240);
}

function normalizeSafeImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
  if (!/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return undefined;
  return trimmed;
}

function extractHoYoLabImageUrl(entry: Record<string, unknown>, post: Record<string, unknown>): string | undefined {
  if (Array.isArray(entry.cover_list)) {
    for (const cover of entry.cover_list) {
      const candidate = isPlainRecord(cover) ? normalizeSafeImageUrl(cover.url) : undefined;
      if (candidate) return candidate;
    }
  }
  const directCover = normalizeSafeImageUrl(post.cover);
  if (directCover) return directCover;
  if (Array.isArray(entry.image_list)) {
    for (const image of entry.image_list) {
      const candidate = isPlainRecord(image) ? normalizeSafeImageUrl(image.url) : undefined;
      if (candidate) return candidate;
    }
  }
  if (Array.isArray(post.images)) {
    for (const image of post.images) {
      const candidate = normalizeSafeImageUrl(image);
      if (candidate) return candidate;
    }
  }
  return undefined;
}

function extractKuroCoverImageUrl(entry: Record<string, unknown>): string | undefined {
  const suggestCover = normalizeSafeImageUrl(entry.suggestCover);
  if (suggestCover) return suggestCover;
  const html = typeof entry.articleContent === 'string' ? entry.articleContent : '';
  if (!html) return undefined;
  const imgRe = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  for (const match of html.matchAll(imgRe)) {
    const src = normalizeSafeImageUrl(match[1] ?? match[2]);
    if (src) return src;
  }
  return undefined;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function classifyWuWaPostTitle(title: string): GamingPostCategory {
  if (/\b(event|giveaway|login event|web event|battle rush|fan creation)\b/i.test(title)) {
    return 'event';
  }
  if (/\b(special broadcast|special program|maintenance|patch notes|update notice|convene|known issues|notice)\b/i.test(title)) {
    return 'notice';
  }
  return 'info';
}

function parseYouTubeRelativeTime(text: unknown, nowMs: number): string | null {
  if (typeof text !== 'string') return null;
  const cleaned = text
    .toLowerCase()
    .replace(/^streamed\s+/i, '')
    .replace(/\(edited\)/gi, '')
    .trim();
  if (!cleaned) return null;
  if (cleaned === 'just now' || cleaned.includes('second')) {
    return new Date(nowMs).toISOString();
  }
  const scheduledMatch = /^scheduled for\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(cleaned);
  if (scheduledMatch) {
    const month = Number.parseInt(scheduledMatch[1], 10);
    const day = Number.parseInt(scheduledMatch[2], 10);
    let year = Number.parseInt(scheduledMatch[3], 10);
    if (year < 100) year += 2000;
    const ms = Date.UTC(year, month - 1, day, 11, 0, 0);
    if (Number.isFinite(ms)) return new Date(Math.min(ms, nowMs)).toISOString();
  }
  const match = /(\d+)\s*(mo|months?|y|years?|w|weeks?|d|days?|h|hours?|m|mins?|minutes?)\b/.exec(cleaned);
  if (!match) return null;
  const amount = Number.parseInt(match[1], 10);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const unit = match[2];
  let deltaMs = 0;
  if (unit.startsWith('mo')) deltaMs = amount * 30 * 86_400_000;
  else if (unit.startsWith('y')) deltaMs = amount * 365 * 86_400_000;
  else if (unit.startsWith('w')) deltaMs = amount * 7 * 86_400_000;
  else if (unit.startsWith('d')) deltaMs = amount * 86_400_000;
  else if (unit.startsWith('h')) deltaMs = amount * 3_600_000;
  else deltaMs = amount * 60_000;
  return new Date(nowMs - deltaMs).toISOString();
}

function extractYouTubeInitialData(html: string): Record<string, unknown> | null {
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const jsonStart = start + marker.length;
  const end = html.indexOf(';</script>', jsonStart);
  if (end === -1) return null;
  try {
    const parsed: unknown = JSON.parse(html.slice(jsonStart, end));
    return isPlainRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeDedupTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function parseKuroUtc8DateTime(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(trimmed);
  if (!match) return null;
  const ms = Date.parse(`${match[1]}T${match[2]}+08:00`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function parseHoYoLabNewsList(
  raw: unknown,
  gameId: 'genshin-impact' | 'zenless-zone-zero' | 'honkai-star-rail',
  category: GamingPostCategory,
): GamingPostItem[] {
  if (!isPlainRecord(raw)) return [];
  if (raw.retcode !== 0) return [];
  const data = raw.data;
  if (!isPlainRecord(data) || !Array.isArray(data.list)) return [];

  const meta = GAMING_POSTS_GAME_BY_ID[gameId];
  const items: GamingPostItem[] = [];

  for (const entry of data.list) {
    if (!isPlainRecord(entry) || !isPlainRecord(entry.post)) continue;
    const post = entry.post;
    const rawId = typeof post.post_id === 'string' || typeof post.post_id === 'number'
      ? String(post.post_id).trim()
      : '';
    if (!/^\d+$/.test(rawId)) continue;

    const title = cleanPostTitle(post.subject);
    if (!title) continue;

    const createdAt = typeof post.created_at === 'number'
      ? post.created_at
      : typeof post.created_at === 'string'
        ? Number(post.created_at)
        : Number.NaN;
    if (!Number.isFinite(createdAt) || createdAt <= 0) continue;

    const ms = createdAt > 1e12 ? createdAt : createdAt * 1000;
    const publishedAt = new Date(ms).toISOString();
    const imageUrl = extractHoYoLabImageUrl(entry, post);

    items.push({
      id: `${gameId}:${rawId}`,
      gameId,
      gameShortTitle: meta.shortTitle,
      gameTitle: meta.title,
      category,
      title,
      url: `https://www.hoyolab.com/article/${rawId}`,
      publishedAt,
      source: 'hoyolab',
      ...(imageUrl ? { imageUrl } : {}),
    });
  }

  return items;
}

export function parseWuWaArticleMenu(raw: unknown, maxItems = 18): GamingPostItem[] {
  if (!Array.isArray(raw)) return [];

  const meta = GAMING_POSTS_GAME_BY_ID['wuthering-waves'];
  const byId = new Map<string, GamingPostItem>();

  for (const entry of raw) {
    if (!isPlainRecord(entry)) continue;
    const rawId = typeof entry.articleId === 'number' || typeof entry.articleId === 'string'
      ? String(entry.articleId).trim()
      : '';
    if (!/^\d+$/.test(rawId)) continue;

    const title = cleanPostTitle(entry.articleTitle);
    if (!title) continue;

    const publishedAt = parseKuroUtc8DateTime(entry.startTime) ?? parseKuroUtc8DateTime(entry.createTime);
    if (!publishedAt) continue;

    const articleType = Number(entry.articleType);
    const category: GamingPostCategory = articleType === 59
      ? 'event'
      : articleType === 57
        ? 'info'
        : 'notice';

    const id = `wuthering-waves:${rawId}`;
    const imageUrl = extractKuroCoverImageUrl(entry);
    if (!byId.has(id)) {
      byId.set(id, {
        id,
        gameId: 'wuthering-waves',
        gameShortTitle: meta.shortTitle,
        gameTitle: meta.title,
        category,
        title,
        url: `https://wutheringwaves.kurogames.com/en/main/news/detail/${rawId}`,
        publishedAt,
        source: 'kurogames',
        ...(imageUrl ? { imageUrl } : {}),
      });
    }
  }

  return [...byId.values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, Math.max(1, maxItems));
}

export function parseWuWaYouTubeAtom(xml: string, maxItems = 12): GamingPostItem[] {
  if (typeof xml !== 'string' || !xml.includes('<entry>')) return [];
  const meta = GAMING_POSTS_GAME_BY_ID['wuthering-waves'];
  const items: GamingPostItem[] = [];
  const seen = new Set<string>();

  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const block = match[1];
    const videoId = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(block)?.[1]?.trim() ?? '';
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId) || seen.has(videoId)) continue;

    const rawTitle = /<title>([\s\S]*?)<\/title>/.exec(block)?.[1] ?? '';
    const title = cleanPostTitle(decodeXmlEntities(rawTitle));
    if (!title) continue;

    const rawPublished = /<published>([^<]+)<\/published>/.exec(block)?.[1]?.trim() ?? '';
    const ms = Date.parse(rawPublished);
    if (!Number.isFinite(ms)) continue;

    seen.add(videoId);
    items.push({
      id: `wuthering-waves:yt:${videoId}`,
      gameId: 'wuthering-waves',
      gameShortTitle: meta.shortTitle,
      gameTitle: meta.title,
      category: classifyWuWaPostTitle(title),
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      publishedAt: new Date(ms).toISOString(),
      source: 'youtube',
      imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  }

  return items
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, Math.max(1, maxItems));
}

export function parseWuWaYouTubeBrowseVideos(data: unknown, nowMs = Date.now(), maxItems = 12): GamingPostItem[] {
  if (!isPlainRecord(data)) return [];

  const contents = isPlainRecord(data.contents) ? data.contents : null;
  const browse = contents && isPlainRecord(contents.twoColumnBrowseResultsRenderer)
    ? contents.twoColumnBrowseResultsRenderer
    : null;
  const tabs = browse && Array.isArray(browse.tabs) ? browse.tabs : [];

  let videoEntries: unknown[] = [];
  for (const tab of tabs) {
    if (!isPlainRecord(tab) || !isPlainRecord(tab.tabRenderer)) continue;
    const renderer = tab.tabRenderer;
    if (renderer.selected !== true && renderer.title !== 'Videos' && renderer.title !== 'Live') continue;
    const tabContent = isPlainRecord(renderer.content) ? renderer.content : null;
    const grid = tabContent && isPlainRecord(tabContent.richGridRenderer) ? tabContent.richGridRenderer : null;
    if (grid && Array.isArray(grid.contents)) {
      videoEntries = grid.contents;
      break;
    }
  }

  const meta = GAMING_POSTS_GAME_BY_ID['wuthering-waves'];
  const items: GamingPostItem[] = [];
  const seen = new Set<string>();

  for (const entry of videoEntries) {
    if (!isPlainRecord(entry) || !isPlainRecord(entry.richItemRenderer)) continue;
    const content = isPlainRecord(entry.richItemRenderer.content) ? entry.richItemRenderer.content : null;
    if (!content) continue;

    let videoId = '';
    let title = '';
    let publishedText = '';

    if (isPlainRecord(content.lockupViewModel)) {
      const lv = content.lockupViewModel;
      videoId = typeof lv.contentId === 'string' ? lv.contentId.trim() : '';
      const lvMeta = isPlainRecord(lv.metadata) && isPlainRecord(lv.metadata.lockupMetadataViewModel)
        ? lv.metadata.lockupMetadataViewModel
        : null;
      const titleObj = lvMeta && isPlainRecord(lvMeta.title) ? lvMeta.title : null;
      title = cleanPostTitle(titleObj?.content);
      const innerMeta = lvMeta && isPlainRecord(lvMeta.metadata) && isPlainRecord(lvMeta.metadata.contentMetadataViewModel)
        ? lvMeta.metadata.contentMetadataViewModel
        : null;
      const rows = innerMeta && Array.isArray(innerMeta.metadataRows) ? innerMeta.metadataRows : [];
      for (const row of rows) {
        if (!isPlainRecord(row) || !Array.isArray(row.metadataParts)) continue;
        for (const part of row.metadataParts) {
          if (!isPlainRecord(part) || !isPlainRecord(part.text)) continue;
          const textVal = typeof part.text.content === 'string' ? part.text.content : '';
          if (/\bago\b|just now|scheduled for/i.test(textVal)) publishedText = textVal;
        }
      }
    } else if (isPlainRecord(content.videoRenderer)) {
      const vr = content.videoRenderer;
      videoId = typeof vr.videoId === 'string' ? vr.videoId.trim() : '';
      const titleRuns = isPlainRecord(vr.title) && Array.isArray(vr.title.runs) ? vr.title.runs : [];
      title = cleanPostTitle(titleRuns.map(r => (isPlainRecord(r) && typeof r.text === 'string' ? r.text : '')).join(''));
      publishedText = isPlainRecord(vr.publishedTimeText) && typeof vr.publishedTimeText.simpleText === 'string'
        ? vr.publishedTimeText.simpleText
        : '';
    }

    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId) || seen.has(videoId) || !title) continue;
    const publishedAt = parseYouTubeRelativeTime(publishedText, nowMs);
    if (!publishedAt) continue;

    seen.add(videoId);
    items.push({
      id: `wuthering-waves:yt:${videoId}`,
      gameId: 'wuthering-waves',
      gameShortTitle: meta.shortTitle,
      gameTitle: meta.title,
      category: classifyWuWaPostTitle(title),
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      publishedAt,
      source: 'youtube',
      imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  }

  return items
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, Math.max(1, maxItems));
}

export function parseWuWaYouTubeVideosHtml(html: string, nowMs = Date.now(), maxItems = 12): GamingPostItem[] {
  const data = extractYouTubeInitialData(html);
  return parseWuWaYouTubeBrowseVideos(data, nowMs, maxItems);
}

function extractYouTubeCommunityImageUrl(post: Record<string, unknown>): string | undefined {
  const attachment = isPlainRecord(post.backstageAttachment) ? post.backstageAttachment : null;
  if (!attachment) return undefined;

  const extractThumbs = (imageRenderer: unknown): string | undefined => {
    if (!isPlainRecord(imageRenderer) || !isPlainRecord(imageRenderer.image)) return undefined;
    const thumbs = Array.isArray(imageRenderer.image.thumbnails) ? imageRenderer.image.thumbnails : [];
    for (let i = thumbs.length - 1; i >= 0; i -= 1) {
      const thumb = thumbs[i];
      const url = isPlainRecord(thumb) ? normalizeSafeImageUrl(thumb.url) : undefined;
      if (url) return url;
    }
    return undefined;
  };

  const single = extractThumbs(attachment.backstageImageRenderer);
  if (single) return single;

  if (isPlainRecord(attachment.postMultiImageRenderer) && Array.isArray(attachment.postMultiImageRenderer.images)) {
    for (const imgEntry of attachment.postMultiImageRenderer.images) {
      if (!isPlainRecord(imgEntry)) continue;
      const candidate = extractThumbs(imgEntry.backstageImageRenderer);
      if (candidate) return candidate;
    }
  }
  return undefined;
}

export function parseWuWaYouTubeBrowsePosts(data: unknown, nowMs = Date.now(), maxItems = 10): GamingPostItem[] {
  if (!isPlainRecord(data)) return [];

  const contents = isPlainRecord(data.contents) ? data.contents : null;
  const browse = contents && isPlainRecord(contents.twoColumnBrowseResultsRenderer)
    ? contents.twoColumnBrowseResultsRenderer
    : null;
  const tabs = browse && Array.isArray(browse.tabs) ? browse.tabs : [];

  let postEntries: unknown[] = [];
  for (const tab of tabs) {
    if (!isPlainRecord(tab) || !isPlainRecord(tab.tabRenderer)) continue;
    const renderer = tab.tabRenderer;
    if (renderer.selected !== true && renderer.title !== 'Posts' && renderer.title !== 'Community') continue;
    const tabContent = isPlainRecord(renderer.content) ? renderer.content : null;
    const sectionList = tabContent && isPlainRecord(tabContent.sectionListRenderer)
      ? tabContent.sectionListRenderer
      : null;
    const sections = sectionList && Array.isArray(sectionList.contents) ? sectionList.contents : [];
    const firstSection = sections[0];
    if (isPlainRecord(firstSection) && isPlainRecord(firstSection.itemSectionRenderer) && Array.isArray(firstSection.itemSectionRenderer.contents)) {
      postEntries = firstSection.itemSectionRenderer.contents;
      break;
    }
  }

  const meta = GAMING_POSTS_GAME_BY_ID['wuthering-waves'];
  const items: GamingPostItem[] = [];
  const seen = new Set<string>();

  for (const entry of postEntries) {
    if (!isPlainRecord(entry) || !isPlainRecord(entry.backstagePostThreadRenderer)) continue;
    const thread = entry.backstagePostThreadRenderer;
    const postHolder = isPlainRecord(thread.post) ? thread.post : null;
    const post = postHolder && isPlainRecord(postHolder.backstagePostRenderer)
      ? postHolder.backstagePostRenderer
      : null;
    if (!post) continue;

    const postId = typeof post.postId === 'string' ? post.postId.trim() : '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(postId) || seen.has(postId)) continue;

    const runs = isPlainRecord(post.contentText) && Array.isArray(post.contentText.runs)
      ? post.contentText.runs
      : [];
    const rawText = runs.map(r => (isPlainRecord(r) && typeof r.text === 'string' ? r.text : '')).join('');
    const lines = rawText
      .split(/\r?\n/)
      .map(line => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    // Skip bare salutations like "Dear Rovers," when a real body line follows.
    const headline = /^dear\s+rovers[,!:]?$/i.test(lines[0]) && lines.length > 1
      ? cleanPostTitle(lines[1])
      : cleanPostTitle(lines[0]);
    if (!headline) continue;

    const timeRuns = isPlainRecord(post.publishedTimeText) && Array.isArray(post.publishedTimeText.runs)
      ? post.publishedTimeText.runs
      : [];
    const timeText = timeRuns.map(r => (isPlainRecord(r) && typeof r.text === 'string' ? r.text : '')).join('');
    const publishedAt = parseYouTubeRelativeTime(timeText, nowMs);
    if (!publishedAt) continue;

    seen.add(postId);
    const imageUrl = extractYouTubeCommunityImageUrl(post);
    items.push({
      id: `wuthering-waves:ytpost:${postId}`,
      gameId: 'wuthering-waves',
      gameShortTitle: meta.shortTitle,
      gameTitle: meta.title,
      category: classifyWuWaPostTitle(headline),
      title: headline,
      url: `https://www.youtube.com/post/${postId}`,
      publishedAt,
      source: 'youtube',
      ...(imageUrl ? { imageUrl } : {}),
    });
  }

  return items
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, Math.max(1, maxItems));
}

export function parseWuWaYouTubePostsHtml(html: string, nowMs = Date.now(), maxItems = 10): GamingPostItem[] {
  const data = extractYouTubeInitialData(html);
  return parseWuWaYouTubeBrowsePosts(data, nowMs, maxItems);
}

export function mergeGamingPosts(
  lists: readonly (readonly GamingPostItem[])[],
  maxPerGame = 15,
): GamingPostItem[] {
  const dedupedById = new Map<string, GamingPostItem>();
  for (const list of lists) {
    for (const item of list) {
      const existing = dedupedById.get(item.id);
      if (!existing || CATEGORY_PRIORITY[item.category] > CATEGORY_PRIORITY[existing.category]) {
        dedupedById.set(item.id, item);
      }
    }
  }

  // Also collapse exact title duplicates within the same game (e.g. website notice cross-posted on YouTube).
  const dedupedByTitle = new Map<string, GamingPostItem>();
  for (const item of dedupedById.values()) {
    const titleKey = `${item.gameId}::${normalizeDedupTitle(item.title)}`;
    const existing = dedupedByTitle.get(titleKey);
    if (!existing) {
      dedupedByTitle.set(titleKey, item);
      continue;
    }
    const itemWins =
      SOURCE_PRIORITY[item.source] > SOURCE_PRIORITY[existing.source]
      || (SOURCE_PRIORITY[item.source] === SOURCE_PRIORITY[existing.source]
        && Date.parse(item.publishedAt) > Date.parse(existing.publishedAt));
    const winner = itemWins ? item : existing;
    const loser = itemWins ? existing : item;
    const mergedImage = winner.imageUrl ?? loser.imageUrl;
    dedupedByTitle.set(titleKey, mergedImage && !winner.imageUrl ? { ...winner, imageUrl: mergedImage } : winner);
  }

  const perGame = new Map<GamingPostGameId, GamingPostItem[]>();
  for (const item of dedupedByTitle.values()) {
    const bucket = perGame.get(item.gameId) ?? [];
    bucket.push(item);
    perGame.set(item.gameId, bucket);
  }

  const balanced: GamingPostItem[] = [];
  for (const bucket of perGame.values()) {
    bucket.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    balanced.push(...bucket.slice(0, Math.max(1, maxPerGame)));
  }

  return balanced.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function isValidScheduleOverride(value: unknown): value is GamingNewsScheduleOverride {
  if (!isPlainRecord(value)) return false;
  if (!VALID_GAME_IDS.has(value.gameId as GamingPostGameId)) return false;
  if (value.version !== undefined && (typeof value.version !== 'string' || !value.version.trim())) return false;
  if (value.livestreamAt !== undefined && (typeof value.livestreamAt !== 'string' || !Number.isFinite(Date.parse(value.livestreamAt)))) return false;
  if (value.phase2StartAt !== undefined && (typeof value.phase2StartAt !== 'string' || !Number.isFinite(Date.parse(value.phase2StartAt)))) return false;
  if (value.nextUpdateAt !== undefined && (typeof value.nextUpdateAt !== 'string' || !Number.isFinite(Date.parse(value.nextUpdateAt)))) return false;
  if (value.nextUpdateEndAt !== undefined && (typeof value.nextUpdateEndAt !== 'string' || !Number.isFinite(Date.parse(value.nextUpdateEndAt)))) return false;
  if (
    value.bannerStarts !== undefined
    && (!Array.isArray(value.bannerStarts) || !value.bannerStarts.every((d) => typeof d === 'string' && Number.isFinite(Date.parse(d))))
  ) {
    return false;
  }
  if (typeof value.sourceTitle !== 'string' || !value.sourceTitle) return false;
  if (typeof value.sourceUrl !== 'string' || !/^https:\/\//.test(value.sourceUrl)) return false;
  if (typeof value.detectedAt !== 'string' || !Number.isFinite(Date.parse(value.detectedAt))) return false;
  return true;
}

function isValidGamingPostItem(post: unknown): post is GamingPostItem {
  if (!isPlainRecord(post)) return false;
  if (typeof post.id !== 'string' || !post.id) return false;
  if (!VALID_GAME_IDS.has(post.gameId as GamingPostGameId)) return false;
  if (typeof post.gameShortTitle !== 'string' || !post.gameShortTitle) return false;
  if (typeof post.gameTitle !== 'string' || !post.gameTitle) return false;
  if (!VALID_CATEGORIES.has(post.category as GamingPostCategory)) return false;
  if (typeof post.title !== 'string' || !post.title) return false;
  if (typeof post.url !== 'string' || !/^https:\/\//.test(post.url)) return false;
  if (typeof post.publishedAt !== 'string' || !Number.isFinite(Date.parse(post.publishedAt))) return false;
  if (!VALID_SOURCES.has(post.source as GamingPostSource)) return false;
  if (post.imageUrl !== undefined && !normalizeSafeImageUrl(post.imageUrl)) return false;
  return true;
}

export function isValidGamingPostsSnapshot(value: unknown): value is GamingPostsSnapshot {
  if (!isPlainRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.fetchedAt !== 'string' || !Number.isFinite(Date.parse(value.fetchedAt))) return false;
  if (typeof value.cached !== 'boolean') return false;
  if (value.warning !== undefined && typeof value.warning !== 'string') return false;
  if (!Array.isArray(value.sources) || !Array.isArray(value.posts)) return false;
  if (value.schedules !== undefined && (!Array.isArray(value.schedules) || !value.schedules.every(isValidScheduleOverride))) {
    return false;
  }

  for (const src of value.sources) {
    if (!isPlainRecord(src)) return false;
    if (!VALID_GAME_IDS.has(src.gameId as GamingPostGameId)) return false;
    if (!VALID_SOURCES.has(src.source as GamingPostSource)) return false;
    if (typeof src.ok !== 'boolean' || typeof src.count !== 'number' || !Number.isFinite(src.count)) return false;
  }

  for (const post of value.posts) {
    if (!isValidGamingPostItem(post)) return false;
  }

  return true;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function stripHtmlToPlainText(raw: string): string {
  return decodeXmlEntities(
    raw
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|tr|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractHoYoLabPostBody(raw: unknown): string {
  if (!isPlainRecord(raw) || raw.retcode !== 0 || !isPlainRecord(raw.data)) return '';
  const dataPost = raw.data.post;
  if (!isPlainRecord(dataPost)) return '';
  const postObj = isPlainRecord(dataPost.post) ? dataPost.post : dataPost;

  const chunks: string[] = [];
  if (typeof postObj.structured_content === 'string' && postObj.structured_content.trim()) {
    try {
      const blocks: unknown = JSON.parse(postObj.structured_content);
      if (Array.isArray(blocks)) {
        for (const block of blocks) {
          if (isPlainRecord(block) && typeof block.insert === 'string') {
            chunks.push(block.insert);
          }
        }
      }
    } catch {
      // Fall back to HTML content field below.
    }
  }
  const structuredText = chunks.join('');
  if (structuredText.trim()) return structuredText.replace(/\u00a0/g, ' ').trim();
  if (typeof postObj.content === 'string' && postObj.content.trim()) {
    return stripHtmlToPlainText(postObj.content);
  }
  return '';
}

export function extractKuroArticleBody(raw: unknown): string {
  if (!isPlainRecord(raw)) return '';
  const html = typeof raw.articleContent === 'string'
    ? raw.articleContent
    : isPlainRecord(raw.data) && typeof raw.data.articleContent === 'string'
      ? raw.data.articleContent
      : '';
  return html ? stripHtmlToPlainText(html) : '';
}

export function isScheduleCandidatePostTitle(title: string): boolean {
  const isScheduleTopic = /\b(?:exclusive channel|signal search|event wish|event warp|featured resonator|convene|indelible coterie|chronicled wish|phase\s*(?:1|2|i|ii|ⅰ|ⅱ)|second\s+half)\b/i.test(title)
    || /\bversion\s+\d+\.\d+.*(?:update|maintenance|details|events?\s+preview|patch\s+notes|special\s+program|special\s+broadcast|version\s+preview)\b/i.test(title)
    || /\bversion\s+preview\b.*\bversion\s+\d+\.\d+/i.test(title)
    || /featured resonator\/weapon convene/i.test(title);
  if (!isScheduleTopic) return false;
  const isNoiseTopic = /\b(?:wallpaper|fan\s*art|creator|photography|giveaway|sweepstakes|quiz|merch|cosplay|concert|orchestra|submission|discussion\s+room)\b/i.test(title);
  return !isNoiseTopic || /\b(?:exclusive channel|event wish|event warp|convene|maintenance|update\s+details)\b/i.test(title);
}

/** Synchronously extract livestream completion schedule from an official YouTube broadcast VOD. */
export function parseScheduleFromYouTubeBroadcast(
  post: Pick<GamingPostItem, 'id' | 'gameId' | 'title' | 'url' | 'publishedAt' | 'source'>,
): GamingNewsScheduleOverride | null {
  if (post.source !== 'youtube' || !post.id.includes(':yt:')) return null;
  if (/\b(?:teaser|trailer|pv|highlight|ost|ep|scheduled\s+to\s+air|in\s+one\s+hour)\b/i.test(post.title)) {
    return null;
  }
  if (!/\b(?:preview\s+special\s+broadcast|special\s+program)\b/i.test(post.title)) {
    return null;
  }
  const versionMatch = /\b(?:Version|Ver\.?|v)\s*(\d+\.\d+)\b/i.exec(post.title);
  const version = versionMatch?.[1];
  if (!version) return null;

  return {
    gameId: post.gameId,
    version,
    livestreamAt: post.publishedAt,
    sourceTitle: post.title,
    sourceUrl: post.url,
    detectedAt: post.publishedAt,
  };
}

function pad2Num(n: number): string {
  return String(n).padStart(2, '0');
}

function buildUtc8IsoFromParts(year: number, month: number, day: number, hour = 12, minute = 0, second = 0): string | null {
  if (year < 2024 || year > 2035 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;
  const iso = `${year}-${pad2Num(month)}-${pad2Num(day)}T${pad2Num(hour)}:${pad2Num(minute)}:${pad2Num(second)}+08:00`;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  const check = new Date(parsed + 8 * 3_600_000);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) {
    return null;
  }
  return iso;
}

interface ParsedTimestampMatch {
  iso: string;
  index: number;
  endIndex: number;
}

function extractNumericTimestamps(text: string): ParsedTimestampMatch[] {
  const matches: ParsedTimestampMatch[] = [];
  const re = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/g;
  for (const m of text.matchAll(re)) {
    const iso = buildUtc8IsoFromParts(
      Number.parseInt(m[1], 10),
      Number.parseInt(m[2], 10),
      Number.parseInt(m[3], 10),
      m[4] !== undefined ? Number.parseInt(m[4], 10) : 12,
      m[5] !== undefined ? Number.parseInt(m[5], 10) : 0,
      m[6] !== undefined ? Number.parseInt(m[6], 10) : 0,
    );
    if (iso && m.index !== undefined) {
      matches.push({ iso, index: m.index, endIndex: m.index + m[0].length });
    }
  }
  if (matches.length > 0) return matches;

  // Fallback for English prose dates like "January 1, 2027 12:00" or "Dec 3, 2026".
  const monthRe = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(\d{4})(?:[,\s]+(?:at\s+)?(\d{1,2}):(\d{2}))?/gi;
  for (const m of text.matchAll(monthRe)) {
    const month = MONTH_INDEX[m[1].toLowerCase()];
    if (!month) continue;
    const iso = buildUtc8IsoFromParts(
      Number.parseInt(m[3], 10),
      month,
      Number.parseInt(m[2], 10),
      m[4] !== undefined ? Number.parseInt(m[4], 10) : 12,
      m[5] !== undefined ? Number.parseInt(m[5], 10) : 0,
    );
    if (iso && m.index !== undefined) {
      matches.push({ iso, index: m.index, endIndex: m.index + m[0].length });
    }
  }
  return matches;
}

function isRangeSeparatorBetween(text: string, firstEnd: number, secondStart: number): boolean {
  if (secondStart <= firstEnd || secondStart - firstEnd > 40) return false;
  const gap = text.slice(firstEnd, secondStart);
  return /[-–—~]|(?:\bto\b)/i.test(gap);
}

function isPrecededByAfterUpdate(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 55), index);
  return /(?:after|following)\s+(?:the\s+)?(?:version\s+\d+\.\d+\s+|v?\d+\.\d+\s+)?(?:update|maintenance)\s*[-–—~]?\s*$/i.test(before);
}

export function parseOfficialScheduleFromArticle(
  post: Pick<GamingPostItem, 'gameId' | 'title' | 'url' | 'publishedAt'>,
  bodyText: string,
): GamingNewsScheduleOverride | null {
  const combined = `${post.title}\n${bodyText}`;
  const versionMatch = /\b(?:Version|Ver\.?|v)\s*(\d+\.\d+)\b/i.exec(post.title)
    ?? /\b(?:Version|Ver\.?)\s*(\d+\.\d+)\b/i.exec(bodyText.slice(0, 800));
  const version = versionMatch?.[1];

  const timestamps = extractNumericTimestamps(bodyText);
  const isVersionPreviewRecap = Boolean(version) && /\bversion\s+preview\b/i.test(post.title);
  const isSpecialProgramTitle = Boolean(version)
    && /\b(?:special\s+program|preview\s+special\s+broadcast|special\s+broadcast)\b/i.test(post.title)
    && !/\b(?:discussion\s+room|giveaway|sweepstakes|contest)\b/i.test(post.title);

  if (timestamps.length === 0 && !isVersionPreviewRecap && !isSpecialProgramTitle) {
    return null;
  }

  const isPhase2Title = /(?:phase\s*(?:ii|2|ⅱ)|second\s+half|indelible coterie)/i.test(post.title);
  const isBannerNotice = /\b(?:exclusive channel|signal search|event wish|event warp|featured resonator|convene|indelible coterie|chronicled wish)\b/i.test(combined);
  const isUpdateNotice = /\bversion\s+\d+\.\d+\b.*\b(?:maintenance|update\s+details|update\s+notice)\b/i.test(post.title);

  let livestreamAt: string | undefined;
  let phase2StartAt: string | undefined;
  const bannerStarts: string[] = [];
  let nextUpdateAt: string | undefined;
  let nextUpdateEndAt: string | undefined;

  if (isSpecialProgramTitle) {
    const streamSectionRe = /\b(?:special\s+program|special\s+broadcast|premiere|livestream|live\s+stream|broadcast)\b/gi;
    for (const m of bodyText.matchAll(streamSectionRe)) {
      if (m.index === undefined) continue;
      const nearby = timestamps.find((ts) => ts.index > m.index! && ts.index - m.index! <= 200);
      if (nearby) {
        livestreamAt = nearby.iso;
        break;
      }
    }
    if (!livestreamAt && timestamps.length === 1 && !/\b(?:release|launch|update)\b/i.test(post.title)) {
      livestreamAt = timestamps[0].iso;
    }
    if (!livestreamAt && /\b(?:recap|summary|replay|special\s+broadcast)\b/i.test(post.title)) {
      livestreamAt = post.publishedAt;
    }
  } else if (isVersionPreviewRecap) {
    livestreamAt = post.publishedAt;
  }

  if (isPhase2Title) {
    for (let i = 0; i < timestamps.length; i += 1) {
      const current = timestamps[i];
      const next = timestamps[i + 1];
      if (isPrecededByAfterUpdate(bodyText, current.index)) continue;
      if (next && isRangeSeparatorBetween(bodyText, current.endIndex, next.index)) {
        const diffDays = (Date.parse(next.iso) - Date.parse(current.iso)) / 86_400_000;
        if (diffDays >= 5 && diffDays <= 35) {
          phase2StartAt = current.iso;
          break;
        }
      }
    }
  } else {
    // Scan explicit "Phase II / Phase 2 / Second Half" headings within a combined notice body.
    const phase2SectionRe = /\b(?:phase\s*(?:ii|2|ⅱ)|second\s+half)\b/gi;
    for (const m of bodyText.matchAll(phase2SectionRe)) {
      if (m.index === undefined) continue;
      const nearby = timestamps.find((ts) => ts.index > m.index! && ts.index - m.index! <= 280 && !isPrecededByAfterUpdate(bodyText, ts.index));
      if (nearby) {
        phase2StartAt = nearby.iso;
        break;
      }
    }
  }

  if (isBannerNotice) {
    for (let i = 0; i < timestamps.length; i += 1) {
      const current = timestamps[i];
      const next = timestamps[i + 1];
      if (isPrecededByAfterUpdate(bodyText, current.index)) continue;
      if (next && isRangeSeparatorBetween(bodyText, current.endIndex, next.index)) {
        const diffDays = (Date.parse(next.iso) - Date.parse(current.iso)) / 86_400_000;
        if (diffDays >= 5 && diffDays <= 35 && !bannerStarts.includes(current.iso)) {
          bannerStarts.push(current.iso);
        }
      }
    }
  }

  if (isUpdateNotice) {
    const maintRe = /\b(?:maintenance|update\s+time)\b[\s\S]{0,120}?(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*[-–—~]\s*(?:(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+)?(\d{1,2}):(\d{2}))?/i.exec(bodyText);
    if (maintRe) {
      const startIso = buildUtc8IsoFromParts(
        Number.parseInt(maintRe[1], 10),
        Number.parseInt(maintRe[2], 10),
        Number.parseInt(maintRe[3], 10),
        Number.parseInt(maintRe[4], 10),
        Number.parseInt(maintRe[5], 10),
      );
      if (startIso) {
        nextUpdateAt = startIso;
        if (maintRe[9] !== undefined && maintRe[10] !== undefined) {
          const endIso = buildUtc8IsoFromParts(
            maintRe[6] ? Number.parseInt(maintRe[6], 10) : Number.parseInt(maintRe[1], 10),
            maintRe[7] ? Number.parseInt(maintRe[7], 10) : Number.parseInt(maintRe[2], 10),
            maintRe[8] ? Number.parseInt(maintRe[8], 10) : Number.parseInt(maintRe[3], 10),
            Number.parseInt(maintRe[9], 10),
            Number.parseInt(maintRe[10], 10),
          );
          if (endIso) nextUpdateEndAt = endIso;
        }
      }
    }
  }

  if (!livestreamAt && !phase2StartAt && bannerStarts.length === 0 && !nextUpdateAt) {
    return null;
  }

  return {
    gameId: post.gameId,
    ...(version ? { version } : {}),
    ...(livestreamAt ? { livestreamAt } : {}),
    ...(phase2StartAt ? { phase2StartAt } : {}),
    ...(bannerStarts.length > 0 ? { bannerStarts: bannerStarts.slice(0, 6) } : {}),
    ...(nextUpdateAt ? { nextUpdateAt } : {}),
    ...(nextUpdateEndAt ? { nextUpdateEndAt } : {}),
    sourceTitle: post.title,
    sourceUrl: post.url,
    detectedAt: post.publishedAt,
  };
}

export function readCachedGamingNewsSchedules(): GamingNewsScheduleOverride[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GAMING_POST_SCHEDULES_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidScheduleOverride);
  } catch {
    return [];
  }
}

export function writeCachedGamingNewsSchedules(schedules: readonly GamingNewsScheduleOverride[]): void {
  if (typeof window === 'undefined') return;
  try {
    const valid = schedules.filter(isValidScheduleOverride);
    window.localStorage.setItem(GAMING_POST_SCHEDULES_CACHE_KEY, JSON.stringify(valid));
    window.dispatchEvent(new CustomEvent(GAMING_SCHEDULES_UPDATED_EVENT, { detail: valid }));
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function readCachedGamingPosts(): GamingPostItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GAMING_POSTS_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidGamingPostItem);
  } catch {
    return [];
  }
}

export function writeCachedGamingPosts(posts: readonly GamingPostItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const valid = posts.filter(isValidGamingPostItem).slice(0, 60);
    window.localStorage.setItem(GAMING_POSTS_CACHE_KEY, JSON.stringify(valid));
    window.dispatchEvent(new CustomEvent(GAMING_POSTS_UPDATED_EVENT, { detail: valid }));
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

const MYT_TIMEZONE = 'Asia/Singapore';

function getMytCalendarDateKey(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MYT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const y = parts.find(p => p.type === 'year')?.value ?? '';
  const m = parts.find(p => p.type === 'month')?.value ?? '';
  const d = parts.find(p => p.type === 'day')?.value ?? '';
  return `${y}-${m}-${d}`;
}

export function formatGamingPostDate(iso: string, nowMs = Date.now()): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const dateKey = getMytCalendarDateKey(ms);
  const todayKey = getMytCalendarDateKey(nowMs);
  if (dateKey === todayKey) return 'Today';
  const yesterdayKey = getMytCalendarDateKey(nowMs - 86_400_000);
  if (dateKey === yesterdayKey) return 'Yesterday';

  const sameYear = dateKey.slice(0, 4) === todayKey.slice(0, 4);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: MYT_TIMEZONE,
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(new Date(ms));
}

export function formatGamingPostFullDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const dateStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: MYT_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
  return `${dateStr} MYT`;
}
