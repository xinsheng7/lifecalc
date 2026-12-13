export type GamingPostGameId =
  | 'genshin-impact'
  | 'zenless-zone-zero'
  | 'wuthering-waves'
  | 'honkai-star-rail';

export type GamingPostCategory = 'notice' | 'event' | 'info';

export type GamingPostSource = 'hoyolab' | 'kurogames' | 'youtube';

export interface GamingPostItem {
  id: string;
  gameId: GamingPostGameId;
  gameShortTitle: string;
  gameTitle: string;
  category: GamingPostCategory;
  title: string;
  url: string;
  publishedAt: string;
  source: GamingPostSource;
  imageUrl?: string;
}

export interface GamingPostsSourceStatus {
  gameId: GamingPostGameId;
  source: GamingPostSource;
  ok: boolean;
  count: number;
  error?: string;
}

export interface GamingNewsScheduleOverride {
  gameId: GamingPostGameId;
  /** Patch version detected from the official post (e.g. "3.4", "7.3", "4.0"). */
  version?: string;
  /** Explicit Special Program / livestream ISO timestamp (+08:00). */
  livestreamAt?: string;
  /** Explicit Phase 2 switchover ISO timestamp (+08:00) parsed from a Phase II notice/section. */
  phase2StartAt?: string;
  /** Non-"after update" banner start timestamps (+08:00) parsed from official banner notices. */
  bannerStarts?: string[];
  /** Explicit next version update/maintenance start ISO timestamp (+08:00). */
  nextUpdateAt?: string;
  /** Explicit next version update/maintenance end ISO timestamp (+08:00). */
  nextUpdateEndAt?: string;
  sourceTitle: string;
  sourceUrl: string;
  detectedAt: string;
}

export interface GamingPostsSnapshot {
  version: 1;
  fetchedAt: string;
  cached: boolean;
  warning?: string;
  sources: GamingPostsSourceStatus[];
  posts: GamingPostItem[];
  schedules?: GamingNewsScheduleOverride[];
}
