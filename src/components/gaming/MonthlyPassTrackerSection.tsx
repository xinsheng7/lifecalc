'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { CalendarSearch, Pencil, Plus, RotateCcw, ShieldAlert, Sparkles, Trash2, X } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { NumberInput } from '@/src/components/common/NumberInput';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import type { GameUpdateConfig } from '@/src/data/gameUpdates';
import {
  calculateGamingSpendSummary,
  createDefaultMonthlyPassTracker,
  type GamingMonthlyPassTracker,
  type GamingPassItem,
} from '@/src/state/gamingHub';
import { formatCurrency } from '@/src/utils/formatters';
import {
  calculateMonthlyPassStatus,
  formatPassIsoDate,
  getUtc8ServerDayInfo,
  isValidIsoCalendarDate,
  MONTHLY_PASS_CARD_DAYS,
  MONTHLY_PASS_DAILY_CURRENCY,
  MONTHLY_PASS_INSTANT_BONUS,
  MONTHLY_PASS_LOCK_THRESHOLD_DAYS,
  MONTHLY_PASS_OVERLIMIT_COMPENSATION,
  MONTHLY_PASS_THEORETICAL_MAX_DAYS,
  type MonthlyPassResetTiming,
} from '@/src/utils/monthlyPass';

interface MonthlyPassTrackerSectionProps {
  games: readonly GameUpdateConfig[];
  trackers: readonly GamingMonthlyPassTracker[];
  passes?: readonly GamingPassItem[];
  onLogPurchase?: (tracker: GamingMonthlyPassTracker) => void;
  onChangeTrackers: (updater: (current: GamingMonthlyPassTracker[]) => GamingMonthlyPassTracker[]) => void;
  initialNowMs?: number;
}

interface TrackerDraft {
  editingId: string | null;
  gameId: string;
  passName: string;
  bonusCurrencyName: string;
  dailyCurrencyName: string;
  benchmarkDate: string;
  benchmarkRemainingDays: number;
  benchmarkNote: string;
}

interface UndoRecord {
  message: string;
  previousTrackers: GamingMonthlyPassTracker[];
}

const RING_SIZE = 200;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = 74;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const LOCK_THRESHOLD_ANGLE_RAD =
  -Math.PI / 2 + (MONTHLY_PASS_LOCK_THRESHOLD_DAYS / MONTHLY_PASS_THEORETICAL_MAX_DAYS) * 2 * Math.PI;
const LOCK_THRESHOLD_ANGLE_DEG =
  -90 + (MONTHLY_PASS_LOCK_THRESHOLD_DAYS / MONTHLY_PASS_THEORETICAL_MAX_DAYS) * 360;
const LOCK_COS = Math.cos(LOCK_THRESHOLD_ANGLE_RAD);
const LOCK_SIN = Math.sin(LOCK_THRESHOLD_ANGLE_RAD);
const LOCK_TICK_X1 = Number((RING_CENTER + (RING_RADIUS - 5) * LOCK_COS).toFixed(2));
const LOCK_TICK_Y1 = Number((RING_CENTER + (RING_RADIUS - 5) * LOCK_SIN).toFixed(2));
const LOCK_TICK_X2 = Number((RING_CENTER + (RING_RADIUS + 6) * LOCK_COS).toFixed(2));
const LOCK_TICK_Y2 = Number((RING_CENTER + (RING_RADIUS + 6) * LOCK_SIN).toFixed(2));
const LOCK_LABEL_X = Number((RING_CENTER + (RING_RADIUS + 10.5) * LOCK_COS).toFixed(2));
const LOCK_LABEL_Y = Number((RING_CENTER + (RING_RADIUS + 10.5) * LOCK_SIN).toFixed(2));

function formatPassShortMonthDay(isoDate: string): string {
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(parsed));
}

type TrackerVisualTone = 'ready' | 'locked' | 'expiring';

