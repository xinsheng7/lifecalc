'use client';

import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowUpRight, CalendarClock, Coins, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { GameUpdatesSection } from '@/src/components/dashboard/GameUpdatesSection';
import { GamePostsFeed } from '@/src/components/gaming/GamePostsFeed';
import { MonthlyPassTrackerSection } from '@/src/components/gaming/MonthlyPassTrackerSection';
import {
  HONKAI_STAR_RAIL_CONFIG,
  type GameAccent,
  type GameUpdateConfig,
  type PatchCycleOverride,
} from '@/src/data/gameUpdates';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import {
  calculateGamingSpendSummary,
  cloneDefaultGames,
  DEFAULT_GAMING_HUB_STATE,
  EXTRA_GAME_PRESETS,
  GAMING_HUB_KEY,
  normalizeGamingHubState,
} from '@/src/state/gamingHub';
import type { GamingHubState, GamingPassCycle, GamingPassItem } from '@/src/state/gamingHub';
import type { FinanceState, SubscriptionItem } from '@/src/types/finance';
import type { GamingNewsScheduleOverride } from '@/src/types/gamingPosts';
import { formatCurrency } from '@/src/utils/formatters';
import { resolveGameUpdate } from '@/src/utils/gameUpdates';
import { GAMING_SCHEDULES_UPDATED_EVENT, readCachedGamingNewsSchedules } from '@/src/utils/gamingPosts';
import './gamingHub.css';

export type GamingHubTab = 'updates' | 'planner';

interface GamingHubPageProps {
  activeTab?: GamingHubTab;
  onTabChange?: (tab: GamingHubTab) => void;
  onOpenPokemonGo?: () => void;
  initialNowMs?: number;
}

interface GameDraft {
  id: string | null;
  title: string;
  shortTitle: string;
  accent: GameAccent;
  currentVersion: string;
  nextVersion: string;
  currentStartDate: string;
  cycleDays: number;
  livestreamLeadDays: number;
  phase2StartDate: string;
  initialPhase2StartDate: string;
  phase1Banner: string;
  phase2Banner: string;
  nextLivestreamDate: string;
  nextUpdateDate: string;
  showOnDashboard: boolean;
}

interface PassDraft {
  gameId: string;
  name: string;
  amountMyr: number;
  cycle: GamingPassCycle;
}

function isoDateFromTimestamp(ts?: string): string {
  if (!ts) return '';
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms + 8 * 3_600_000);
  return shifted.toISOString().slice(0, 10);
}

function toUtc8StartIso(dateIso: string, hour: number): string {
  return `${dateIso}T${String(hour).padStart(2, '0')}:00:00+08:00`;
}

function slugifyGameId(title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  return base || `game-${Date.now()}`;
}

