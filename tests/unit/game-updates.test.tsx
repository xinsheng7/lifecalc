import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameUpdatesSection } from '@/src/components/dashboard/GameUpdatesSection';
import { GAME_UPDATES_CONFIG, GAMING_HUB_DEFAULT_GAMES, type GameUpdateConfig } from '@/src/data/gameUpdates';
import type { GamingPostItem } from '@/src/types/gamingPosts';
import {
  formatEventCountdownText,
  formatMilestoneSchedule,
  formatPatchPhaseDates,
  resolveGameUpdate,
} from '@/src/utils/gameUpdates';

const REF_NOW_MS = Date.parse('2026-11-23T15:43:13+08:00');

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('Game Updates schedule logic', () => {
  it('resolves Genshin Impact, ZZZ, and Wuthering Waves states and patch phases on Nov 23, 2026 (UTC+8)', () => {
    const [genshin, zzz, wuwa] = GAME_UPDATES_CONFIG.map((cfg) => resolveGameUpdate(cfg, REF_NOW_MS));

    // Genshin Impact: v7.2 live (Day 20 of 42 -> Phase 1), v7.3 livestream next (projected)
    expect(genshin.currentVersion).toBe('7.2');
    expect(genshin.patchProgress).toMatchObject({ phase: 1, currentDay: 20, totalDays: 42 });
    expect(genshin.milestones.map((m) => m.status)).toEqual(['completed', 'upcoming', 'future']);
    expect(genshin.nextEvent?.kind).toBe('livestream');
    expect(genshin.nextEvent?.estimated).toBe(true);
    expect(formatEventCountdownText(genshin.nextEvent!.startMs, REF_NOW_MS)).toBe('in 11d 4h');

    // Zenless Zone Zero: v3.3 live (Day 34 of 42 -> Phase 2), v3.4 livestream completed, v3.4 patch next
    expect(zzz.currentVersion).toBe('3.3');
    expect(zzz.patchProgress).toMatchObject({ phase: 2, currentDay: 34, totalDays: 42 });
    expect(zzz.milestones.map((m) => m.status)).toEqual(['completed', 'completed', 'upcoming']);
    expect(zzz.nextEvent?.kind).toBe('next-update');
    expect(zzz.nextEvent?.estimated).toBe(false);
    expect(formatEventCountdownText(zzz.nextEvent!.startMs, REF_NOW_MS)).toBe('in 8d 14h');

    // Wuthering Waves: v3.8 live (irregular 40-day cycle via overrides: Day 12 of 40 -> Phase 1)
    expect(wuwa.currentVersion).toBe('3.8');
    expect(wuwa.patchProgress).toMatchObject({ phase: 1, currentDay: 12, totalDays: 40 });
    expect(wuwa.milestones.map((m) => m.status)).toEqual(['completed', 'upcoming', 'future']);
    expect(wuwa.nextEvent?.kind).toBe('livestream');
    expect(wuwa.nextEvent?.estimated).toBe(false);
    expect(formatMilestoneSchedule(wuwa.milestones[1], 'utc+8')).toEqual({
      dateText: '11 Dec 2026',
      timeText: '19:00',
    });
    expect(formatMilestoneSchedule(wuwa.milestones[2], 'utc+8').dateText).toBe('22 Dec 2026');
  });

  it('auto-calculates next patch and livestream via 42-day cycle when omitted in config', () => {
    const autoConfig: GameUpdateConfig = {
      id: 'auto-test',
      title: 'Auto Cycle Game',
      shortTitle: 'ACG',
      accent: 'genshin',
      cycleDays: 42,
      livestreamLeadDays: 12,
      defaultLivestreamHourUtc8: 20,
      defaultMaintenanceHoursUtc8: [6, 11],
      currentVersion: '7.2',
      nextVersion: '7.3',
      currentVersionStart: {
        at: '2026-11-04T11:00:00+08:00',
        hasTime: false,
        estimated: false,
      },
    };

    const resolved = resolveGameUpdate(autoConfig, REF_NOW_MS);
    expect(resolved.isAutoProjectedCycle).toBe(true);
    expect(formatMilestoneSchedule(resolved.milestones[1], 'utc+8')).toEqual({
      dateText: '4 Dec 2026',
      timeText: '20:00',
    });
    expect(formatMilestoneSchedule(resolved.milestones[2], 'utc+8')).toEqual({
      dateText: '16 Dec 2026',
      timeText: '06:00–11:00',
    });
  });

  it('rolls forward automatically after patch completion and respects per-version overrides', () => {
    const zzzConfig = GAME_UPDATES_CONFIG[1];

    // During Dec 2, 2026 06:00–11:00 UTC+8 maintenance
    const duringMaint = resolveGameUpdate(zzzConfig, Date.parse('2026-12-02T08:30:00+08:00'));
    expect(duringMaint.milestones[2].status).toBe('live-window');
    expect(duringMaint.nextEvent?.kind).toBe('next-update');

    // After Dec 2, 2026 11:00 UTC+8 -> rolls to v3.4 live, v3.5 projected 42 days later (Jan 13, 2027)
    const afterLaunch = resolveGameUpdate(zzzConfig, Date.parse('2026-12-03T12:00:00+08:00'));
    expect(afterLaunch.currentVersion).toBe('3.4');
    expect(afterLaunch.nextVersion).toBe('3.5');
    expect(afterLaunch.isAutoProjectedCycle).toBe(true);
    expect(formatMilestoneSchedule(afterLaunch.milestones[2], 'utc+8').dateText).toBe('13 Jan 2027');

    // WuWa with a future irregular override on v4.0 (e.g. 35-day cycle to v4.1)
    const wuwaWithOverride: GameUpdateConfig = {
      ...GAME_UPDATES_CONFIG[2],
      overrides: {
        ...GAME_UPDATES_CONFIG[2].overrides,
        '4.0': {
          cycleDays: 35,
        },
      },
    };
    const wuwaAfter40 = resolveGameUpdate(wuwaWithOverride, Date.parse('2026-12-23T12:00:00+08:00'));
    expect(wuwaAfter40.currentVersion).toBe('4.0');
    expect(wuwaAfter40.nextVersion).toBe('4.1');
    expect(wuwaAfter40.patchProgress.totalDays).toBe(35);
    expect(formatMilestoneSchedule(wuwaAfter40.milestones[2], 'utc+8').dateText).toBe('26 Jan 2027');
  });
});

