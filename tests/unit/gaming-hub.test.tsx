import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameUpdatesSection } from '@/src/components/dashboard/GameUpdatesSection';
import { GamePostsFeed } from '@/src/components/gaming/GamePostsFeed';
import { GAME_UPDATES_CONFIG } from '@/src/data/gameUpdates';
import { createGamingPostsService } from '@/src/server/gamingPostsProxy';
import {
  calculateGamingSpendSummary,
  DEFAULT_MONTHLY_PASS_TRACKERS,
  GAMING_HUB_KEY,
  normalizeGamingHubState,
} from '@/src/state/gamingHub';
import type { GamingPostsSnapshot } from '@/src/types/gamingPosts';
import {
  extractHoYoLabPostBody,
  extractKuroArticleBody,
  mergeGamingPosts,
  parseHoYoLabNewsList,
  parseOfficialScheduleFromArticle,
  parseScheduleFromYouTubeBroadcast,
  parseWuWaArticleMenu,
  parseWuWaYouTubeAtom,
  parseWuWaYouTubePostsHtml,
} from '@/src/utils/gamingPosts';
import {
  calculateMaxPurchasablePasses,
  calculateMonthlyPassStatus,
} from '@/src/utils/monthlyPass';
import { GamingHubPage } from '@/src/views/GamingHubPage';