export function GamingHubPage({ activeTab, onTabChange, onOpenPokemonGo, initialNowMs }: GamingHubPageProps = {}) {
  const [localTab, setLocalTab] = useState<GamingHubTab>(activeTab ?? 'updates');
  const currentTab = activeTab ?? localTab;
  const switchTab = (next: GamingHubTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const [hub, setHub] = useLocalStorage<GamingHubState>(
    GAMING_HUB_KEY,
    DEFAULT_GAMING_HUB_STATE,
    normalizeGamingHubState,
  );
  const [finance, setFinance] = useLocalStorage<FinanceState>(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
  );

  const [gameDrawerOpen, setGameDrawerOpen] = useState(false);
  const [gameDraft, setGameDraft] = useState<GameDraft>({
    id: null,
    title: '',
    shortTitle: '',
    accent: 'custom',
    currentVersion: '1.0',
    nextVersion: '1.1',
    currentStartDate: new Date().toISOString().slice(0, 10),
    cycleDays: 42,
    livestreamLeadDays: 12,
    phase2StartDate: '',
    initialPhase2StartDate: '',
    phase1Banner: '',
    phase2Banner: '',
    nextLivestreamDate: '',
    nextUpdateDate: '',
    showOnDashboard: false,
  });
  const [passDrawerOpen, setPassDrawerOpen] = useState(false);
  const [passDraft, setPassDraft] = useState<PassDraft>({
    gameId: hub.games[0]?.id ?? '',
    name: '',
    amountMyr: 24.9,
    cycle: 'monthly',
  });
  const [formError, setFormError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [nowMs] = useState(() => initialNowMs ?? Date.now());
  const [newsSchedules, setNewsSchedules] = useState<GamingNewsScheduleOverride[]>(() =>
    initialNowMs !== undefined ? [] : readCachedGamingNewsSchedules(),
  );
  useEffect(() => {
    if (initialNowMs !== undefined) return;
    const onSchedules = (event: Event) => {
      const custom = event as CustomEvent<GamingNewsScheduleOverride[]>;
      setNewsSchedules(Array.isArray(custom.detail) ? custom.detail : readCachedGamingNewsSchedules());
    };
    window.addEventListener(GAMING_SCHEDULES_UPDATED_EVENT, onSchedules);
    return () => {
      window.removeEventListener(GAMING_SCHEDULES_UPDATED_EVENT, onSchedules);
    };
  }, [initialNowMs]);

  const spendSummary = useMemo(() => calculateGamingSpendSummary(hub.passes), [hub.passes]);

  const openAddGame = () => {
    setFormError('');
    setGameDraft({
      id: null,
      title: '',
      shortTitle: '',
      accent: 'custom',
      currentVersion: '1.0',
      nextVersion: '1.1',
      currentStartDate: new Date().toISOString().slice(0, 10),
      cycleDays: 42,
      livestreamLeadDays: 12,
      phase2StartDate: '',
      initialPhase2StartDate: '',
      phase1Banner: '',
      phase2Banner: '',
      nextLivestreamDate: '',
      nextUpdateDate: '',
      showOnDashboard: false,
    });
    setGameDrawerOpen(true);
  };

  const openEditGame = (game: GameUpdateConfig) => {
    setFormError('');
    const resolved = resolveGameUpdate(game, nowMs, newsSchedules);
    const currentOverride = game.overrides?.[resolved.currentVersion];
    const activePhase2Iso = currentOverride?.phase2Start?.at
      ?? (!resolved.patchProgress.phases[0].estimated
        ? new Date(resolved.patchProgress.phases[1].startMs).toISOString()
        : game.phase2Start?.at);
    const prefilledPhase2 = isoDateFromTimestamp(activePhase2Iso);
    setGameDraft({
      id: game.id,
      title: game.title,
      shortTitle: game.shortTitle,
      accent: game.accent,
      currentVersion: game.currentVersion,
      nextVersion: game.nextVersion,
      currentStartDate: isoDateFromTimestamp(game.currentVersionStart.at),
      cycleDays: game.cycleDays,
      livestreamLeadDays: game.livestreamLeadDays,
      phase2StartDate: prefilledPhase2,
      initialPhase2StartDate: prefilledPhase2,
      phase1Banner: currentOverride?.phase1Banner ?? '',
      phase2Banner: currentOverride?.phase2Banner ?? '',
      nextLivestreamDate: isoDateFromTimestamp(game.nextLivestream?.at),
      nextUpdateDate: isoDateFromTimestamp(game.nextVersionUpdate?.at),
      showOnDashboard: game.showOnDashboard !== false,
    });
    setGameDrawerOpen(true);
  };

  const applyPreset = (preset: (typeof EXTRA_GAME_PRESETS)[number]) => {
    if (hub.games.some(g => g.id === preset.presetId)) {
      setStatusMessage(`${preset.title} is already in your Gaming Hub.`);
      return;
    }
    const newGame: GameUpdateConfig = {
      id: preset.presetId,
      title: preset.title,
      shortTitle: preset.shortTitle,
      accent: preset.accent,
      ...(preset.logoSrc ? { logoSrc: preset.logoSrc } : {}),
      showOnDashboard: preset.showOnDashboard ?? false,
      cycleDays: preset.cycleDays,
      livestreamLeadDays: preset.livestreamLeadDays,
      defaultLivestreamHourUtc8: preset.defaultLivestreamHourUtc8,
      defaultMaintenanceHoursUtc8: preset.defaultMaintenanceHoursUtc8,
      currentVersion: preset.currentVersion,
      nextVersion: preset.nextVersion,
      currentVersionStart: structuredClone(preset.currentVersionStart),
      ...(preset.nextLivestream ? { nextLivestream: structuredClone(preset.nextLivestream) } : {}),
      ...(preset.nextVersionUpdate ? { nextVersionUpdate: structuredClone(preset.nextVersionUpdate) } : {}),
      ...(preset.overrides ? { overrides: structuredClone(preset.overrides) } : {}),
    };
    void setHub(current => {
      const nextDismissed = (current.dismissedDefaultIds ?? []).filter(id => id !== newGame.id);
      return {
        ...current,
        games: [...current.games, newGame],
        ...(nextDismissed.length > 0 ? { dismissedDefaultIds: nextDismissed } : { dismissedDefaultIds: undefined }),
      };
    });
    setGameDrawerOpen(false);
    setStatusMessage(`Added ${preset.title} to your Gaming Hub.`);
  };

  const handleSaveGame = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = gameDraft.title.trim();
    const shortTitle = gameDraft.shortTitle.trim() || title.slice(0, 14);
    if (!title || !gameDraft.currentVersion.trim() || !gameDraft.nextVersion.trim() || !gameDraft.currentStartDate) {
      setFormError('Fill in game title, version numbers, and current version start date.');
      return;
    }
    const existing = gameDraft.id ? hub.games.find(g => g.id === gameDraft.id) : undefined;
    const id = existing?.id ?? (() => {
      const base = slugifyGameId(title);
      return hub.games.some(g => g.id === base) ? `${base}-${Date.now().toString(36)}` : base;
    })();

    const existingResolved = existing ? resolveGameUpdate(existing, nowMs, newsSchedules) : null;
    const baseOverrides: Record<string, PatchCycleOverride> = existing?.overrides && !gameDraft.nextUpdateDate && !gameDraft.nextLivestreamDate
      ? structuredClone(existing.overrides)
      : {};
    const trimmedCurrentVer = gameDraft.currentVersion.trim();
    const versionEdited = Boolean(existing && trimmedCurrentVer !== existing.currentVersion);
    const targetOverrideVersion = versionEdited
      ? trimmedCurrentVer
      : (existingResolved?.currentVersion ?? trimmedCurrentVer);
    const prevVersionOverride = baseOverrides[targetOverrideVersion];
    const phase2Changed = gameDraft.phase2StartDate !== gameDraft.initialPhase2StartDate;
    const keepManualPhase2 = phase2Changed || Boolean(prevVersionOverride?.manualPhase2);

    if (gameDraft.phase2StartDate) {
      if (phase2Changed || prevVersionOverride?.phase2Start) {
        baseOverrides[targetOverrideVersion] = {
          ...prevVersionOverride,
          phase2Start: {
            at: toUtc8StartIso(gameDraft.phase2StartDate, 12),
            hasTime: true,
            estimated: false,
          },
          ...(keepManualPhase2 ? { manualPhase2: true } : {}),
        };
      }
    } else if (phase2Changed) {
      const { phase2Start: _removedPhase2, ...restOverride } = prevVersionOverride ?? {};
      void _removedPhase2;
      baseOverrides[targetOverrideVersion] = { ...restOverride, manualPhase2: true };
    }

    const p1Banner = gameDraft.phase1Banner.trim().slice(0, 140);
    const p2Banner = gameDraft.phase2Banner.trim().slice(0, 140);
    if (p1Banner || p2Banner || baseOverrides[targetOverrideVersion]) {
      const nextOv: PatchCycleOverride = {
        ...prevVersionOverride,
        ...baseOverrides[targetOverrideVersion],
      };
      if (p1Banner) nextOv.phase1Banner = p1Banner;
      else delete nextOv.phase1Banner;
      if (p2Banner) nextOv.phase2Banner = p2Banner;
      else delete nextOv.phase2Banner;
      if (Object.keys(nextOv).length > 0) {
        baseOverrides[targetOverrideVersion] = nextOv;
      } else {
        delete baseOverrides[targetOverrideVersion];
      }
    }

    const updatedGame: GameUpdateConfig = {
      id,
      title,
      shortTitle,
      accent: gameDraft.accent,
      ...(existing?.logoSrc ? { logoSrc: existing.logoSrc } : {}),
      showOnDashboard: gameDraft.showOnDashboard,
      cycleDays: Math.max(7, Math.min(365, Math.round(gameDraft.cycleDays))),
      livestreamLeadDays: Math.max(0, Math.min(60, Math.round(gameDraft.livestreamLeadDays))),
      defaultLivestreamHourUtc8: existing?.defaultLivestreamHourUtc8 ?? 19,
      defaultMaintenanceHoursUtc8: existing?.defaultMaintenanceHoursUtc8 ?? [6, 11],
      currentVersion: gameDraft.currentVersion.trim(),
      nextVersion: gameDraft.nextVersion.trim(),
      currentVersionStart: {
        at: toUtc8StartIso(gameDraft.currentStartDate, 11),
        hasTime: false,
        estimated: false,
      },
      ...(gameDraft.nextLivestreamDate
        ? {
            nextLivestream: {
              at: toUtc8StartIso(gameDraft.nextLivestreamDate, existing?.defaultLivestreamHourUtc8 ?? 19),
              hasTime: true,
              estimated: false,
            },
          }
        : {}),
      ...(gameDraft.nextUpdateDate
        ? {
            nextVersionUpdate: {
              at: toUtc8StartIso(gameDraft.nextUpdateDate, 6),
              endAt: toUtc8StartIso(gameDraft.nextUpdateDate, 11),
              hasTime: true,
              estimated: false,
            },
          }
        : {}),
      ...(Object.keys(baseOverrides).length > 0 ? { overrides: baseOverrides } : {}),
    };

    void setHub(current => ({
      ...current,
      games: existing
        ? current.games.map(g => (g.id === id ? updatedGame : g))
        : [...current.games, updatedGame],
    }));
    setGameDrawerOpen(false);
    setStatusMessage(existing ? `Updated ${title} schedule.` : `Added ${title}.`);
  };

  const handleDeleteGame = (game: GameUpdateConfig) => {
    if (hub.games.length <= 1) {
      setStatusMessage('Keep at least one game in the schedule.');
      return;
    }
    if (!window.confirm(`Remove ${game.title} from Gaming Hub?`)) return;
    void setHub(current => {
      const nextDismissed = game.id === HONKAI_STAR_RAIL_CONFIG.id
        ? Array.from(new Set([...(current.dismissedDefaultIds ?? []), game.id]))
        : current.dismissedDefaultIds;
      return {
        ...current,
        games: current.games.filter(g => g.id !== game.id),
        passes: current.passes.filter(p => p.gameId !== game.id),
        monthlyPassTrackers: current.monthlyPassTrackers,
        ...(nextDismissed && nextDismissed.length > 0 ? { dismissedDefaultIds: nextDismissed } : {}),
      };
    });
    setStatusMessage(`Removed ${game.title}.`);
  };

  const handleResetDefaults = () => {
    if (!window.confirm('Reset game patch schedules to LifeCalc defaults? Your monthly passes and trackers will stay intact.')) return;
    void setHub(current => ({
      games: cloneDefaultGames(),
      passes: current.passes,
      monthlyPassTrackers: current.monthlyPassTrackers,
    }));
    setStatusMessage('Restored default patch schedules.');
  };

  const openAddPass = (preset?: { gameId?: string; name?: string }) => {
    setFormError('');
    setPassDraft({
      gameId: preset?.gameId || hub.games[0]?.id || '',
      name: preset?.name || '',
      amountMyr: 24.9,
      cycle: 'monthly',
    });
    setPassDrawerOpen(true);
  };

  const handleSavePass = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!passDraft.name.trim() || !Number.isFinite(passDraft.amountMyr) || passDraft.amountMyr <= 0) {
      setFormError('Enter a pass name and positive MYR amount.');
      return;
    }
    const created: GamingPassItem = {
      id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pass-${Date.now()}`,
      gameId: passDraft.gameId || hub.games[0]?.id || 'custom',
      name: passDraft.name.trim().slice(0, 100),
      amountMyr: Math.round(passDraft.amountMyr * 100) / 100,
      cycle: passDraft.cycle,
      active: true,
    };
    void setHub(current => ({ ...current, passes: [...current.passes, created] }));
    setPassDrawerOpen(false);
    setStatusMessage(`Added ${created.name}.`);
  };

  const handleLinkPassToFinance = async (pass: GamingPassItem) => {
    if (pass.linkedSubscriptionId && finance.subscriptions.some(s => s.id === pass.linkedSubscriptionId)) {
      setStatusMessage(`${pass.name} is already tracked in Finance Subscriptions.`);
      return;
    }
    const gameTitle = hub.games.find(g => g.id === pass.gameId)?.shortTitle ?? 'Game';
    const monthlyEquivalent = pass.cycle === 'patch'
      ? Math.round(((pass.amountMyr * 30) / 42) * 100) / 100
      : pass.amountMyr;
    const confirmed = window.confirm(
      `Add "${gameTitle}: ${pass.name}" (${formatCurrency(monthlyEquivalent)}/month) to Finance Subscriptions?`,
    );
    if (!confirmed) return;

    const subId = `gaming-${pass.id}`;
    const newSub: SubscriptionItem = {
      id: subId,
      name: `${gameTitle} (${pass.name})`,
      amount: monthlyEquivalent,
      billingCycle: 'monthly',
      category: 'entertainment',
      isActive: true,
      notes: 'Added from Gaming Hub',
    };
    await setFinance(current => ({
      ...current,
      subscriptions: current.subscriptions.some(s => s.id === subId)
        ? current.subscriptions
        : [...current.subscriptions, newSub],
    }));
    await setHub(current => ({
      ...current,
      passes: current.passes.map(p => (p.id === pass.id ? { ...p, linkedSubscriptionId: subId } : p)),
    }));
    setStatusMessage(`Added ${pass.name} to Finance Subscriptions.`);
  };

  return (
    <div className="page-shell gaming-hub-page">
      <PageHeader
        eyebrow="Gaming Hub"
        title={currentTab === 'updates' ? 'Patch schedules' : 'Monthly passes and budget'}
        accent="green"
        description={
          currentTab === 'updates'
            ? 'Track patch schedules, phase timelines, and official game posts.'
            : 'Track monthly pass lock status, renewal dates, and gaming spending in MYR.'
        }
        control={
          <div className="gaming-hub-header-actions">
            <nav className="gaming-hub-tabs" aria-label="Gaming Hub sections">
              <button
                type="button"
                aria-current={currentTab === 'updates' ? 'page' : undefined}
                onClick={() => switchTab('updates')}
              >
                <CalendarClock size={15} aria-hidden="true" />
                <span>Patch schedules</span>
              </button>
              <button
                type="button"
                aria-current={currentTab === 'planner' ? 'page' : undefined}
                onClick={() => switchTab('planner')}
              >
                <Coins size={15} aria-hidden="true" />
                <span>Passes &amp; spend</span>
              </button>
            </nav>
          </div>
        }
      />

      {statusMessage && (
        <p className="gaming-status-msg" role="status" aria-live="polite">
          {statusMessage}
        </p>
      )}

      {currentTab === 'updates' ? (
        <>
          <div className="gaming-toolbar">
            <p className="ui-description">
              Tracking {hub.games.length} {hub.games.length === 1 ? 'game' : 'games'} (Home stays at 3 pinned). Edit any card to adjust version numbers, cycle length, or confirmed dates.
            </p>
            <div className="gaming-toolbar-right">
              <button type="button" className="ui-button ui-secondary" onClick={handleResetDefaults}>
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
              <button type="button" className="ui-button ui-primary" onClick={openAddGame}>
                <Plus size={15} aria-hidden="true" />
                <span>Add game</span>
              </button>
            </div>
          </div>

          <GameUpdatesSection
            games={hub.games}
            initialNowMs={initialNowMs}
            newsSchedules={newsSchedules}
            onEditGame={openEditGame}
            onDeleteGame={hub.games.length > 1 ? handleDeleteGame : undefined}
          />

          <GamePostsFeed />
        </>
      ) : (
        <>
          <MonthlyPassTrackerSection
            games={hub.games}
            trackers={hub.monthlyPassTrackers ?? []}
            passes={hub.passes}
            initialNowMs={initialNowMs}
            onLogPurchase={tracker => openAddPass({ gameId: tracker.gameId, name: tracker.passName })}
            onChangeTrackers={(updater) =>
              void setHub(current => ({
                ...current,
                monthlyPassTrackers: updater(current.monthlyPassTrackers ?? []),
              }))
            }
          />

          <section className="gaming-spend-panel" aria-labelledby="gaming-spend-title">
            <div className="gaming-spend-head">
              <div>
                <h2 id="gaming-spend-title">Monthly passes and gaming budget (MYR)</h2>
                <p>Track Welkin, Inter-Knot, Lunite, Battle Pass, or top-ups and optionally sync passes into Finance Subscriptions.</p>
              </div>
              <button type="button" className="ui-button ui-primary" onClick={() => openAddPass()}>
                <Coins size={15} aria-hidden="true" />
                <span>Add pass or spend</span>
              </button>
            </div>

            <dl className="gaming-spend-kpis">
              <div>
                <dt>Monthly recurring</dt>
                <dd>{formatCurrency(spendSummary.monthlyRecurringMyr)}</dd>
              </div>
              <div>
                <dt>Projected annual</dt>
                <dd>{formatCurrency(spendSummary.annualRecurringMyr)}</dd>
              </div>
              <div>
                <dt>One-time top-ups</dt>
                <dd>{formatCurrency(spendSummary.oneTimeTotalMyr)}</dd>
              </div>
            </dl>

            {hub.passes.length > 0 ? (
              <ul className="gaming-pass-list">
                {hub.passes.map(pass => {
                  const gameName = hub.games.find(g => g.id === pass.gameId)?.shortTitle ?? 'Game';
                  const cycleLabel = pass.cycle === 'monthly'
                    ? 'Monthly'
                    : pass.cycle === 'patch'
                      ? 'Per 42-day patch'
                      : 'One-time';
                  const isLinked = Boolean(
                    pass.linkedSubscriptionId
                    && finance.subscriptions.some(s => s.id === pass.linkedSubscriptionId),
                  );
                  return (
                    <li key={pass.id} className="gaming-pass-row">
                      <label className="gaming-pass-info">
                        <input
                          type="checkbox"
                          checked={pass.active}
                          aria-label={`Toggle ${pass.name}`}
                          onChange={() =>
                            void setHub(current => ({
                              ...current,
                              passes: current.passes.map(p => (p.id === pass.id ? { ...p, active: !p.active } : p)),
                            }))
                          }
                        />
                        <span>
                          <strong>{pass.name}</strong>
                          <small>{gameName}, {cycleLabel}</small>
                        </span>
                      </label>
                      <div className="gaming-pass-end">
                        <strong>{formatCurrency(pass.amountMyr)}</strong>
                        {pass.cycle !== 'one-time' && (
                          <button
                            type="button"
                            className="ui-button ui-secondary"
                            disabled={isLinked}
                            onClick={() => void handleLinkPassToFinance(pass)}
                          >
                            {isLinked ? 'In Finance' : 'Sync to Finance'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ui-icon-button"
                          aria-label={`Delete ${pass.name}`}
                          onClick={() =>
                            void setHub(current => ({
                              ...current,
                              passes: current.passes.filter(p => p.id !== pass.id),
                            }))
                          }
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="ui-empty-state">
                No passes or top-ups recorded yet. Add your monthly passes to keep gaming spend visible alongside your budget.
              </p>
            )}
          </section>
        </>
      )}

      {onOpenPokemonGo && (
        <aside className="gaming-pogo-banner" aria-label="Pokémon GO shortcut">
          <div>
            <strong>Pokémon GO Raids &amp; Item Bag</strong>
            <small>Live 5-Star Raids, Mega Raids, Max Spots timeline, and bag capacity tracker.</small>
          </div>
          <button type="button" className="ui-button ui-secondary" onClick={onOpenPokemonGo}>
            <span>Open Pokémon GO</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </aside>
      )}

      <AppDrawer
        open={gameDrawerOpen}
        title={gameDraft.id ? 'Edit game schedule' : 'Add game to Gaming Hub'}
        subtitle="Patch progress and countdowns auto-roll forward using the cycle length."
        onClose={() => setGameDrawerOpen(false)}
        onSubmit={handleSaveGame}
        footer={
          <DrawerActions
            onCancel={() => setGameDrawerOpen(false)}
            label={gameDraft.id ? 'Save schedule' : 'Add game'}
          />
        }
      >
        <div className="ui-fields">
          {formError && <p className="input-error" role="alert">{formError}</p>}
          {!gameDraft.id && EXTRA_GAME_PRESETS.some(p => !hub.games.some(g => g.id === p.presetId)) && (
            <div>
              <p className="ui-description" style={{ marginBottom: 8 }}>Quick add preset:</p>
              <div className="gaming-presets-row">
                {EXTRA_GAME_PRESETS.filter(p => !hub.games.some(g => g.id === p.presetId)).map(preset => (
                  <button
                    key={preset.presetId}
                    type="button"
                    className="ui-button ui-secondary"
                    onClick={() => applyPreset(preset)}
                  >
                    + {preset.title}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label htmlFor="gaming-title">
            Game title
            <input
              id="gaming-title"
              type="text"
              required
              maxLength={100}
              placeholder="e.g. Honkai: Star Rail"
              value={gameDraft.title}
              onChange={e => { const title = e.currentTarget.value; setGameDraft(c => ({ ...c, title })); }}
            />
          </label>
          <label htmlFor="gaming-short-title">
            Short label
            <input
              id="gaming-short-title"
              type="text"
              maxLength={40}
              placeholder="e.g. HSR"
              value={gameDraft.shortTitle}
              onChange={e => { const shortTitle = e.currentTarget.value; setGameDraft(c => ({ ...c, shortTitle })); }}
            />
          </label>
          <label htmlFor="gaming-accent">
            Card accent
            <select
              id="gaming-accent"
              value={gameDraft.accent}
              onChange={e => { const accent = e.currentTarget.value as GameAccent; setGameDraft(c => ({ ...c, accent })); }}
            >
              <option value="genshin">Blue (Genshin)</option>
              <option value="zzz">Amber (ZZZ)</option>
              <option value="wuwa">Teal (WuWa)</option>
              <option value="hsr">Indigo (Star Rail)</option>
              <option value="custom">Forest green</option>
            </select>
          </label>
          <label htmlFor="gaming-cur-ver">
            Current version
            <input
              id="gaming-cur-ver"
              type="text"
              required
              maxLength={24}
              placeholder="e.g. 7.2"
              value={gameDraft.currentVersion}
              onChange={e => { const currentVersion = e.currentTarget.value; setGameDraft(c => ({ ...c, currentVersion })); }}
            />
          </label>
          <label htmlFor="gaming-next-ver">
            Next version
            <input
              id="gaming-next-ver"
              type="text"
              required
              maxLength={24}
              placeholder="e.g. 7.3"
              value={gameDraft.nextVersion}
              onChange={e => { const nextVersion = e.currentTarget.value; setGameDraft(c => ({ ...c, nextVersion })); }}
            />
          </label>
          <label htmlFor="gaming-start-date">
            Current version launch date (UTC+8)
            <input
              id="gaming-start-date"
              type="date"
              required
              value={gameDraft.currentStartDate}
              onChange={e => { const currentStartDate = e.currentTarget.value; setGameDraft(c => ({ ...c, currentStartDate })); }}
            />
          </label>
          <NumberInput
            id="gaming-cycle-days"
            label="Patch cycle length"
            value={gameDraft.cycleDays}
            suffix="days"
            integer
            min={7}
            onChange={cycleDays => setGameDraft(c => ({ ...c, cycleDays: Math.min(365, Math.max(7, cycleDays)) }))}
          />
          <NumberInput
            id="gaming-lead-days"
            label="Livestream lead time before update"
            value={gameDraft.livestreamLeadDays}
            suffix="days"
            integer
            min={0}
            onChange={livestreamLeadDays => setGameDraft(c => ({ ...c, livestreamLeadDays: Math.min(60, Math.max(0, livestreamLeadDays)) }))}
          />
          <label htmlFor="gaming-phase2-date">
            Confirmed Phase 2 start date (optional, blank auto-splits)
            <input
              id="gaming-phase2-date"
              type="date"
              value={gameDraft.phase2StartDate}
              onChange={e => { const phase2StartDate = e.currentTarget.value; setGameDraft(c => ({ ...c, phase2StartDate })); }}
            />
          </label>
          <label htmlFor="gaming-phase1-banner">
            Phase 1 UP banner characters (optional)
            <input
              id="gaming-phase1-banner"
              type="text"
              maxLength={140}
              placeholder="e.g. Sunbringer, Robin"
              value={gameDraft.phase1Banner}
              onChange={e => { const phase1Banner = e.currentTarget.value; setGameDraft(c => ({ ...c, phase1Banner })); }}
            />
          </label>
          <label htmlFor="gaming-phase2-banner">
            Phase 2 UP banner characters (optional)
            <input
              id="gaming-phase2-banner"
              type="text"
              maxLength={140}
              placeholder="e.g. Kafka, Alice"
              value={gameDraft.phase2Banner}
              onChange={e => { const phase2Banner = e.currentTarget.value; setGameDraft(c => ({ ...c, phase2Banner })); }}
            />
          </label>
          <label htmlFor="gaming-stream-date">
            Confirmed livestream date (optional, blank auto-projects)
            <input
              id="gaming-stream-date"
              type="date"
              value={gameDraft.nextLivestreamDate}
              onChange={e => { const nextLivestreamDate = e.currentTarget.value; setGameDraft(c => ({ ...c, nextLivestreamDate })); }}
            />
          </label>
          <label htmlFor="gaming-update-date">
            Confirmed next update date (optional, blank auto-projects)
            <input
              id="gaming-update-date"
              type="date"
              value={gameDraft.nextUpdateDate}
              onChange={e => { const nextUpdateDate = e.currentTarget.value; setGameDraft(c => ({ ...c, nextUpdateDate })); }}
            />
          </label>
          <label className="gaming-checkbox-row">
            <input
              type="checkbox"
              checked={gameDraft.showOnDashboard}
              onChange={e => { const showOnDashboard = e.currentTarget.checked; setGameDraft(c => ({ ...c, showOnDashboard })); }}
            />
            <span>Show this game on the main Home dashboard</span>
          </label>
        </div>
      </AppDrawer>

      <AppDrawer
        open={passDrawerOpen}
        title="Add gaming pass or spend"
        subtitle="Tracked in MYR"
        onClose={() => setPassDrawerOpen(false)}
        onSubmit={handleSavePass}
        footer={<DrawerActions onCancel={() => setPassDrawerOpen(false)} label="Add entry" />}
      >
        <div className="ui-fields">
          {formError && <p className="input-error" role="alert">{formError}</p>}
          <label htmlFor="pass-game">
            Game
            <select
              id="pass-game"
              value={passDraft.gameId}
              onChange={e => { const gameId = e.currentTarget.value; setPassDraft(c => ({ ...c, gameId })); }}
            >
              {hub.games.map(g => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
          </label>
          <label htmlFor="pass-name">
            Pass or item name
            <input
              id="pass-name"
              type="text"
              required
              maxLength={100}
              placeholder="e.g. Welkin Moon, Inter-Knot Membership, Battle Pass"
              value={passDraft.name}
              onChange={e => { const name = e.currentTarget.value; setPassDraft(c => ({ ...c, name })); }}
            />
          </label>
          <NumberInput
            id="pass-amount"
            label="Cost (MYR)"
            value={passDraft.amountMyr}
            prefix="RM"
            min={0}
            step={0.01}
            onChange={amountMyr => setPassDraft(c => ({ ...c, amountMyr }))}
          />
          <label htmlFor="pass-cycle">
            Billing frequency
            <select
              id="pass-cycle"
              value={passDraft.cycle}
              onChange={e => { const cycle = e.currentTarget.value as GamingPassCycle; setPassDraft(c => ({ ...c, cycle })); }}
            >
              <option value="monthly">Monthly (every 30 days)</option>
              <option value="patch">Per patch (every 42 days)</option>
              <option value="one-time">One-time top-up</option>
            </select>
          </label>
        </div>
      </AppDrawer>
    </div>
  );
}