function PassRingGauge({
  remainingDays,
  tone,
  gameTitle,
  passName,
}: {
  remainingDays: number;
  tone: TrackerVisualTone;
  gameTitle: string;
  passName: string;
}) {
  const clampedDays = Math.max(0, remainingDays);
  const baseDays = Math.min(clampedDays, MONTHLY_PASS_LOCK_THRESHOLD_DAYS);
  const excessDays = Math.max(0, clampedDays - MONTHLY_PASS_LOCK_THRESHOLD_DAYS);
  const baseRatio = Math.max(0, Math.min(1, baseDays / MONTHLY_PASS_THEORETICAL_MAX_DAYS));
  const baseDashOffset = Number((RING_CIRCUMFERENCE * (1 - baseRatio)).toFixed(2));
  const cappedExcessDays = Math.min(
    excessDays,
    MONTHLY_PASS_THEORETICAL_MAX_DAYS - MONTHLY_PASS_LOCK_THRESHOLD_DAYS,
  );
  const excessLength = Number(
    (RING_CIRCUMFERENCE * (cappedExcessDays / MONTHLY_PASS_THEORETICAL_MAX_DAYS)).toFixed(2),
  );

  return (
    <div className="gaming-pass-ring-column">
      <div
        className={`gaming-pass-ring-wrap is-${tone}`}
        role="img"
        aria-label={
          excessDays > 0
            ? `${gameTitle} ${passName}: ${remainingDays} of ${MONTHLY_PASS_THEORETICAL_MAX_DAYS} day cap, ${excessDays} days over the ${MONTHLY_PASS_LOCK_THRESHOLD_DAYS}-day lock threshold`
            : `${gameTitle} ${passName}: ${remainingDays} of ${MONTHLY_PASS_THEORETICAL_MAX_DAYS} day cap, ${MONTHLY_PASS_LOCK_THRESHOLD_DAYS}-day lock threshold marked`
        }
      >
        <svg
          className="gaming-pass-ring-svg"
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          width={RING_SIZE}
          height={RING_SIZE}
          aria-hidden="true"
        >
          <circle
            className="gaming-pass-ring-bg"
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            fill="none"
            strokeWidth={9}
          />
          <circle
            className={`gaming-pass-ring-arc is-${tone}`}
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            fill="none"
            strokeWidth={9}
            strokeLinecap={excessDays > 0 ? 'butt' : remainingDays > 0 ? 'round' : 'butt'}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={baseDashOffset}
            transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
          />
          {excessDays > 0 && (
            <circle
              className="gaming-pass-ring-excess"
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              fill="none"
              strokeWidth={9}
              strokeLinecap="butt"
              strokeDasharray={`${excessLength} ${RING_CIRCUMFERENCE.toFixed(2)}`}
              strokeDashoffset={0}
              transform={`rotate(${LOCK_THRESHOLD_ANGLE_DEG.toFixed(2)} ${RING_CENTER} ${RING_CENTER})`}
            />
          )}
          <line
            className="gaming-pass-ring-threshold-halo"
            x1={LOCK_TICK_X1}
            y1={LOCK_TICK_Y1}
            x2={LOCK_TICK_X2}
            y2={LOCK_TICK_Y2}
          />
          <line
            className="gaming-pass-ring-threshold"
            x1={LOCK_TICK_X1}
            y1={LOCK_TICK_Y1}
            x2={LOCK_TICK_X2}
            y2={LOCK_TICK_Y2}
          />
          <text
            className="gaming-pass-ring-threshold-label"
            x={LOCK_LABEL_X}
            y={LOCK_LABEL_Y}
            textAnchor="end"
            dominantBaseline="central"
          >
            {MONTHLY_PASS_LOCK_THRESHOLD_DAYS}d
          </text>
        </svg>

        <div className="gaming-pass-ring-center">
          <strong>{remainingDays}</strong>
          <span>{remainingDays === 1 ? 'day left' : 'days left'}</span>
          <small>/{MONTHLY_PASS_THEORETICAL_MAX_DAYS}d cap</small>
        </div>
      </div>

      {excessDays > 0 && (
        <div className="gaming-pass-ring-excess-indicator">
          <span className="gaming-pass-ring-excess-swatch" aria-hidden="true" />
          <span>+{excessDays}d over {MONTHLY_PASS_LOCK_THRESHOLD_DAYS}d</span>
        </div>
      )}
    </div>
  );
}