describe('GameUpdatesSection component', () => {
  it('merges timezone indicator when local timezone is already UTC+8 and deduplicates countdowns/labels', () => {
    render(<GameUpdatesSection initialNowMs={REF_NOW_MS} localIsUtc8Override={true} />);

    expect(screen.getByRole('heading', { name: 'Game Updates' })).toBeInTheDocument();
    expect(screen.getByText('Patch cycles')).toBeInTheDocument();
    expect(screen.queryByText('42-day patch cycle')).not.toBeInTheDocument();
    expect(screen.getByText('Timezone: UTC+8 (Local)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'UTC+8' })).not.toBeInTheDocument();

    // Genshin Impact card: compact card shows UP banner, Next summary line, and collapsed timeline until expanded
    const genshinCard = screen.getByRole('article', { name: 'Genshin Impact' });
    expect(genshinCard.querySelector('img.game-card-logo')).toHaveAttribute('src', '/games/genshin-impact.webp');
    expect(within(genshinCard).getByText('v7.2 Live')).toBeInTheDocument();
    expect(within(genshinCard).getByText('Phase 1')).toBeInTheDocument();
    expect(within(genshinCard).getByText('Day 20 of 42')).toBeInTheDocument();
    expect(within(genshinCard).queryByText('Mitya, Furina')).not.toBeInTheDocument();
    expect(within(genshinCard).getByRole('img', { name: 'Mitya' })).toHaveAttribute(
      'src',
      '/api/gaming/avatar?gameId=genshin-impact&name=Mitya',
    );
    expect(within(genshinCard).getByRole('img', { name: 'Furina' })).toHaveAttribute(
      'src',
      '/api/gaming/avatar?gameId=genshin-impact&name=Furina',
    );
    expect(genshinCard.querySelector('.game-next-banner')).toBeNull();
    expect(within(genshinCard).getByText(/v7\.3 Livestream/)).toBeInTheDocument();
    expect(within(genshinCard).getByText('4 Dec')).toBeInTheDocument();
    expect(within(genshinCard).queryByText(/Est\.\s*in/)).not.toBeInTheDocument();
    expect(within(genshinCard).queryByText(/UTC\+8/)).not.toBeInTheDocument();
    expect(within(genshinCard).queryByText(/Maintenance window/i)).not.toBeInTheDocument();

    // Cards stay compact without inline timelines; clicking Full timeline opens a dedicated popup dialog
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(genshinCard.querySelector('details.game-timeline-details')).toBeNull();
    fireEvent.click(within(genshinCard).getByRole('button', { name: /Full timeline/i }));
    const genshinModal = screen.getByRole('dialog', { name: /Genshin Impact/i });
    const phaseSection = within(genshinModal).getByRole('region', {
      name: 'Patch phases and UP banners',
    });
    expect(phaseSection.querySelectorAll('.game-timeline-banner-card')).toHaveLength(1);
    const barSegments = phaseSection.querySelectorAll('.game-timeline-phase-segment');
    expect(barSegments).toHaveLength(2);
    expect(barSegments[0]).toHaveClass('is-current');
    expect(barSegments[0]).toHaveStyle({ flexGrow: '20' });
    expect(barSegments[1]).toHaveStyle({ flexGrow: '22' });
    expect(within(genshinModal).getByText('Mitya')).toBeInTheDocument();
    expect(within(genshinModal).getByText('Furina')).toBeInTheDocument();
    expect(genshinModal.querySelector('.game-timeline-unit-crest')).toBeNull();
    const avatarImgs = genshinModal.querySelectorAll('img.game-timeline-current-avatar');
    expect(avatarImgs).toHaveLength(2);
    expect(avatarImgs[0]).toHaveAttribute('src', '/api/gaming/avatar?gameId=genshin-impact&name=Mitya');
    expect(avatarImgs[1]).toHaveAttribute('src', '/api/gaming/avatar?gameId=genshin-impact&name=Furina');
    expect(within(genshinModal).getByText('Upcoming Phase 2:')).toBeInTheDocument();
    expect(within(genshinModal).getByText('Zibai, Linnea')).toBeInTheDocument();
    expect(within(genshinModal).getByText('4 Nov 2026 – 24 Nov 2026')).toBeInTheDocument();
    const genshinTimelineList = within(genshinModal).getByRole('list', { name: 'Genshin Impact patch timeline' });
    expect(within(genshinTimelineList).getByText('Upcoming')).toBeInTheDocument();
    expect(within(genshinTimelineList).getByText('Projected')).toBeInTheDocument();
    expect(within(genshinTimelineList).getByText('4 Dec 2026 · 20:00')).toBeInTheDocument();
    expect(within(genshinTimelineList).getByText('16 Dec 2026 · 06:00–11:00')).toBeInTheDocument();
    fireEvent.click(within(genshinModal).getByRole('button', { name: 'Close Genshin Impact full timeline' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Zenless Zone Zero card: Phase 2, Day 34 of 42, countdown lives in top strip instead of duplicating inside card
    const zzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero' });
    expect(zzzCard.querySelector('img.game-card-logo')).toHaveAttribute('src', '/games/zenless-zone-zero.jpg');
    expect(within(zzzCard).getByText('v3.3 Live')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Phase 2')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Day 34 of 42')).toBeInTheDocument();
    expect(within(zzzCard).getByText('2 Dec')).toBeInTheDocument();
    fireEvent.click(within(zzzCard).getByRole('button', { name: /Full timeline/i }));
    const zzzModal = screen.getByRole('dialog', { name: /Zenless Zone Zero/i });
    const zzzTimelineList = within(zzzModal).getByRole('list', { name: 'Zenless Zone Zero patch timeline' });
    expect(within(zzzTimelineList).getAllByText('Completed')).toHaveLength(2);
    expect(within(zzzTimelineList).getByText('Upcoming')).toBeInTheDocument();
    expect(within(zzzTimelineList).getByText('2 Dec 2026 · 06:00–11:00')).toBeInTheDocument();
    fireEvent.click(within(zzzModal).getByRole('button', { name: 'Close Zenless Zone Zero full timeline' }));

    // Upcoming schedule top strip still surfaces countdowns without triple repetition inside cards
    const upcomingSection = screen.getByRole('region', { name: 'Upcoming schedule across games' });
    expect(within(upcomingSection).getByText('in 11d 4h')).toBeInTheDocument();
    expect(within(upcomingSection).getByText('in 8d 14h')).toBeInTheDocument();

    // Wuthering Waves card: Phase 1, Day 12 of 40, Scheduled for confirmed future update inside timeline popup
    const wuwaCard = screen.getByRole('article', { name: 'Wuthering Waves' });
    expect(wuwaCard.querySelector('img.game-card-logo')).toHaveAttribute('src', '/games/wuthering-waves.png');
    expect(within(wuwaCard).getByText('v3.8 Live')).toBeInTheDocument();
    expect(within(wuwaCard).getByText('Phase 1')).toBeInTheDocument();
    expect(within(wuwaCard).getByText('Day 12 of 40')).toBeInTheDocument();
    expect(within(wuwaCard).queryByText('Lily, Sigrika, Qiuyuan')).not.toBeInTheDocument();
    expect(within(wuwaCard).getByRole('img', { name: 'Lily' })).toBeInTheDocument();
    expect(within(wuwaCard).getByRole('img', { name: 'Sigrika' })).toBeInTheDocument();
    expect(within(wuwaCard).getByRole('img', { name: 'Qiuyuan' })).toBeInTheDocument();
    fireEvent.click(within(wuwaCard).getByRole('button', { name: /Full timeline/i }));
    const wuwaModal = screen.getByRole('dialog', { name: /Wuthering Waves/i });
    const wuwaTimelineList = within(wuwaModal).getByRole('list', { name: 'Wuthering Waves patch timeline' });
    expect(within(wuwaTimelineList).getByText('Scheduled')).toBeInTheDocument();
    expect(within(wuwaTimelineList).getByText('11 Dec 2026 · 19:00')).toBeInTheDocument();
    expect(within(wuwaTimelineList).getByText('22 Dec 2026')).toBeInTheDocument();
    expect(within(wuwaModal).getByText('Lily')).toBeInTheDocument();
    expect(within(wuwaModal).getByText('Sigrika')).toBeInTheDocument();
    expect(within(wuwaModal).getByText('Qiuyuan')).toBeInTheDocument();
    expect(within(wuwaModal).getByText('Upcoming Phase 2:')).toBeInTheDocument();
    expect(within(wuwaModal).getByText('Yangyang: Xuanling, Suisui, Hiyuki')).toBeInTheDocument();
  });

  it('shows timezone toggle when local timezone differs from UTC+8', () => {
    render(<GameUpdatesSection initialNowMs={REF_NOW_MS} localIsUtc8Override={false} />);

    expect(screen.queryByText('Timezone: UTC+8 (Local)')).not.toBeInTheDocument();
    const utc8Button = screen.getByRole('button', { name: 'UTC+8' });
    fireEvent.click(utc8Button);
    expect(utc8Button).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem('lifecalc.gameUpdates.timezone')).toBe('utc+8');
  });

  it('marks imminent (<24h) Next lines as urgent while keeping far-away events calm', () => {
    // 2026-12-01T15:00+08:00: ZZZ v3.4 update is in 15h (<24h -> urgent), Genshin livestream is in ~3d (>24h -> calm)
    render(
      <GameUpdatesSection
        initialNowMs={Date.parse('2026-12-01T15:00:00+08:00')}
        localIsUtc8Override={true}
      />,
    );

    const zzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero' });
    const genshinCard = screen.getByRole('article', { name: 'Genshin Impact' });
    expect(zzzCard.querySelector('.game-next-inline')).toHaveClass('is-urgent');
    expect(genshinCard.querySelector('.game-next-inline')).not.toHaveClass('is-urgent');
  });

  it('computes official Phase 1 and Phase 2 date windows across all 4 games plus irregular cycles', () => {
    // Genshin v7.2 on Dec 12, 2026 (Phase 2 started Nov 24 18:00 -> Days 1–20 Phase 1, Days 21–42 Phase 2; Day 39 of 42)
    const dec12Ms = Date.parse('2026-12-12T16:14:00+08:00');
    const genshinDec12 = resolveGameUpdate(GAME_UPDATES_CONFIG[0], dec12Ms);
    expect(genshinDec12.patchProgress.phase).toBe(2);
    expect(genshinDec12.patchProgress.currentDay).toBe(39);
    expect(genshinDec12.activeBanner.featuredUnits).toBe('Zibai, Linnea');
    expect(genshinDec12.patchProgress.phaseSplitSource).toBe('configured');
    expect(genshinDec12.patchProgress.phases[0]).toMatchObject({
      phase: 1,
      startDay: 1,
      endDay: 20,
      days: 20,
      fillPercent: 100,
      status: 'completed',
      estimated: false,
    });
    expect(genshinDec12.patchProgress.phases[1]).toMatchObject({
      phase: 2,
      startDay: 21,
      endDay: 42,
      days: 22,
      status: 'current',
    });
    expect(formatPatchPhaseDates(genshinDec12.patchProgress.phases[0], 'utc+8')).toEqual({
      startDateText: '4 Nov 2026',
      endDateText: '24 Nov 2026',
    });
    expect(formatPatchPhaseDates(genshinDec12.patchProgress.phases[1], 'utc+8')).toEqual({
      startDateText: '24 Nov 2026',
      endDateText: '16 Dec 2026',
    });

    // ZZZ v3.4 on Dec 12, 2026 (Day 11 of 42; extended 30-day Phase 1: Dec 2 -> Jan 1, Phase 2: Jan 1 -> Jan 13)
    const zzzDec12 = resolveGameUpdate(GAME_UPDATES_CONFIG[1], dec12Ms);
    expect(zzzDec12.currentVersion).toBe('3.4');
    expect(zzzDec12.patchProgress.phase).toBe(1);
    expect(zzzDec12.patchProgress.currentDay).toBe(11);
    expect(zzzDec12.activeBanner.featuredUnits).toBe('Sunbringer, Robin');
    expect(zzzDec12.patchProgress.phases[0]).toMatchObject({
      phase: 1,
      startDay: 1,
      endDay: 30,
      days: 30,
      status: 'current',
    });
    expect(zzzDec12.patchProgress.phases[1]).toMatchObject({
      phase: 2,
      startDay: 31,
      endDay: 42,
      days: 12,
      fillPercent: 0,
      status: 'upcoming',
    });
    expect(formatPatchPhaseDates(zzzDec12.patchProgress.phases[0], 'utc+8')).toEqual({
      startDateText: '2 Dec 2026',
      endDateText: '1 Jan 2027',
    });
    expect(formatPatchPhaseDates(zzzDec12.patchProgress.phases[1], 'utc+8')).toEqual({
      startDateText: '1 Jan 2027',
      endDateText: '13 Jan 2027',
    });

    // ZZZ v3.4 flips to Phase 2 on Jan 1, 2027 12:00 UTC+8 with Kafka, Alice
    const zzzJan01 = resolveGameUpdate(GAME_UPDATES_CONFIG[1], Date.parse('2027-01-01T13:00:00+08:00'));
    expect(zzzJan01.patchProgress.phase).toBe(2);
    expect(zzzJan01.patchProgress.phases[0].status).toBe('completed');
    expect(zzzJan01.patchProgress.phases[1].status).toBe('current');
    expect(zzzJan01.activeBanner.featuredUnits).toBe('Kafka, Alice');

    // WuWa v3.8 on Dec 12, 2026 (40-day cycle split at Dec 3: 21d Phase 1, 19d Phase 2)
    const wuwaDec12 = resolveGameUpdate(GAME_UPDATES_CONFIG[2], dec12Ms);
    expect(wuwaDec12.patchProgress.phase).toBe(2);
    expect(formatPatchPhaseDates(wuwaDec12.patchProgress.phases[0], 'utc+8')).toEqual({
      startDateText: '12 Nov 2026',
      endDateText: '3 Dec 2026',
    });
    expect(formatPatchPhaseDates(wuwaDec12.patchProgress.phases[1], 'utc+8')).toEqual({
      startDateText: '3 Dec 2026',
      endDateText: '22 Dec 2026',
    });

    // Genshin v7.2 on Nov 23, 2026 (Day 19 of 42 -> Phase 1 current, Phase 2 upcoming with 0% fill)
    const genshinNov23 = resolveGameUpdate(GAME_UPDATES_CONFIG[0], REF_NOW_MS);
    expect(genshinNov23.patchProgress.phases[0].status).toBe('current');
    expect(genshinNov23.patchProgress.phases[1]).toMatchObject({
      status: 'upcoming',
      fillPercent: 0,
    });

    // Unconfigured rolled odd 35-day cycle: projected 18d + 17d split
    const wuwa35: GameUpdateConfig = {
      ...GAME_UPDATES_CONFIG[2],
      overrides: {
        ...GAME_UPDATES_CONFIG[2].overrides,
        '4.0': { cycleDays: 35 },
      },
    };
    const rolledOdd = resolveGameUpdate(wuwa35, Date.parse('2026-12-23T12:00:00+08:00'));
    expect(rolledOdd.patchProgress.phaseSplitSource).toBe('projected');
    expect(rolledOdd.patchProgress.phases.map((p) => [p.startDay, p.endDay, p.days, p.estimated])).toEqual([
      [1, 18, 18, true],
      [19, 35, 17, true],
    ]);
  });

  it('shows Phase 1 and Phase 2 start/end dates on segment hover, focus, and tap', () => {
    const dec12Ms = Date.parse('2026-12-12T12:05:33+08:00');
    render(<GameUpdatesSection initialNowMs={dec12Ms} localIsUtc8Override={true} />);

    const genshinCard = screen.getByRole('article', { name: 'Genshin Impact' });
    const phase1Segment = within(genshinCard).getByRole('button', {
      name: /Phase 1 \(Completed\): 4 Nov 2026 to 24 Nov 2026/,
    });
    const phase2Segment = within(genshinCard).getByRole('button', {
      name: /Phase 2 \(Current\): 24 Nov 2026 to 16 Dec 2026/,
    });

    const getOpenTooltip = () => {
      const tip = within(genshinCard).getByRole('tooltip', { hidden: true });
      expect(tip).not.toHaveAttribute('hidden');
      return tip;
    };

    expect(within(genshinCard).getByRole('tooltip', { hidden: true })).toHaveAttribute('hidden');
    expect(phase1Segment).toHaveAttribute('aria-expanded', 'false');
    expect(phase2Segment).toHaveAttribute('aria-expanded', 'false');

    // Hover Phase 1 segment
    fireEvent.mouseEnter(phase1Segment);
    expect(phase1Segment).toHaveAttribute('aria-expanded', 'true');
    expect(phase2Segment).toHaveAttribute('aria-expanded', 'false');
    let tooltip = getOpenTooltip();
    expect(phase1Segment).toHaveAttribute('aria-describedby', tooltip.id);
    expect(tooltip).toHaveTextContent('Phase 1');
    expect(tooltip).toHaveTextContent('Completed');
    expect(tooltip).toHaveTextContent('4 Nov 2026');
    expect(tooltip).toHaveTextContent('24 Nov 2026');
    expect(tooltip).toHaveTextContent('Days 1–20 (20 days)');

    // Move across to Phase 2 segment
    fireEvent.mouseEnter(phase2Segment);
    expect(phase1Segment).toHaveAttribute('aria-expanded', 'false');
    expect(phase2Segment).toHaveAttribute('aria-expanded', 'true');
    tooltip = getOpenTooltip();
    expect(phase2Segment).toHaveAttribute('aria-describedby', tooltip.id);
    expect(tooltip).toHaveTextContent('Phase 2');
    expect(tooltip).toHaveTextContent('Current');
    expect(tooltip).toHaveTextContent('24 Nov 2026');
    expect(tooltip).toHaveTextContent('16 Dec 2026');
    expect(tooltip).toHaveTextContent('Days 21–42 (22 days)');

    // Leave progress bar track closes tooltip
    fireEvent.mouseLeave(genshinCard.querySelector('.game-patch-track-group')!);
    expect(within(genshinCard).getByRole('tooltip', { hidden: true })).toHaveAttribute('hidden');

    // Keyboard focus + Escape support
    fireEvent.focus(phase1Segment);
    expect(getOpenTooltip()).toHaveTextContent('4 Nov 2026');
    fireEvent.keyDown(phase1Segment, { key: 'Escape' });
    expect(within(genshinCard).getByRole('tooltip', { hidden: true })).toHaveAttribute('hidden');

    // Touch/click toggle + second click close
    fireEvent.click(phase2Segment);
    expect(getOpenTooltip()).toHaveTextContent('16 Dec 2026');
    fireEvent.click(phase2Segment);
    expect(within(genshinCard).getByRole('tooltip', { hidden: true })).toHaveAttribute('hidden');
  });

  it('applies live official news schedule overrides unless manually overridden by user', () => {
    const jan2027Ms = Date.parse('2027-01-18T12:00:00+08:00');
    const customSchedule = [
      {
        gameId: 'zenless-zone-zero' as const,
        version: '3.5',
        phase2StartAt: '2027-02-10T12:00:00+08:00',
        sourceTitle: 'Exclusive Channel Phase II Details',
        sourceUrl: 'https://www.hoyolab.com/article/999999',
        detectedAt: '2027-01-15T12:00:00Z',
      },
    ];

    // Rolled into ZZZ v3.5 (13 Jan -> 24 Feb) picks up 10 Feb Phase 2 from official news
    const fromNews = resolveGameUpdate(GAME_UPDATES_CONFIG[1], jan2027Ms, customSchedule);
    expect(fromNews.currentVersion).toBe('3.5');
    expect(fromNews.patchProgress.phaseSplitSource).toBe('official-news');
    expect(formatPatchPhaseDates(fromNews.patchProgress.phases[0], 'utc+8')).toEqual({
      startDateText: '13 Jan 2027',
      endDateText: '10 Feb 2027',
    });
    expect(fromNews.patchProgress.phases[0].days).toBe(28);
    expect(fromNews.patchProgress.phases[1].days).toBe(14);

    // Manual override on v3.5 wins over live news
    const userManualConfig: GameUpdateConfig = {
      ...GAME_UPDATES_CONFIG[1],
      overrides: {
        ...GAME_UPDATES_CONFIG[1].overrides,
        '3.5': {
          phase2Start: {
            at: '2027-02-05T12:00:00+08:00',
            hasTime: true,
            estimated: false,
          },
          manualPhase2: true,
        },
      },
    };
    const manualWins = resolveGameUpdate(userManualConfig, jan2027Ms, customSchedule);
    expect(manualWins.patchProgress.phaseSplitSource).toBe('configured');
    expect(formatPatchPhaseDates(manualWins.patchProgress.phases[0], 'utc+8').endDateText).toBe('5 Feb 2027');
  });

  it('renders consolidated upcoming schedule strip and per-card UP banner characters + remaining days across all 4 games', () => {
    const dec12Ms = Date.parse('2026-12-12T16:14:00+08:00');
    render(
      <GameUpdatesSection
        games={GAMING_HUB_DEFAULT_GAMES}
        initialNowMs={dec12Ms}
        localIsUtc8Override={true}
      />,
    );

    const upcomingSection = screen.getByRole('region', { name: 'Upcoming schedule across games' });
    const rows = within(upcomingSection).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('16 Dec');
    expect(rows[0]).toHaveTextContent('Genshin');
    expect(rows[0]).toHaveTextContent('v7.3 Update');
    expect(rows[1]).toHaveTextContent('22 Dec');
    expect(rows[1]).toHaveTextContent('WuWa');
    expect(rows[1]).toHaveTextContent('v4.0 Update');
    expect(rows[2]).toHaveTextContent('23 Dec');
    expect(rows[2]).toHaveTextContent('HSR');
    expect(rows[2]).toHaveTextContent('v4.8 Update');
    expect(rows[3]).toHaveTextContent('1 Jan');
    expect(rows[3]).toHaveTextContent('ZZZ');
    expect(rows[3]).toHaveTextContent('v3.5 Livestream');
    expect(rows[4]).toHaveTextContent('13 Jan');
    expect(rows[4]).toHaveTextContent('ZZZ');
    expect(rows[4]).toHaveTextContent('v3.5 Update');

    // WuWa's v4.0 Special Program completed on 11 Dec, so card Next advances to v4.0 Update on 22 Dec
    const wuwaCard = screen.getByRole('article', { name: 'Wuthering Waves' });
    expect(wuwaCard.querySelector('.game-banner-avatars.is-multi')).not.toBeNull();
    expect(within(wuwaCard).getByText(/v4\.0 Update/)).toBeInTheDocument();
    expect(within(wuwaCard).getByText('22 Dec')).toBeInTheDocument();

    const zzzCard = screen.getByRole('article', { name: 'Zenless Zone Zero' });
    expect(zzzCard.querySelector('.game-banner-pill.has-avatars')).not.toBeNull();
    expect(within(zzzCard).getByText('Day 11 of 42')).toBeInTheDocument();
    expect(within(zzzCard).getByRole('img', { name: 'Sunbringer' })).toBeInTheDocument();
    expect(within(zzzCard).getByRole('img', { name: 'Robin' })).toBeInTheDocument();
    expect(within(zzzCard).getByText('19d left')).toBeInTheDocument();
    expect(within(zzzCard).getByText('Ends 1 Jan')).toBeInTheDocument();
    expect(within(zzzCard).queryByText(/pull/i)).not.toBeInTheDocument();

    const genshinCard = screen.getByRole('article', { name: 'Genshin Impact' });
    expect(genshinCard.querySelector('.game-banner-pill.has-avatars')).not.toBeNull();
    expect(within(genshinCard).getByText('Day 39 of 42')).toBeInTheDocument();
    expect(within(genshinCard).getByRole('img', { name: 'Zibai' })).toBeInTheDocument();
    expect(within(genshinCard).getByRole('img', { name: 'Linnea' })).toBeInTheDocument();
    expect(within(genshinCard).getByText('3d left')).toBeInTheDocument();
    expect(within(genshinCard).getByText('Ends 16 Dec')).toBeInTheDocument();
    expect(within(genshinCard).queryByText(/pull/i)).not.toBeInTheDocument();

    // If all banner avatars fail to load, card falls back to the UP character text cleanly
    fireEvent.error(within(genshinCard).getByRole('img', { name: 'Zibai' }));
    fireEvent.error(within(genshinCard).getByRole('img', { name: 'Linnea' }));
    expect(within(genshinCard).getByText('Zibai, Linnea')).toBeInTheDocument();

    // 4-character banners (e.g. HSR Phase 1 on Nov 23) get the dense stacked class with all 4 portraits
    cleanup();
    render(
      <GameUpdatesSection
        games={[GAMING_HUB_DEFAULT_GAMES[3]]}
        initialNowMs={REF_NOW_MS}
        localIsUtc8Override={true}
      />,
    );
    const hsrCard = screen.getByRole('article', { name: 'Honkai: Star Rail' });
    expect(hsrCard.querySelector('.game-banner-avatars.is-dense')).not.toBeNull();
    expect(within(hsrCard).getByRole('img', { name: 'Aeon Aha' })).toBeInTheDocument();
    expect(within(hsrCard).getByRole('img', { name: 'Silver Wolf LV.999' })).toBeInTheDocument();
    expect(within(hsrCard).getByRole('img', { name: 'Sparxie' })).toBeInTheDocument();
    expect(within(hsrCard).getByRole('img', { name: 'Yao Guang' })).toBeInTheDocument();
  });

  it('displays official announcement hero artwork, post thumbnails, and edit/Escape behavior in Full timeline popup', () => {
    const dec12Ms = Date.parse('2026-12-12T16:14:00+08:00');
    const onEditGame = vi.fn();
    const samplePosts: GamingPostItem[] = [
      {
        id: 'genshin-impact:101',
        gameId: 'genshin-impact',
        gameShortTitle: 'Genshin',
        gameTitle: 'Genshin Impact',
        category: 'notice',
        title: 'Version 7.3 Special Program Preview & New Quests',
        url: 'https://www.hoyolab.com/article/101',
        publishedAt: '2026-12-11T12:00:00Z',
        source: 'hoyolab',
        imageUrl: 'https://upload-os-bbs.hoyolab.com/upload/2026/12/11/hero-v73.jpg',
      },
      {
        id: 'genshin-impact:102',
        gameId: 'genshin-impact',
        gameShortTitle: 'Genshin',
        gameTitle: 'Genshin Impact',
        category: 'event',
        title: '"Team Cryo Archon" In-Game Photo Event',
        url: 'https://www.hoyolab.com/article/102',
        publishedAt: '2026-12-10T10:00:00Z',
        source: 'hoyolab',
        imageUrl: 'https://upload-os-bbs.hoyolab.com/upload/2026/12/10/event-photo.png',
      },
    ];

    render(
      <GameUpdatesSection
        games={GAMING_HUB_DEFAULT_GAMES}
        posts={samplePosts}
        initialNowMs={dec12Ms}
        localIsUtc8Override={true}
        onEditGame={onEditGame}
      />,
    );

    const genshinCard = screen.getByRole('article', { name: 'Genshin Impact' });
    fireEvent.click(within(genshinCard).getByRole('button', { name: /Full timeline/i }));

    const dialog = screen.getByRole('dialog', { name: /Genshin Impact/i });
    const phaseSection = within(dialog).getByRole('region', {
      name: 'Patch phases and UP banners',
    });
    expect(phaseSection.querySelectorAll('.game-timeline-banner-card')).toHaveLength(1);
    const barSegments = phaseSection.querySelectorAll('.game-timeline-phase-segment');
    expect(barSegments).toHaveLength(2);
    expect(barSegments[1]).toHaveClass('is-current');
    const heroImg = within(dialog).getByRole('img', { name: 'Version 7.3 Special Program Preview & New Quests' });
    expect(heroImg).toHaveAttribute('src', 'https://upload-os-bbs.hoyolab.com/upload/2026/12/11/hero-v73.jpg');
    expect(within(dialog).getByText('"Team Cryo Archon" In-Game Photo Event')).toBeInTheDocument();
    expect(within(dialog).getByText('Zibai')).toBeInTheDocument();
    expect(within(dialog).getByText('Linnea')).toBeInTheDocument();
    expect(within(dialog).getByText('Previous Phase 1:')).toBeInTheDocument();
    expect(within(dialog).getByText('Mitya, Furina')).toBeInTheDocument();

    // If an avatar image fails to load, hide it cleanly with zero letter fallback
    const currentAvatar = dialog.querySelector('img.game-timeline-current-avatar')!;
    fireEvent.error(currentAvatar);
    expect(dialog.querySelectorAll('img.game-timeline-current-avatar')).toHaveLength(1);
    expect(dialog.querySelector('.game-timeline-unit-crest')).toBeNull();

    // Edit schedule action inside popup closes the timeline popup and opens editor for Genshin
    fireEvent.click(within(dialog).getByRole('button', { name: 'Edit schedule' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onEditGame).toHaveBeenCalledWith(expect.objectContaining({ id: 'genshin-impact' }));
  });

  it('overrides an estimated livestream range window when official news confirms the livestream broadcast', () => {
    const dec12Ms = Date.parse('2026-12-12T17:15:00+08:00');
    const estimatedWuWa: GameUpdateConfig = {
      ...GAMING_HUB_DEFAULT_GAMES[2],
      overrides: {
        '3.8': {
          ...GAMING_HUB_DEFAULT_GAMES[2].overrides!['3.8'],
          nextLivestream: {
            at: '2026-12-11T19:00:00+08:00',
            endAt: '2026-12-16T23:59:00+08:00',
            isDateRange: true,
            hasTime: false,
            estimated: true,
          },
        },
      },
    };

    // Without news override, it still renders the estimated multi-day window
    const beforeNews = resolveGameUpdate(estimatedWuWa, dec12Ms);
    expect(beforeNews.milestones[1].isDateRange).toBe(true);
    expect(beforeNews.milestones[1].status).toBe('live-window');
    expect(beforeNews.nextEvent?.kind).toBe('livestream');

    // Once official news detects the finished v4.0 broadcast, livestream flips to Completed and Next becomes v4.0 Update
    const afterNews = resolveGameUpdate(estimatedWuWa, dec12Ms, [
      {
        gameId: 'wuthering-waves',
        version: '4.0',
        livestreamAt: '2026-12-11T12:45:11.000Z',
        sourceTitle: 'Wuthering Waves Version 4.0 Preview Special Broadcast',
        sourceUrl: 'https://www.youtube.com/watch?v=Kb8wSnPD7FE',
        detectedAt: '2026-12-11T12:45:11.000Z',
      },
    ]);
    expect(afterNews.milestones[1].status).toBe('completed');
    expect(afterNews.milestones[1].estimated).toBe(false);
    expect(afterNews.nextEvent?.kind).toBe('next-update');
    expect(afterNews.officialScheduleSource?.title).toBe(
      'Wuthering Waves Version 4.0 Preview Special Broadcast',
    );
  });

  it('hides the secondary preview row during Phase 1 when no Phase 2 characters are configured', () => {
    const phase1NoPreview: GameUpdateConfig = {
      ...GAME_UPDATES_CONFIG[0],
      overrides: {
        '7.2': {
          phase1Banner: 'Mitya, Furina',
        },
      },
    };
    render(
      <GameUpdatesSection
        games={[phase1NoPreview]}
        initialNowMs={REF_NOW_MS}
        localIsUtc8Override={true}
      />,
    );

    const genshinCard = screen.getByRole('article', { name: 'Genshin Impact' });
    fireEvent.click(within(genshinCard).getByRole('button', { name: /Full timeline/i }));
    const dialog = screen.getByRole('dialog', { name: /Genshin Impact/i });
    expect(within(dialog).getByText('Mitya')).toBeInTheDocument();
    expect(within(dialog).getByText('Furina')).toBeInTheDocument();
    expect(dialog.querySelector('.game-timeline-secondary-phase')).toBeNull();
  });
});