const MOCK_POSTS_SNAPSHOT: GamingPostsSnapshot = {
  version: 1,
  fetchedAt: '2026-12-11T07:10:00.000Z',
  cached: false,
  sources: [
    { gameId: 'genshin-impact', source: 'hoyolab', ok: true, count: 1 },
    { gameId: 'zenless-zone-zero', source: 'hoyolab', ok: true, count: 1 },
    { gameId: 'wuthering-waves', source: 'kurogames', ok: true, count: 1 },
    { gameId: 'honkai-star-rail', source: 'hoyolab', ok: true, count: 1 },
  ],
  posts: [
    {
      id: 'honkai-star-rail:47753871',
      gameId: 'honkai-star-rail',
      gameShortTitle: 'HSR',
      gameTitle: 'Honkai: Star Rail',
      category: 'info',
      title: 'Honkai: Star Rail Version 4.8 Special Program',
      url: 'https://www.hoyolab.com/article/47753871',
      publishedAt: '2026-12-11T03:40:00.000Z',
      source: 'hoyolab',
    },
    {
      id: 'zenless-zone-zero:47754000',
      gameId: 'zenless-zone-zero',
      gameShortTitle: 'ZZZ',
      gameTitle: 'Zenless Zone Zero',
      category: 'notice',
      title: 'Advanced Bounty: Area Patrol Event Details',
      url: 'https://www.hoyolab.com/article/47754000',
      publishedAt: '2026-12-11T04:00:00.000Z',
      source: 'hoyolab',
    },
    {
      id: 'genshin-impact:47754103',
      gameId: 'genshin-impact',
      gameShortTitle: 'Genshin',
      gameTitle: 'Genshin Impact',
      category: 'event',
      title: 'Version 7.3 Preview Discussion Room',
      url: 'https://www.hoyolab.com/article/47754103',
      publishedAt: '2026-12-10T04:00:00.000Z',
      source: 'hoyolab',
    },
    {
      id: 'wuthering-waves:5813',
      gameId: 'wuthering-waves',
      gameShortTitle: 'WuWa',
      gameTitle: 'Wuthering Waves',
      category: 'notice',
      title: 'Upcoming Events in Wuthering Waves Version 3.8',
      url: 'https://wutheringwaves.kurogames.com/en/main/news/detail/5813',
      publishedAt: '2026-12-02T10:00:00.000Z',
      source: 'kurogames',
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('/api/gaming/posts')) {
        return new Response(JSON.stringify(MOCK_POSTS_SNAPSHOT), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }),
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Gaming Hub calculations', () => {
  it('summarizes monthly, per-patch (42d), and one-time gaming spend in MYR', () => {
    const summary = calculateGamingSpendSummary([
      { id: '1', gameId: 'genshin-impact', name: 'Welkin Moon', amountMyr: 24.9, cycle: 'monthly', active: true },
      { id: '2', gameId: 'genshin-impact', name: 'Battle Pass', amountMyr: 42, cycle: 'patch', active: true },
      { id: '3', gameId: 'wuwa', name: 'Inactive pass', amountMyr: 24.9, cycle: 'monthly', active: false },
      { id: '4', gameId: 'zzz', name: 'Top-up', amountMyr: 100, cycle: 'one-time', active: true },
    ]);
    expect(summary.monthlyRecurringMyr).toBe(54.9);
    expect(summary.annualRecurringMyr).toBe(658.8);
    expect(summary.oneTimeTotalMyr).toBe(100);
    expect(summary.activeCount).toBe(3);
  });

  it('computes HoYoverse monthly pass status, 04:00 UTC+8 reset, 180-day lock, and max top-up simulation', () => {
    expect(DEFAULT_MONTHLY_PASS_TRACKERS).toHaveLength(1);
    const welkin = DEFAULT_MONTHLY_PASS_TRACKERS[0];
    expect(welkin.gameId).toBe('zenless-zone-zero');

    // Benchmark day (2026-12-12 11:46 UTC+8): 207 days, expires 2027-07-07, locked until 2027-01-09
    const dec12 = calculateMonthlyPassStatus(welkin, {
      nowMs: Date.parse('2026-12-12T11:46:22+08:00'),
    });
    expect(dec12.effectiveServerDate).toBe('2026-12-12');
    expect(dec12.currentRemainingDays).toBe(207);
    expect(dec12.currentExpiryDate).toBe('2027-07-07');
    expect(dec12.canRenewNow).toBe(false);
    expect(dec12.overLimitRisk).toBe(true);
    expect(dec12.daysUntilUnlock).toBe(28);
    expect(dec12.nextRenewableDate).toBe('2027-01-09');
    expect(dec12.maxBuyableCards).toBe(0);
    expect(dec12.remainingDailyCurrencyTotal).toBe(207 * 90);

    // 2027-01-09 at 03:59 UTC+8 (before 04:00 reset): still server day 2027-01-08 -> 180 days (locked)
    const jan09BeforeReset = calculateMonthlyPassStatus(welkin, {
      nowMs: Date.parse('2027-01-09T03:59:59+08:00'),
    });
    expect(jan09BeforeReset.effectiveServerDate).toBe('2027-01-08');
    expect(jan09BeforeReset.beforeDailyReset).toBe(true);
    expect(jan09BeforeReset.currentRemainingDays).toBe(180);
    expect(jan09BeforeReset.canRenewNow).toBe(false);
    expect(jan09BeforeReset.daysUntilUnlock).toBe(1);
    expect(jan09BeforeReset.nextRenewableDate).toBe('2027-01-09');

    // 2027-01-09 at 04:00 UTC+8 (after 04:00 reset): server day 2027-01-09 -> 179 days (unlocked for 1 card -> 209 days)
    const jan09AfterReset = calculateMonthlyPassStatus(welkin, {
      nowMs: Date.parse('2027-01-09T04:00:00+08:00'),
    });
    expect(jan09AfterReset.effectiveServerDate).toBe('2027-01-09');
    expect(jan09AfterReset.beforeDailyReset).toBe(false);
    expect(jan09AfterReset.currentRemainingDays).toBe(179);
    expect(jan09AfterReset.canRenewNow).toBe(true);
    expect(jan09AfterReset.maxBuyableCards).toBe(1);
    expect(jan09AfterReset.afterMaxBuyRemainingDays).toBe(209);
    expect(jan09AfterReset.instantBonusCurrency).toBe(300);
    expect(jan09AfterReset.afterMaxBuyExpiryDate).toBe('2027-08-06');
    expect(jan09AfterReset.afterMaxBuyNextRenewableDate).toBe('2027-02-08');

    // Simulated query on 2027-02-10 (60 days elapsed -> 147 days left -> 2 cards -> 207 days)
    const feb10Sim = calculateMonthlyPassStatus(welkin, {
      nowMs: Date.parse('2026-12-12T11:46:22+08:00'),
      queryDate: '2027-02-10',
      resetTiming: 'after-reset',
    });
    expect(feb10Sim.isSimulated).toBe(true);
    expect(feb10Sim.currentRemainingDays).toBe(147);
    expect(feb10Sim.maxBuyableCards).toBe(2);
    expect(feb10Sim.instantBonusCurrency).toBe(600);
    expect(feb10Sim.afterMaxBuyRemainingDays).toBe(207);
    expect(feb10Sim.afterMaxBuyExpiryDate).toBe('2027-09-05');
    expect(feb10Sim.afterMaxBuyNextRenewableDate).toBe('2027-03-10');

    // Boundary checks on card-by-card simulation
    expect(calculateMaxPurchasablePasses(27)).toMatchObject({ canBuyNow: true, maxBuyableCards: 6, afterMaxBuyRemainingDays: 207 });
    expect(calculateMaxPurchasablePasses(149)).toMatchObject({ canBuyNow: true, maxBuyableCards: 2, afterMaxBuyRemainingDays: 209 });
    expect(calculateMaxPurchasablePasses(150)).toMatchObject({ canBuyNow: true, maxBuyableCards: 1, afterMaxBuyRemainingDays: 180 });
    expect(calculateMaxPurchasablePasses(179)).toMatchObject({ canBuyNow: true, maxBuyableCards: 1, afterMaxBuyRemainingDays: 209 });
    expect(calculateMaxPurchasablePasses(180)).toMatchObject({ canBuyNow: false, maxBuyableCards: 0, afterMaxBuyRemainingDays: 180 });

    // Expired date check preserves baseline expiry date
    const expired = calculateMonthlyPassStatus(welkin, {
      queryDate: '2027-07-10',
      resetTiming: 'after-reset',
    });
    expect(expired.isExpired).toBe(true);
    expect(expired.currentRemainingDays).toBe(0);
    expect(expired.currentExpiryDate).toBe('2027-07-07');
    expect(expired.maxBuyableCards).toBe(6);
    expect(expired.afterMaxBuyRemainingDays).toBe(180);

    // Pre-benchmark query clamps safely
    const beforeBase = calculateMonthlyPassStatus(welkin, {
      queryDate: '2026-12-10',
      resetTiming: 'after-reset',
    });
    expect(beforeBase.isBeforeBenchmark).toBe(true);
    expect(beforeBase.currentRemainingDays).toBe(207);
    expect(beforeBase.currentExpiryDate).toBe('2027-07-07');
  });
});