export function MonthlyPassTrackerSection({
  games,
  trackers,
  passes = [],
  onLogPurchase,
  onChangeTrackers,
  initialNowMs,
}: MonthlyPassTrackerSectionProps) {
  const [nowMs, setNowMs] = useState(() => initialNowMs ?? Date.now());
  const [queryDate, setQueryDate] = useState('');
  const [resetTiming, setResetTiming] = useState<MonthlyPassResetTiming>('after-reset');
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewAnchorRef = useRef<HTMLDivElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerError, setDrawerError] = useState('');
  const [undoRecord, setUndoRecord] = useState<UndoRecord | null>(null);

  useEffect(() => {
    if (initialNowMs !== undefined) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [initialNowMs]);

  useEffect(() => {
    if (!previewOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewOpen(false);
    };
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (previewAnchorRef.current && target instanceof Node && !previewAnchorRef.current.contains(target)) {
        setPreviewOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [previewOpen]);

  const liveServerInfo = useMemo(() => getUtc8ServerDayInfo(nowMs), [nowMs]);
  const hasSimulatedDate = queryDate.trim().length > 0 && isValidIsoCalendarDate(queryDate.trim());

  const [draft, setDraft] = useState<TrackerDraft>(() => ({
    editingId: null,
    gameId: games[0]?.id ?? 'genshin-impact',
    passName: 'Monthly Pass',
    bonusCurrencyName: 'Genesis Crystals',
    dailyCurrencyName: 'Primogems',
    benchmarkDate: liveServerInfo.serverDate,
    benchmarkRemainingDays: 30,
    benchmarkNote: '',
  }));

  const gamesById = useMemo(
    () => new Map(games.map(game => [game.id, game])),
    [games],
  );

  const availableGamesToAdd = useMemo(
    () => games.filter(game => !trackers.some(tracker => tracker.gameId === game.id)),
    [games, trackers],
  );

  const openAddDrawer = () => {
    const candidate = availableGamesToAdd[0] ?? games[0] ?? { id: 'custom-game', accent: 'custom' as const };
    const preset = createDefaultMonthlyPassTracker(candidate, liveServerInfo.serverDate);
    setDrawerError('');
    setDraft({
      editingId: null,
      gameId: candidate.id,
      passName: preset.passName,
      bonusCurrencyName: preset.bonusCurrencyName,
      dailyCurrencyName: preset.dailyCurrencyName,
      benchmarkDate: liveServerInfo.serverDate,
      benchmarkRemainingDays: 30,
      benchmarkNote: '',
    });
    setDrawerOpen(true);
  };

  const openEditDrawer = (tracker: GamingMonthlyPassTracker) => {
    setDrawerError('');
    setDraft({
      editingId: tracker.id,
      gameId: tracker.gameId,
      passName: tracker.passName,
      bonusCurrencyName: tracker.bonusCurrencyName,
      dailyCurrencyName: tracker.dailyCurrencyName,
      benchmarkDate: tracker.benchmarkDate,
      benchmarkRemainingDays: tracker.benchmarkRemainingDays,
      benchmarkNote: tracker.benchmarkNote ?? '',
    });
    setDrawerOpen(true);
  };

  const handleSelectGameForNew = (gameId: string) => {
    const game = gamesById.get(gameId);
    if (!game) {
      setDraft(prev => ({ ...prev, gameId }));
      return;
    }
    const preset = createDefaultMonthlyPassTracker(game, liveServerInfo.serverDate);
    setDraft(prev => ({
      ...prev,
      gameId,
      passName: preset.passName,
      bonusCurrencyName: preset.bonusCurrencyName,
      dailyCurrencyName: preset.dailyCurrencyName,
    }));
  };

  const handleSaveDrawer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const passName = draft.passName.trim();
    const bonusCurrencyName = draft.bonusCurrencyName.trim();
    const dailyCurrencyName = draft.dailyCurrencyName.trim();

    if (!passName || !bonusCurrencyName || !dailyCurrencyName || !isValidIsoCalendarDate(draft.benchmarkDate)) {
      setDrawerError('Enter a pass name, currency labels, and a valid benchmark date.');
      return;
    }

    const remainingDays = Math.min(3650, Math.max(0, Math.round(draft.benchmarkRemainingDays)));
    const note = draft.benchmarkNote.trim().slice(0, 120);

    onChangeTrackers(current => {
      if (draft.editingId) {
        return current.map(item => {
          if (item.id !== draft.editingId) return item;
          const next: GamingMonthlyPassTracker = {
            id: item.id,
            gameId: draft.gameId,
            passName: passName.slice(0, 80),
            bonusCurrencyName: bonusCurrencyName.slice(0, 40),
            dailyCurrencyName: dailyCurrencyName.slice(0, 40),
            benchmarkDate: draft.benchmarkDate,
            benchmarkRemainingDays: remainingDays,
          };
          if (note) next.benchmarkNote = note;
          return next;
        });
      }

      const baseId = draft.gameId || `pass-${Date.now()}`;
      const id = current.some(item => item.id === baseId) ? `${baseId}-${Date.now().toString(36)}` : baseId;
      return [
        ...current,
        {
          id,
          gameId: draft.gameId,
          passName: passName.slice(0, 80),
          bonusCurrencyName: bonusCurrencyName.slice(0, 40),
          dailyCurrencyName: dailyCurrencyName.slice(0, 40),
          benchmarkDate: draft.benchmarkDate,
          benchmarkRemainingDays: remainingDays,
          ...(note ? { benchmarkNote: note } : {}),
        },
      ];
    });
    setDrawerOpen(false);
  };

  const handleRecordPurchase = (tracker: GamingMonthlyPassTracker, cardCount: number) => {
    const liveStatus = calculateMonthlyPassStatus(tracker, { nowMs });
    if (!liveStatus.canRenewNow || cardCount <= 0) return;

    const actualCards = Math.min(cardCount, liveStatus.maxBuyableCards);
    const nextDays = liveStatus.currentRemainingDays + actualCards * MONTHLY_PASS_CARD_DAYS;
    const bonusGranted = actualCards * MONTHLY_PASS_INSTANT_BONUS;
    const snapshotBefore = trackers.map(item => ({ ...item }));

    onChangeTrackers(current => current.map(item => (
      item.id === tracker.id
        ? {
            ...item,
            benchmarkDate: liveStatus.effectiveServerDate,
            benchmarkRemainingDays: nextDays,
            benchmarkNote: `${liveStatus.currentRemainingDays}d left + ${actualCards} x ${MONTHLY_PASS_CARD_DAYS}d ${actualCards === 1 ? 'pass' : 'passes'}`,
          }
        : item
    )));

    setUndoRecord({
      message: `Recorded +${actualCards} ${tracker.passName} (+${actualCards * MONTHLY_PASS_CARD_DAYS} days to ${nextDays} days, +${bonusGranted.toLocaleString()} ${tracker.bonusCurrencyName}).`,
      previousTrackers: snapshotBefore,
    });
  };

  const handleDeleteTracker = (tracker: GamingMonthlyPassTracker) => {
    if (!window.confirm(`Remove ${tracker.passName} status tracker?`)) return;
    const snapshotBefore = trackers.map(item => ({ ...item }));
    onChangeTrackers(current => current.filter(item => item.id !== tracker.id));
    setUndoRecord({
      message: `Removed ${tracker.passName} tracker.`,
      previousTrackers: snapshotBefore,
    });
  };

  const handleUndo = () => {
    if (!undoRecord) return;
    const restore = undoRecord.previousTrackers;
    onChangeTrackers(() => restore);
    setUndoRecord(null);
  };

  return (
    <section className="gaming-pass-tracker-panel" aria-labelledby="gaming-pass-tracker-title">
      <div className="gaming-pass-tracker-head">
        <div className="gaming-pass-tracker-heading">
          <h2 id="gaming-pass-tracker-title">Monthly pass status and renewal tracker</h2>
          <p className="ui-description">
            04:00 UTC+8 daily reset and 180-day official store cap.
          </p>
        </div>

        <div className="gaming-pass-tracker-head-actions">
          <span className={`gaming-pass-mode-pill ${hasSimulatedDate ? 'is-simulated' : 'is-live'}`}>
            {hasSimulatedDate
              ? `Simulated (${formatPassIsoDate(queryDate)})`
              : `Live UTC+8 (reset in ${liveServerInfo.nextResetCountdown})`}
          </span>

          <div className="gaming-pass-preview-anchor" ref={previewAnchorRef}>
            <button
              type="button"
              className={`ui-button ui-secondary gaming-pass-preview-trigger ${hasSimulatedDate ? 'is-active' : ''}`}
              aria-expanded={previewOpen}
              aria-controls="gaming-pass-preview-popover"
              onClick={() => setPreviewOpen(open => !open)}
            >
              <CalendarSearch size={14} aria-hidden="true" />
              <span>{hasSimulatedDate ? `Preview: ${formatPassShortMonthDay(queryDate)}` : 'Preview date'}</span>
            </button>

            {previewOpen && (
              <div
                id="gaming-pass-preview-popover"
                className="gaming-pass-preview-popover"
                role="dialog"
                aria-label="Preview pass status by date"
              >
                <div className="gaming-pass-preview-pop-head">
                  <strong>Preview date</strong>
                  <button
                    type="button"
                    className="ui-icon-button"
                    aria-label="Close preview date"
                    onClick={() => setPreviewOpen(false)}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>

                <div className="gaming-pass-preview-fields">
                  <div className="gaming-pass-query-field is-date">
                    <label htmlFor="monthly-pass-query-date">Check status for date</label>
                    <input
                      id="monthly-pass-query-date"
                      type="date"
                      value={queryDate}
                      onChange={event => setQueryDate(event.currentTarget.value)}
                    />
                  </div>

                  <div className="gaming-pass-query-field is-timing">
                    <label htmlFor="monthly-pass-reset-timing">Server reset timing</label>
                    <select
                      id="monthly-pass-reset-timing"
                      value={hasSimulatedDate ? resetTiming : (liveServerInfo.beforeDailyReset ? 'before-reset' : 'after-reset')}
                      disabled={!hasSimulatedDate}
                      aria-describedby="monthly-pass-reset-hint"
                      onChange={event => setResetTiming(event.currentTarget.value as MonthlyPassResetTiming)}
                    >
                      <option value="after-reset">After 04:00 reset (claimed)</option>
                      <option value="before-reset">Before 04:00 reset (00:00–03:59)</option>
                    </select>
                  </div>
                </div>

                <p id="monthly-pass-reset-hint" className="gaming-pass-query-hint">
                  Live server day {formatPassIsoDate(liveServerInfo.serverDate)}. Previews future renewals without changing saved baselines.
                </p>

                <div className="gaming-pass-preview-pop-actions">
                  {hasSimulatedDate && (
                    <button
                      type="button"
                      className="ui-button ui-secondary"
                      onClick={() => {
                        setQueryDate('');
                        setResetTiming('after-reset');
                      }}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Use live today</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="ui-button ui-primary"
                    onClick={() => setPreviewOpen(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          <button type="button" className="ui-button ui-secondary" onClick={openAddDrawer}>
            <Plus size={14} aria-hidden="true" />
            <span>Add pass tracker</span>
          </button>
        </div>
      </div>

      {hasSimulatedDate && (
        <div className="gaming-pass-sim-banner" role="status">
          <span>
            Previewing status for {formatPassIsoDate(queryDate)} ({resetTiming === 'before-reset' ? 'before 04:00 UTC+8 reset' : 'after 04:00 UTC+8 reset'}). Saved benchmarks remain unchanged.
          </span>
          <button
            type="button"
            className="gaming-pass-inline-link"
            onClick={() => {
              setQueryDate('');
              setResetTiming('after-reset');
            }}
          >
            Reset to live
          </button>
        </div>
      )}

      {undoRecord && (
        <UndoNotice
          message={undoRecord.message}
          onUndo={handleUndo}
          onDismiss={() => setUndoRecord(null)}
        />
      )}

      {trackers.length > 0 ? (
        <div className={`gaming-pass-tracker-grid ${trackers.length === 1 ? 'is-single' : 'is-multi'}`}>
          {trackers.map(tracker => {
            const game = gamesById.get(tracker.gameId);
            const gameTitle = game?.title ?? tracker.gameId;
            const gameAccent = game?.accent ?? 'custom';
            const status = calculateMonthlyPassStatus(tracker, {
              nowMs,
              queryDate,
              resetTiming,
            });
            const liveStatus = hasSimulatedDate
              ? calculateMonthlyPassStatus(tracker, { nowMs })
              : status;

            const isExpiringSoon = status.isExpired || status.currentRemainingDays < 7;
            const visualTone: TrackerVisualTone = isExpiringSoon
              ? 'expiring'
              : status.canRenewNow
                ? 'ready'
                : 'locked';

            const statusPillLabel = status.isExpired
              ? 'Expired'
              : isExpiringSoon
                ? 'Expiring soon'
                : status.canRenewNow
                  ? 'Open for renewal'
                  : 'Shop locked';

            const timelineUnlockPct = !status.canRenewNow && status.currentRemainingDays > 0
              ? Math.round(Math.max(0.24, Math.min(0.68, status.daysUntilUnlock / status.currentRemainingDays)) * 100)
              : 50;

            const gamePasses = passes.filter(item => item.gameId === tracker.gameId);
            const spendTargetPasses = gamePasses.length > 0 ? gamePasses : passes;
            const spendSummary = calculateGamingSpendSummary(spendTargetPasses);
            const hasLoggedSpend = spendSummary.activeCount > 0;
            const spendScopeLabel = gamePasses.length > 0
              ? `${game?.shortTitle ?? 'Game'} pass spend`
              : 'All games budget';

            const detailsTooltipContent = (
              <div className="gaming-pass-info-popover">
                <p>
                  <strong>Saved baseline:</strong> {tracker.benchmarkRemainingDays} days on {formatPassIsoDate(tracker.benchmarkDate)} (claimed)
                  {tracker.benchmarkNote ? `, ${tracker.benchmarkNote}` : ''}.
                </p>
                {status.overLimitRisk && (
                  <p className="gaming-pass-info-warning">
                    <ShieldAlert size={13} aria-hidden="true" />
                    <span>
                      Official store locks purchases at {MONTHLY_PASS_LOCK_THRESHOLD_DAYS}+ days. Third-party direct top-ups add 0 days and convert to {MONTHLY_PASS_OVERLIMIT_COMPENSATION} {tracker.bonusCurrencyName}.
                    </span>
                  </p>
                )}
              </div>
            );

            return (
              <article
                key={tracker.id}
                className={`gaming-pass-tracker-card game-accent-${gameAccent} is-tone-${visualTone}`}
                aria-label={`${gameTitle} ${tracker.passName} tracker`}
              >
                <div className="gaming-pass-card-head">
                  <div className="gaming-pass-card-title">
                    {game?.logoSrc ? (
                      <img src={game.logoSrc} alt="" width={34} height={34} className="game-card-logo" />
                    ) : (
                      <span className="game-accent-dot" aria-hidden="true" />
                    )}
                    <div>
                      <h3>{gameTitle}</h3>
                      <div className="gaming-pass-subtitle-row">
                        <small>{tracker.passName}</small>
                        <InfoTooltip
                          label={`${tracker.passName} baseline and shop rules`}
                          explanation={detailsTooltipContent}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="gaming-pass-head-actions">
                    <button
                      type="button"
                      className="ui-button ui-secondary gaming-pass-edit-btn"
                      onClick={() => openEditDrawer(tracker)}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      <span>Edit baseline</span>
                    </button>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Remove ${tracker.passName} tracker`}
                      title={`Remove ${tracker.passName} tracker`}
                      onClick={() => handleDeleteTracker(tracker)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className={`gaming-pass-hero-panel is-${visualTone}`}>
                  <PassRingGauge
                    remainingDays={status.currentRemainingDays}
                    tone={visualTone}
                    gameTitle={gameTitle}
                    passName={tracker.passName}
                  />

                  <div className="gaming-pass-hero-details">
                    <div className="gaming-pass-hero-status-row">
                      <span className={`gaming-pass-status-badge is-${visualTone}`}>
                        <span>{statusPillLabel}</span>
                      </span>
                    </div>

                    {status.canRenewNow ? (
                      <div className="gaming-pass-hero-headline-block">
                        <strong className="gaming-pass-hero-headline">
                          Can buy up to {status.maxBuyableCards} {status.maxBuyableCards === 1 ? 'pass' : 'passes'}
                        </strong>
                        <p className="gaming-pass-hero-subcopy">
                          Adds +{status.maxBuyableCards * MONTHLY_PASS_CARD_DAYS} days to {status.afterMaxBuyRemainingDays}d and +{status.instantBonusCurrency.toLocaleString()} {tracker.bonusCurrencyName}.
                        </p>
                      </div>
                    ) : (
                      <div className="gaming-pass-hero-headline-block">
                        <strong className="gaming-pass-hero-headline">
                          Unlocks in {status.daysUntilUnlock} {status.daysUntilUnlock === 1 ? 'day' : 'days'}
                        </strong>
                        <p className="gaming-pass-hero-subcopy">
                          Drops to 179 days on <strong>{formatPassIsoDate(status.nextRenewableDate)}</strong> after the 04:00 reset.
                        </p>
                      </div>
                    )}

                    <div className="gaming-pass-timeline" aria-label="Membership renewal timeline">
                      {!status.canRenewNow ? (
                        <>
                          <div
                            className="gaming-pass-tl-track"
                            style={{ '--tl-mid': `${timelineUnlockPct}%` } as CSSProperties}
                            aria-hidden="true"
                          >
                            <span className="gaming-pass-tl-seg is-locked" />
                            <span className="gaming-pass-tl-dot is-start" />
                            <span className="gaming-pass-tl-dot is-mid" />
                            <span className="gaming-pass-tl-dot is-end" />
                          </div>
                          <div className="gaming-pass-tl-labels is-three">
                            <div className="gaming-pass-tl-node is-start">
                              <strong>{hasSimulatedDate ? 'Preview' : 'Today'}</strong>
                              <span>{formatPassShortMonthDay(status.effectiveServerDate)}</span>
                            </div>
                            <div className="gaming-pass-tl-node is-mid">
                              <strong>Unlocks {formatPassShortMonthDay(status.nextRenewableDate)}</strong>
                              <span>in {status.daysUntilUnlock} {status.daysUntilUnlock === 1 ? 'day' : 'days'}</span>
                            </div>
                            <div className="gaming-pass-tl-node is-end">
                              <strong>Expires {formatPassIsoDate(status.currentExpiryDate)}</strong>
                              <span>in {status.currentRemainingDays} {status.currentRemainingDays === 1 ? 'day' : 'days'}</span>
                            </div>
                          </div>
                        </>
                      ) : !status.isExpired ? (
                        <>
                          <div className="gaming-pass-tl-track is-ready" aria-hidden="true">
                            <span className="gaming-pass-tl-dot is-start is-ready" />
                            <span className="gaming-pass-tl-dot is-end" />
                          </div>
                          <div className="gaming-pass-tl-labels is-two">
                            <div className="gaming-pass-tl-node is-start">
                              <strong>{hasSimulatedDate ? 'Preview' : 'Today'} {formatPassShortMonthDay(status.effectiveServerDate)}</strong>
                              <span>Can buy {status.maxBuyableCards} {status.maxBuyableCards === 1 ? 'pass' : 'passes'} now</span>
                            </div>
                            <div className="gaming-pass-tl-node is-end">
                              <strong>Expires {formatPassIsoDate(status.currentExpiryDate)}</strong>
                              <span>in {status.currentRemainingDays} {status.currentRemainingDays === 1 ? 'day' : 'days'}</span>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="gaming-pass-tl-track is-expired" aria-hidden="true">
                            <span className="gaming-pass-tl-dot is-start is-expired" />
                            <span className="gaming-pass-tl-dot is-end" />
                          </div>
                          <div className="gaming-pass-tl-labels is-two">
                            <div className="gaming-pass-tl-node is-start">
                              <strong>Expired {formatPassIsoDate(status.currentExpiryDate)}</strong>
                              <span>0 days remaining</span>
                            </div>
                            <div className="gaming-pass-tl-node is-end">
                              <strong>{hasSimulatedDate ? 'Preview' : 'Today'} {formatPassShortMonthDay(status.effectiveServerDate)}</strong>
                              <span>Can stack up to {status.maxBuyableCards} passes</span>
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {(liveStatus.canRenewNow && !hasSimulatedDate) || (hasSimulatedDate && status.canRenewNow) ? (
                      <div className="gaming-pass-hero-footer-meta">
                        {liveStatus.canRenewNow && !hasSimulatedDate ? (
                          <div className="gaming-pass-hero-ctas">
                            <button
                              type="button"
                              className="ui-button ui-primary"
                              title={`Add 30 days and record ${MONTHLY_PASS_INSTANT_BONUS} ${tracker.bonusCurrencyName}`}
                              onClick={() => handleRecordPurchase(tracker, 1)}
                            >
                              <Sparkles size={13} aria-hidden="true" />
                              <span>Record +1 pass (+30d)</span>
                            </button>
                            {liveStatus.maxBuyableCards > 1 && (
                              <button
                                type="button"
                                className="ui-button ui-secondary"
                                onClick={() => handleRecordPurchase(tracker, liveStatus.maxBuyableCards)}
                              >
                                Top up max (+{liveStatus.maxBuyableCards})
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="gaming-pass-reset-note">
                            Reset to live date to record a purchase.
                          </span>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                <dl className={`gaming-pass-metrics ${status.canRenewNow ? 'is-cols-4' : 'is-cols-3'}`}>
                  <div>
                    <dt>Remaining daily yield</dt>
                    <dd>{status.remainingDailyCurrencyTotal.toLocaleString()}</dd>
                    <small>{tracker.dailyCurrencyName} ({MONTHLY_PASS_DAILY_CURRENCY}/day)</small>
                  </div>
                  <div>
                    <dt>Spent this month</dt>
                    {hasLoggedSpend ? (
                      <>
                        <dd>{formatCurrency(spendSummary.monthlyRecurringMyr > 0 ? spendSummary.monthlyRecurringMyr : spendSummary.oneTimeTotalMyr)}</dd>
                        <small>{spendSummary.monthlyRecurringMyr > 0 ? spendScopeLabel : `${game?.shortTitle ?? 'Game'} one-time spend`}</small>
                      </>
                    ) : (
                      <>
                        <dd className="gaming-pass-metric-muted">Not logged</dd>
                        {onLogPurchase ? (
                          <button
                            type="button"
                            className="gaming-pass-inline-link"
                            onClick={() => onLogPurchase(tracker)}
                          >
                            + Log purchase
                          </button>
                        ) : (
                          <small>No MYR spend logged yet</small>
                        )}
                      </>
                    )}
                  </div>
                  {status.canRenewNow ? (
                    <>
                      <div>
                        <dt>Expiry after max top-up</dt>
                        <dd>{formatPassIsoDate(status.afterMaxBuyExpiryDate)}</dd>
                        <small>{status.afterMaxBuyRemainingDays} days remaining</small>
                      </div>
                      <div>
                        <dt>Next renewal after top-up</dt>
                        <dd>{formatPassIsoDate(status.afterMaxBuyNextRenewableDate)}</dd>
                        <small>In {status.daysUntilNextRenewalAfterMaxBuy} days at 179d</small>
                      </div>
                    </>
                  ) : (
                    <div>
                      <dt>Next top-up</dt>
                      <dd>Buy 1 pass on {formatPassShortMonthDay(status.nextRenewableDate)}</dd>
                      <small>{MONTHLY_PASS_LOCK_THRESHOLD_DAYS - 1} → {MONTHLY_PASS_THEORETICAL_MAX_DAYS} days, +{MONTHLY_PASS_INSTANT_BONUS} {tracker.bonusCurrencyName}</small>
                    </div>
                  )}
                </dl>

                {status.isBeforeBenchmark && (
                  <p className="gaming-pass-inline-note">
                    Checked date is before the saved baseline ({formatPassIsoDate(tracker.benchmarkDate)}); showing baseline figures.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="ui-empty-state">
          No monthly pass trackers configured. Add Welkin Moon, Inter-Knot Membership, or Express Supply Pass to track 180-day lock rules and renewal dates.
        </p>
      )}

      <details className="gaming-pass-rules">
        <summary>How monthly pass stacking and 04:00 reset rules work</summary>
        <ul>
          <li>
            <strong>30 days and 300 instant bonus per card:</strong> Each pass adds {MONTHLY_PASS_CARD_DAYS} days of validity and immediately grants {MONTHLY_PASS_INSTANT_BONUS} {trackers.map(t => t.bonusCurrencyName).filter((v, i, a) => a.indexOf(v) === i).join(' / ') || 'Genesis Crystals / Monochromes'}, plus {MONTHLY_PASS_DAILY_CURRENCY} daily currency on login.
          </li>
          <li>
            <strong>Under-180-day purchase rule:</strong> Official stores allow buying only while pre-purchase remaining days are strictly below {MONTHLY_PASS_LOCK_THRESHOLD_DAYS} days. Once remaining time reaches {MONTHLY_PASS_LOCK_THRESHOLD_DAYS} days or more, purchasing locks (theoretical cap: 179 + 30 = {MONTHLY_PASS_THEORETICAL_MAX_DAYS} days).
          </li>
          <li>
            <strong>Third-party over-limit conversion:</strong> Forcing a direct top-up at {MONTHLY_PASS_LOCK_THRESHOLD_DAYS}+ days adds 0 validity days and converts 1 pass into {MONTHLY_PASS_OVERLIMIT_COMPENSATION} bonus currency instead.
          </li>
          <li>
            <strong>Daily 04:00 UTC+8 server reset:</strong> Remaining days step down at 04:00 UTC+8 each morning. Between 00:00 and 03:59 UTC+8, the pass still reflects the previous server day.
          </li>
        </ul>
      </details>

      <AppDrawer
        open={drawerOpen}
        title={draft.editingId ? 'Edit monthly pass baseline' : 'Add monthly pass tracker'}
        subtitle="Saved locally and included in LifeCalc backups."
        onClose={() => setDrawerOpen(false)}
        onSubmit={handleSaveDrawer}
        footer={
          <DrawerActions
            onCancel={() => setDrawerOpen(false)}
            label={draft.editingId ? 'Save baseline' : 'Add tracker'}
          />
        }
      >
        <div className="ui-fields">
          {drawerError && <p className="input-error" role="alert">{drawerError}</p>}
          {!draft.editingId && (
            <label htmlFor="tracker-game">
              Game
              <select
                id="tracker-game"
                value={draft.gameId}
                onChange={event => handleSelectGameForNew(event.currentTarget.value)}
              >
                {games.map(game => (
                  <option key={game.id} value={game.id}>{game.title}</option>
                ))}
              </select>
            </label>
          )}
          <label htmlFor="tracker-pass-name">
            Pass name
            <input
              id="tracker-pass-name"
              type="text"
              required
              maxLength={80}
              placeholder="e.g. Welkin Moon, Inter-Knot Membership"
              value={draft.passName}
              onChange={event => {
                const passName = event.currentTarget.value;
                setDraft(prev => ({ ...prev, passName }));
              }}
            />
          </label>
          <label htmlFor="tracker-bonus-currency">
            Instant bonus currency
            <input
              id="tracker-bonus-currency"
              type="text"
              required
              maxLength={40}
              placeholder="e.g. Genesis Crystals, Monochromes"
              value={draft.bonusCurrencyName}
              onChange={event => {
                const bonusCurrencyName = event.currentTarget.value;
                setDraft(prev => ({ ...prev, bonusCurrencyName }));
              }}
            />
          </label>
          <label htmlFor="tracker-daily-currency">
            Daily claim currency
            <input
              id="tracker-daily-currency"
              type="text"
              required
              maxLength={40}
              placeholder="e.g. Primogems, Polychromes"
              value={draft.dailyCurrencyName}
              onChange={event => {
                const dailyCurrencyName = event.currentTarget.value;
                setDraft(prev => ({ ...prev, dailyCurrencyName }));
              }}
            />
          </label>
          <label htmlFor="tracker-benchmark-date">
            Benchmark server date (UTC+8, daily reward claimed)
            <input
              id="tracker-benchmark-date"
              type="date"
              required
              value={draft.benchmarkDate}
              onChange={event => {
                const benchmarkDate = event.currentTarget.value;
                setDraft(prev => ({ ...prev, benchmarkDate }));
              }}
            />
          </label>
          <NumberInput
            id="tracker-remaining-days"
            label="Remaining days on benchmark date"
            value={draft.benchmarkRemainingDays}
            suffix="days"
            integer
            min={0}
            hint="Enter the in-game remaining days after claiming that server day's login reward."
            onChange={benchmarkRemainingDays => setDraft(prev => ({
              ...prev,
              benchmarkRemainingDays: Math.min(3650, Math.max(0, benchmarkRemainingDays)),
            }))}
          />
          <label htmlFor="tracker-benchmark-note">
            Benchmark note (optional)
            <input
              id="tracker-benchmark-note"
              type="text"
              maxLength={120}
              placeholder="e.g. 27d left + 6 x 30d passes"
              value={draft.benchmarkNote}
              onChange={event => {
                const benchmarkNote = event.currentTarget.value;
                setDraft(prev => ({ ...prev, benchmarkNote }));
              }}
            />
          </label>
        </div>
      </AppDrawer>
    </section>
  );
}