describe('GamingHubPage 4-game set and Home 3-game separation', () => {
  it('shows Honkai: Star Rail inside Gaming Hub while keeping Home GameUpdatesSection at 3 games', async () => {
    render(<GamingHubPage />);

    // Gaming Hub includes all 4 games by default (including HSR with its icon)
    expect(screen.getByRole('article', { name: 'Genshin Impact' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Zenless Zone Zero' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Wuthering Waves' })).toBeInTheDocument();
    const hsrCard = screen.getByRole('article', { name: 'Honkai: Star Rail' });
    expect(hsrCard).toBeInTheDocument();
    expect(hsrCard.querySelector('img.game-card-logo')).toHaveAttribute('src', '/games/honkai-star-rail.png');

    // Official one-line feed loads below with all 4 games' posts
    await waitFor(() => {
      expect(screen.getByText('Honkai: Star Rail Version 4.8 Special Program')).toBeInTheDocument();
      expect(screen.getByText('Upcoming Events in Wuthering Waves Version 3.8')).toBeInTheDocument();
    });

    // Home GameUpdatesSection (without explicit games prop) keeps only the 3 dashboard games
    cleanup();
    render(<GameUpdatesSection localIsUtc8Override={true} />);
    expect(screen.getByRole('article', { name: 'Genshin Impact' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Zenless Zone Zero' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Wuthering Waves' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Honkai: Star Rail' })).not.toBeInTheDocument();
  });

  it('upgrades older 3-game saved Gaming Hub state to include Honkai: Star Rail unless dismissed', () => {
    const legacySaved = {
      games: GAME_UPDATES_CONFIG.map(g => structuredClone(g)),
      pullPlans: {},
      passes: [],
    };
    const upgraded = normalizeGamingHubState(legacySaved);
    expect(upgraded.games.map(g => g.id)).toContain('honkai-star-rail');
    expect(upgraded.games.find(g => g.id === 'honkai-star-rail')?.showOnDashboard).toBe(false);

    const dismissed = normalizeGamingHubState({
      ...legacySaved,
      dismissedDefaultIds: ['honkai-star-rail'],
    });
    expect(dismissed.games.map(g => g.id)).not.toContain('honkai-star-rail');
  });

  it('adds an extra preset game in Gaming Hub and persists to storage', async () => {
    render(<GamingHubPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Add game' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '+ Arknights: Endfield' }));

    await waitFor(() => {
      expect(screen.getByRole('article', { name: 'Arknights: Endfield' })).toBeInTheDocument();
    });

    const saved = JSON.parse(localStorage.getItem(GAMING_HUB_KEY) ?? '{}');
    expect(saved.games).toHaveLength(5);
  });

  it('adds a monthly pass in the Passes & spend tab without pull planner chrome', async () => {
    render(<GamingHubPage activeTab="planner" />);

    expect(screen.getByRole('heading', { name: 'Monthly passes and budget' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Pull savings/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show pull tracker/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add pass or spend' }));
    const passDialog = screen.getByRole('dialog');
    fireEvent.change(within(passDialog).getByLabelText('Pass or item name'), { target: { value: 'Welkin Moon' } });
    fireEvent.change(within(passDialog).getByLabelText('Cost (MYR)'), { target: { value: '25' } });
    fireEvent.click(within(passDialog).getByRole('button', { name: 'Add entry' }));

    await waitFor(() => {
      expect(screen.getByText('Welkin Moon')).toBeInTheDocument();
    });
  });

  it('tracks ZZZ Inter-Knot Membership with hero ring, timeline, daily yield/MYR spend, info tooltip, and live top-up undo', async () => {
    const dec12Ms = Date.parse('2026-12-12T11:46:22+08:00');
    render(<GamingHubPage activeTab="planner" initialNowMs={dec12Ms} />);

    expect(screen.queryByRole('article', { name: 'Genshin Impact Welkin Moon tracker' })).not.toBeInTheDocument();
    const zzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero Inter-Knot Membership tracker' });

    // Hero gauge, orange locked state, timeline milestones, pure daily currency yield, Spent this month, and next top-up copy
    expect(zzzCard).toHaveClass('is-tone-locked');
    expect(within(zzzCard).getByText('207')).toBeInTheDocument();
    expect(within(zzzCard).getByText('180d')).toBeInTheDocument();
    expect(zzzCard.querySelector('.gaming-pass-ring-excess')).toBeInTheDocument();
    expect(within(zzzCard).getByText('+27d over 180d')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Shop locked')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Unlocks in 28 days')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Today')).toBeInTheDocument();
    expect(within(zzzCard).getByText('12 Dec')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Unlocks 9 Jan')).toBeInTheDocument();
    expect(within(zzzCard).getByText('in 28 days')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Expires 7 Jul 2027')).toBeInTheDocument();
    expect(within(zzzCard).getByText('in 207 days')).toBeInTheDocument();
    expect(within(zzzCard).getByText('9 Jan 2027')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Remaining daily yield')).toBeInTheDocument();
    expect(within(zzzCard).getByText('18,630')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Polychromes (90/day)')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Buy 1 pass on 9 Jan')).toBeInTheDocument();
    expect(within(zzzCard).getByText('179 → 209 days, +300 Monochromes')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Spent this month')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Not logged')).toBeInTheDocument();
    expect(within(zzzCard).getByRole('button', { name: '+ Log purchase' })).toBeInTheDocument();
    expect(within(zzzCard).queryByText(/pull/i)).not.toBeInTheDocument();
    expect(within(zzzCard).queryByText(/pity/i)).not.toBeInTheDocument();
    expect(within(zzzCard).queryByText("Can't buy yet")).not.toBeInTheDocument();
    expect(within(zzzCard).queryByText('RM0.00')).not.toBeInTheDocument();
    expect(within(zzzCard).queryByRole('button', { name: /Locked/i })).not.toBeInTheDocument();
    expect(within(zzzCard).queryByRole('button', { name: /Record \+1 pass/i })).not.toBeInTheDocument();

    // Baseline provenance and third-party 330 conversion warning live cleanly inside InfoTooltip
    const infoBtn = within(zzzCard).getByRole('button', { name: /Inter-Knot Membership baseline and shop rules/i });
    fireEvent.mouseEnter(infoBtn.closest('.info-tooltip')!);
    const tooltip = within(zzzCard).getByRole('tooltip', { hidden: true });
    expect(tooltip).toHaveTextContent('207 days on 12 Dec 2026');
    expect(tooltip).toHaveTextContent('330 Monochromes');

    // Date and reset timing controls are tucked into the Preview date popover by default
    expect(screen.queryByLabelText('Check status for date')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Server reset timing')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Preview date' }));
    const previewPopover = screen.getByRole('dialog', { name: 'Preview pass status by date' });

    // Simulate querying 2027-01-09 after 04:00 reset -> green Open for renewal state
    fireEvent.change(within(previewPopover).getByLabelText('Check status for date'), { target: { value: '2027-01-09' } });
    expect(zzzCard).toHaveClass('is-tone-ready');
    expect(within(zzzCard).getByText('179')).toBeInTheDocument();
    expect(zzzCard.querySelector('.gaming-pass-ring-excess')).toBeNull();
    expect(within(zzzCard).queryByText(/over 180d/i)).not.toBeInTheDocument();
    expect(within(zzzCard).getByText('Open for renewal')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Can buy up to 1 pass')).toBeInTheDocument();
    expect(within(zzzCard).getByText('6 Aug 2027')).toBeInTheDocument();
    expect(within(zzzCard).getByText('8 Feb 2027')).toBeInTheDocument();

    // Simulate expiring soon (<7 days remaining) -> red Expiring soon state
    fireEvent.change(within(previewPopover).getByLabelText('Check status for date'), { target: { value: '2027-07-03' } });
    expect(zzzCard).toHaveClass('is-tone-expiring');
    expect(within(zzzCard).getByText('4')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Expiring soon')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Can buy up to 6 passes')).toBeInTheDocument();

    // Verify before 04:00 reset on 2027-01-09 stays at 180 days (orange locked)
    fireEvent.change(within(previewPopover).getByLabelText('Check status for date'), { target: { value: '2027-01-09' } });
    fireEvent.change(within(previewPopover).getByLabelText('Server reset timing'), { target: { value: 'before-reset' } });
    expect(zzzCard).toHaveClass('is-tone-locked');
    expect(within(zzzCard).getByText('180')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Unlocks in 1 day')).toBeInTheDocument();

    // Reset back to live today and close popover via Escape
    fireEvent.click(within(previewPopover).getByRole('button', { name: 'Use live today' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Preview pass status by date' })).not.toBeInTheDocument();
    expect(within(zzzCard).getByText('207')).toBeInTheDocument();
    expect(localStorage.getItem(GAMING_HUB_KEY)).toBeNull();

    // Live unlock on 2027-01-09 05:00 UTC+8 shows action button to record +1 pass and undo
    cleanup();
    const jan09LiveMs = Date.parse('2027-01-09T05:00:00+08:00');
    render(<GamingHubPage activeTab="planner" initialNowMs={jan09LiveMs} />);
    const liveZzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero Inter-Knot Membership tracker' });
    expect(liveZzzCard).toHaveClass('is-tone-ready');
    expect(within(liveZzzCard).getByText('179')).toBeInTheDocument();

    fireEvent.click(within(liveZzzCard).getByRole('button', { name: 'Record +1 pass (+30d)' }));
    await waitFor(() => {
      expect(liveZzzCard).toHaveClass('is-tone-locked');
      expect(within(liveZzzCard).getByText('209')).toBeInTheDocument();
      expect(within(liveZzzCard).getByText('Expires 6 Aug 2027')).toBeInTheDocument();
      expect(within(liveZzzCard).queryByRole('button', { name: /Record \+1 pass/i })).not.toBeInTheDocument();
    });

    const savedAfterTopUp = JSON.parse(localStorage.getItem(GAMING_HUB_KEY) ?? '{}');
    expect(savedAfterTopUp.monthlyPassTrackers).toHaveLength(1);
    expect(savedAfterTopUp.monthlyPassTrackers[0].gameId).toBe('zenless-zone-zero');
    expect(savedAfterTopUp.monthlyPassTrackers[0].benchmarkDate).toBe('2027-01-09');
    expect(savedAfterTopUp.monthlyPassTrackers[0].benchmarkRemainingDays).toBe(209);

    // Undo restores 179 days
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(within(liveZzzCard).getByText('179')).toBeInTheDocument();
      expect(within(liveZzzCard).getByRole('button', { name: 'Record +1 pass (+30d)' })).toBeInTheDocument();
    });
  });

  it('opens pre-filled pass drawer from + Log purchase and updates the card budget readout', async () => {
    const dec12Ms = Date.parse('2026-12-12T11:46:22+08:00');
    render(<GamingHubPage activeTab="planner" initialNowMs={dec12Ms} />);
    const zzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero Inter-Knot Membership tracker' });

    fireEvent.click(within(zzzCard).getByRole('button', { name: '+ Log purchase' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Game')).toHaveValue('zenless-zone-zero');
    expect(within(dialog).getByLabelText('Pass or item name')).toHaveValue('Inter-Knot Membership');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add entry' }));
    await waitFor(() => {
      expect(within(zzzCard).getByText('RM24.90')).toBeInTheDocument();
      expect(within(zzzCard).queryByText('Not logged')).not.toBeInTheDocument();
    });
  });
});

describe('Official game posts feed parsing, proxy, and filtering', () => {
  it('parses HoYoLAB and Kuro Games feeds, deduplicates, and sorts newest-first', () => {
    const hoyoNotice = parseHoYoLabNewsList(
      {
        retcode: 0,
        data: {
          list: [
            {
              post: { post_id: '100', subject: '  V4.8   Maintenance Notice \n', created_at: 1796961600 },
              cover_list: [{ url: 'https://upload-os-bbs.hoyolab.com/upload/2026/12/11/hsr-v48.jpg' }],
            },
          ],
        },
      },
      'honkai-star-rail',
      'notice',
    );
    expect(hoyoNotice[0].imageUrl).toBe('https://upload-os-bbs.hoyolab.com/upload/2026/12/11/hsr-v48.jpg');
    const hoyoInfoDup = parseHoYoLabNewsList(
      {
        retcode: 0,
        data: {
          list: [
            { post: { post_id: '100', subject: 'V4.8 Maintenance Notice', created_at: 1796961600 } },
          ],
        },
      },
      'honkai-star-rail',
      'info',
    );
    const wuwaPosts = parseWuWaArticleMenu([
      { articleId: 10, articleTitle: 'Old Pinned FAQ', articleType: 58, startTime: '2024-05-23 10:00:00', top: 1 },
      {
        articleId: 5813,
        articleTitle: 'Upcoming Events v3.8',
        articleType: 58,
        startTime: '2026-12-02 18:00:00',
        top: 0,
        articleContent: '<p><img src="https://hw-media-cdn-mingchao.kurogame.com/object/events.jpg" alt=""></p>',
      },
    ]);

    expect(wuwaPosts[0].id).toBe('wuthering-waves:5813');
    expect(wuwaPosts[0].url).toBe('https://wutheringwaves.kurogames.com/en/main/news/detail/5813');
    expect(wuwaPosts[0].imageUrl).toBe('https://hw-media-cdn-mingchao.kurogame.com/object/events.jpg');

    const merged = mergeGamingPosts([hoyoInfoDup, hoyoNotice, wuwaPosts]);
    expect(merged).toHaveLength(3);
    // Deduplication keeps higher-priority 'notice' category over 'info'
    expect(merged[0].id).toBe('honkai-star-rail:100');
    expect(merged[0].category).toBe('notice');
    expect(merged[0].title).toBe('V4.8 Maintenance Notice');
  });

  it('parses WuWa official YouTube Atom and Community posts and deduplicates cross-posted titles', () => {
    const nowMs = Date.parse('2026-12-11T08:00:00Z');
    const atomXml = `
      <feed>
        <entry>
          <yt:videoId>OCOe3EyU2xU</yt:videoId>
          <title>Wuthering Waves TGA 2026 Promotion Video &amp; Strider Mechsuit</title>
          <published>2026-12-11T02:00:08+00:00</published>
        </entry>
      </feed>
    `;
    const ytVideos = parseWuWaYouTubeAtom(atomXml);
    expect(ytVideos).toHaveLength(1);
    expect(ytVideos[0].title).toBe('Wuthering Waves TGA 2026 Promotion Video & Strider Mechsuit');
    expect(ytVideos[0].url).toBe('https://www.youtube.com/watch?v=OCOe3EyU2xU');
    expect(ytVideos[0].imageUrl).toBe('https://i.ytimg.com/vi/OCOe3EyU2xU/hqdefault.jpg');

    const ytPostsData = {
      contents: {
        twoColumnBrowseResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                selected: true,
                title: 'Posts',
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        itemSectionRenderer: {
                          contents: [
                            {
                              backstagePostThreadRenderer: {
                                post: {
                                  backstagePostRenderer: {
                                    postId: 'UgkxTestPost001',
                                    contentText: { runs: [{ text: 'Dear Rovers,\nWe reached TGA Players Voice final round!' }] },
                                    publishedTimeText: { runs: [{ text: '3 days ago (edited)' }] },
                                    backstageAttachment: {
                                      backstageImageRenderer: {
                                        image: {
                                          thumbnails: [{ url: 'https://yt3.ggpht.com/tga-banner=s1024' }],
                                        },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                            {
                              backstagePostThreadRenderer: {
                                post: {
                                  backstagePostRenderer: {
                                    postId: 'UgkxTestPost002',
                                    contentText: { runs: [{ text: '[Whither the Wind] Limited-Time Login Event\nDetails below' }] },
                                    publishedTimeText: { runs: [{ text: '5 days ago' }] },
                                  },
                                },
                              },
                            },
                            {
                              backstagePostThreadRenderer: {
                                post: {
                                  backstagePostRenderer: {
                                    postId: 'UgkxTestPost003',
                                    contentText: { runs: [{ text: 'Upcoming Events in Wuthering Waves Version 3.8' }] },
                                    publishedTimeText: { runs: [{ text: '8 days ago' }] },
                                  },
                                },
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    };
    const ytPostsHtml = `<html><script>var ytInitialData = ${JSON.stringify(ytPostsData)};</script></html>`;
    const ytPosts = parseWuWaYouTubePostsHtml(ytPostsHtml, nowMs);
    expect(ytPosts).toHaveLength(3);
    expect(ytPosts[0].title).toBe('We reached TGA Players Voice final round!');
    expect(ytPosts[0].imageUrl).toBe('https://yt3.ggpht.com/tga-banner=s1024');
    expect(ytPosts[1].category).toBe('event');

    const kuroSitePosts = parseWuWaArticleMenu([
      { articleId: 5813, articleTitle: 'Upcoming Events in Wuthering Waves Version 3.8', articleType: 58, startTime: '2026-12-02 18:00:00' },
      { articleId: 5830, articleTitle: '[Version 3.8 Featured Resonator/Weapon Convene: Phase Ⅱ]', articleType: 58, startTime: '2026-12-02 11:00:00' },
      { articleId: 5754, articleTitle: '[Version 3.8 Featured Resonator/Weapon Convene: Phase Ⅰ]', articleType: 58, startTime: '2026-11-11 11:00:00' },
    ]);
    const merged = mergeGamingPosts([ytVideos, ytPosts, kuroSitePosts]);
    const matching = merged.filter(p => p.title === 'Upcoming Events in Wuthering Waves Version 3.8');
    expect(matching).toHaveLength(1);
    expect(matching[0].source).toBe('kurogames');
    // Unicode Roman numerals Phase Ⅰ and Phase Ⅱ must stay distinct
    expect(merged.filter(p => p.title.includes('Featured Resonator/Weapon Convene'))).toHaveLength(2);
  });

  it('returns graceful partial results when one upstream source fails', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('kurogame.com') || url.includes('youtube.com')) {
        return new Response('Upstream error', { status: 503 });
      }
      const gids = new URL(url).searchParams.get('gids');
      return new Response(
        JSON.stringify({
          retcode: 0,
          data: {
            list: [{ post: { post_id: `${gids}01`, subject: `Post for ${gids}`, created_at: 1796961600 } }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const service = createGamingPostsService(mockFetch as unknown as typeof fetch, () => Date.parse('2026-12-11T08:00:00Z'));
    const res = await service(new Request('http://localhost/api/gaming/posts'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as GamingPostsSnapshot;
    expect(body.posts).toHaveLength(3);
    expect(body.warning).toMatch(/WuWa/);
    expect(body.sources.find(s => s.gameId === 'wuthering-waves')?.ok).toBe(false);
  });

  it('filters one-line feed by game chip, category, and search query', async () => {
    render(<GamePostsFeed />);

    await waitFor(() => {
      expect(screen.getByText('Honkai: Star Rail Version 4.8 Special Program')).toBeInTheDocument();
    });

    // Filter to WuWa
    fireEvent.click(screen.getByRole('button', { name: /WuWa/ }));
    expect(screen.getByText('Upcoming Events in Wuthering Waves Version 3.8')).toBeInTheDocument();
    expect(screen.queryByText('Honkai: Star Rail Version 4.8 Special Program')).not.toBeInTheDocument();

    // Reset to All and search
    fireEvent.click(screen.getByRole('button', { name: /All/ }));
    fireEvent.change(screen.getByLabelText('Search game posts'), { target: { value: 'Area Patrol' } });
    expect(screen.getByText('Advanced Bounty: Area Patrol Event Details')).toBeInTheDocument();
    expect(screen.queryByText('Version 7.3 Preview Discussion Room')).not.toBeInTheDocument();
  });

  it('extracts official Phase 2 dates from HoYoLAB and Kuro notices and populates /api/gaming/posts schedules', async () => {
    const zzzPost = {
      gameId: 'zenless-zone-zero' as const,
      title: 'Version 3.4 "Final Act\'s Nocturne" Exclusive Channel Details',
      url: 'https://www.hoyolab.com/article/4800001',
      publishedAt: '2026-12-28T04:00:00.000Z',
    };
    const hoyoBody = extractHoYoLabPostBody({
      retcode: 0,
      data: {
        post: {
          post: {
            structured_content: JSON.stringify([
              { insert: 'Exclusive Channel Duration: 2027/01/01 12:00 – 2027/01/21 14:59 (Server Time)\n' },
            ]),
          },
        },
      },
    });
    expect(hoyoBody).toContain('2027/01/01 12:00');
    const parsedZzz = parseOfficialScheduleFromArticle(zzzPost, hoyoBody);
    expect(parsedZzz).toMatchObject({
      gameId: 'zenless-zone-zero',
      version: '3.4',
      bannerStarts: ['2027-01-01T12:00:00+08:00'],
    });

    // "After the Version update" Phase 1 wording must not be mistaken for a Phase 2 banner date
    const phase1Text = 'Event Duration: After the Version 3.4 update – 2027/01/12 14:59 (Server Time)';
    expect(parseOfficialScheduleFromArticle(zzzPost, phase1Text)).toBeNull();

    const kuroBody = extractKuroArticleBody({
      articleContent: '<p>Convene Duration: 2026-12-03 10:00 - 2026-12-21 11:59 (Server Time)</p>',
    });
    const parsedWuWa = parseOfficialScheduleFromArticle(
      {
        gameId: 'wuthering-waves',
        title: '[Version 3.8 Featured Resonator/Weapon Convene: Phase Ⅱ]',
        url: 'https://wutheringwaves.kurogames.com/en/main/news/detail/5830',
        publishedAt: '2026-12-02T03:00:00.000Z',
      },
      kuroBody,
    );
    expect(parsedWuWa).toMatchObject({
      gameId: 'wuthering-waves',
      version: '3.8',
      phase2StartAt: '2026-12-03T10:00:00+08:00',
    });

    // End-to-end proxy service extracts schedules from candidate detail posts
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('getNewsList')) {
        const gids = new URL(url).searchParams.get('gids');
        if (gids === '8') {
          return new Response(JSON.stringify({
            retcode: 0,
            data: {
              list: [{
                post: {
                  post_id: '4800001',
                  subject: 'Version 3.4 "Final Act\'s Nocturne" Exclusive Channel Details',
                  created_at: 1798430400,
                },
              }],
            },
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(JSON.stringify({ retcode: 0, data: { list: [] } }), { status: 200 });
      }
      if (url.includes('getPostFull')) {
        return new Response(JSON.stringify({
          retcode: 0,
          data: {
            post: {
              post: {
                content: '<p>Event Duration: 2027/01/01 12:00 – 2027/01/21 14:59</p>',
              },
            },
          },
        }), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    });

    const service = createGamingPostsService(mockFetch as unknown as typeof fetch, () => Date.parse('2026-12-29T08:00:00Z'));
    const res = await service(new Request('http://localhost/api/gaming/posts'));
    const snapshot = (await res.json()) as GamingPostsSnapshot;
    expect(snapshot.schedules).toBeDefined();
    expect(snapshot.schedules?.some(s => s.gameId === 'zenless-zone-zero' && s.version === '3.4')).toBe(true);

    // Completed YouTube broadcast VOD & Kuro Version Preview recap detect livestream completion
    const ytBroadcast = parseScheduleFromYouTubeBroadcast({
      id: 'wuthering-waves:yt:Kb8wSnPD7FE',
      gameId: 'wuthering-waves',
      title: 'Wuthering Waves Version 4.0 Preview Special Broadcast',
      url: 'https://www.youtube.com/watch?v=Kb8wSnPD7FE',
      publishedAt: '2026-12-11T12:45:11.000Z',
      source: 'youtube',
    });
    expect(ytBroadcast).toMatchObject({
      gameId: 'wuthering-waves',
      version: '4.0',
      livestreamAt: '2026-12-11T12:45:11.000Z',
    });

    const kuroPreviewRecap = parseOfficialScheduleFromArticle(
      {
        gameId: 'wuthering-waves',
        title: 'Wuthering Waves Version Preview | Version 4.0 "Homebound, Into Twilight, Scars and All"',
        url: 'https://wutheringwaves.kurogames.com/en/main/news/detail/5881',
        publishedAt: '2026-12-11T13:00:00.000Z',
      },
      '',
    );
    expect(kuroPreviewRecap).toMatchObject({
      gameId: 'wuthering-waves',
      version: '4.0',
      livestreamAt: '2026-12-11T13:00:00.000Z',
    });
  });

  it('merges updated built-in Phase 2, banner, and confirmed livestream overrides into older saved gamingHub state', () => {
    const legacyZzz = structuredClone(GAME_UPDATES_CONFIG[1]);
    delete legacyZzz.overrides;
    const legacyWuwa = structuredClone(GAME_UPDATES_CONFIG[2]);
    legacyWuwa.overrides = {
      '3.8': {
        ...legacyWuwa.overrides!['3.8'],
        nextLivestream: {
          at: '2026-12-11T19:00:00+08:00',
          endAt: '2026-12-16T23:59:00+08:00',
          isDateRange: true,
          hasTime: false,
          estimated: true,
        },
      },
    };
    const upgraded = normalizeGamingHubState({
      games: [legacyZzz, legacyWuwa],
      pullPlans: {},
      passes: [],
    });
    const zzz = upgraded.games.find(g => g.id === 'zenless-zone-zero');
    expect(zzz?.overrides?.['3.4']?.phase2Start?.at).toBe('2027-01-01T12:00:00+08:00');
    expect(zzz?.overrides?.['3.4']?.phase1Banner).toBe('Sunbringer, Robin');
    expect(zzz?.overrides?.['3.4']?.phase2Banner).toBe('Kafka, Alice');

    const wuwa = upgraded.games.find(g => g.id === 'wuthering-waves');
    expect(wuwa?.overrides?.['3.8']?.nextLivestream).toEqual({
      at: '2026-12-11T19:00:00+08:00',
      hasTime: true,
      estimated: false,
    });
  });

  it('opens Edit schedule from overflow menu and saves custom UP banner characters without pull chrome', async () => {
    const dec12Ms = Date.parse('2026-12-12T16:14:00+08:00');
    render(<GamingHubPage initialNowMs={dec12Ms} />);

    const zzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero' });
    expect(within(zzzCard).queryByText(/pull/i)).not.toBeInTheDocument();

    // Edit and delete actions are consolidated inside the overflow ⋯ menu
    fireEvent.click(within(zzzCard).getByRole('button', { name: 'Actions for Zenless Zone Zero' }));
    const menu = within(zzzCard).getByRole('menu', { name: 'Zenless Zone Zero actions' });
    expect(within(menu).getByRole('menuitem', { name: 'Remove game' })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Edit schedule' }));

    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Phase 1 UP banner characters (optional)'), {
      target: { value: 'Sunbringer (Rerun), Robin' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save schedule' }));
    await waitFor(() => {
      expect(within(zzzCard).getByRole('img', { name: 'Sunbringer (Rerun)' })).toBeInTheDocument();
      expect(within(zzzCard).getByRole('img', { name: 'Robin' })).toBeInTheDocument();
    });
  });
});
