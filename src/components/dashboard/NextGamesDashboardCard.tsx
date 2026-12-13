import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LoadingLabel } from '@/src/components/common/LoadingIndicator';
import { FootballLogo, FootballNight } from '@/src/components/football/FootballCommon';
import { footballCompetition } from '@/src/data/footballCompetitions';
import { NBA_FAVORITE_TEAM_ID } from '@/src/data/nbaTeams';
import { useNbaScores } from '@/src/hooks/useNbaScores';
import { cachedFootballSnapshot, readFootballCache, refreshFootballSnapshot } from '@/src/state/footballCache';
import { uniqueFootballMatches } from '@/src/state/footballFavorites';
import type { FootballMatch, FootballSnapshot } from '@/src/types/football';
import type { NbaGame } from '@/src/types/nba';
import {
  footballCalendarDate,
  footballFreshnessWarning,
  footballLateNight,
  footballMatchIsStale,
  footballMatchStatus,
  footballTime,
  mytDay,
} from '@/src/utils/football';
import { compactCountdownIntervalMs, formatCompactCountdown } from '@/src/utils/countdown';
import { nbaCalendarDate, nbaGameStatus, nbaIsStale, nbaMytDay, nbaTime } from '@/src/utils/nba';

export const REAL_MADRID_TEAM_ID = '86';
const SIXERS_LOGO = 'https://a.espncdn.com/i/teamlogos/nba/500/phi.png';
const REAL_MADRID_LOGO = 'https://a.espncdn.com/i/teamlogos/soccer/500/86.png';
const JUST_STARTED_WINDOW_MS = 4 * 3600_000;

interface NextGamesDashboardCardProps {
  onOpenNba: () => void;
  onOpenFootball: () => void;
}

interface FixtureSlotView {
  kind: 'nba' | 'football';
  eyebrow: string;
  actionLabel: string;
  actionAriaLabel: string;
  onOpen: () => void;
  loading: boolean;
  loadingText: string;
  unavailableText: string;
  emptyText: string;
  hasData: boolean;
  error?: string;
  warningBadge?: string;
  fixture?: {
    date: string;
    timeConfirmed: boolean;
    formattedDateTime: string;
    lateNight?: boolean;
    team: { name: string; logo?: string };
    opponent: { name: string; logo?: string };
    isHome: boolean;
    state: 'pre' | 'in';
    liveLabel?: string;
    liveStale?: boolean;
    liveScore?: string;
    countdownLabel: string;
    pendingTimeText: string;
    reachedText: string;
  };
}

/** Pick the active live game or earliest upcoming game for the given NBA team. */
export function selectNextNbaTeamGame(games: NbaGame[], teamId: string, now: number): NbaGame | undefined {
  const teamGames = games
    .filter((game) => game.home.id === teamId || game.away.id === teamId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const live = teamGames.find((game) => game.state === 'in');
  if (live) return live;

  const today = nbaMytDay(now);
  const upcoming = teamGames.find(
    (game) => game.state === 'pre' && (Date.parse(game.date) > now || (!game.timeConfirmed && nbaMytDay(game.date) >= today)),
  );
  if (upcoming) return upcoming;

  return teamGames.find(
    (game) => game.state === 'pre' && game.timeConfirmed && now - Date.parse(game.date) < JUST_STARTED_WINDOW_MS,
  );
}

/** Pick the active live match or earliest upcoming match for the given football club across all competitions. */
export function selectNextFootballClubMatch(
  matches: FootballMatch[],
  clubId: string,
  clubName: string,
  now: number,
): FootballMatch | undefined {
  const clubMatches = uniqueFootballMatches(matches)
    .filter((match) => (
      match.home.id === clubId
      || match.away.id === clubId
      || (!match.home.id && match.home.name === clubName)
      || (!match.away.id && match.away.name === clubName)
    ))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id));

  const live = clubMatches.find((match) => match.state === 'in');
  if (live) return live;

  const today = mytDay(now);
  const upcoming = clubMatches.find(
    (match) => match.state === 'pre' && (Date.parse(match.date) > now || (!match.timeConfirmed && mytDay(match.date) >= today)),
  );
  if (upcoming) return upcoming;

  return clubMatches.find(
    (match) => match.state === 'pre' && match.timeConfirmed && now - Date.parse(match.date) < JUST_STARTED_WINDOW_MS,
  );
}

function GameCountdown({ targetMs, now, label }: { targetMs: number; now: number; label: string }) {
  const remaining = Math.max(0, Math.ceil((targetMs - now) / 1000));
  const parts = formatCompactCountdown(remaining);

  return (
    <div className="dashboard-game-countdown">
      <span className="dashboard-game-countdown-caption">
        <Clock size={13} aria-hidden="true" />
        Starts in
      </span>
      <div className="dashboard-game-timer" role="timer" aria-label={label} aria-live="off">
        {parts.map(({ unit, value }) => (
          <span className="dashboard-game-unit" key={unit}>
            <strong>{value}</strong>
            <span>{unit}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function FixtureSlot({ slot }: { slot: FixtureSlotView }) {
  const fixture = slot.fixture;
  const targetMs = fixture ? Date.parse(fixture.date) : NaN;

  return (
    <article className={`dashboard-game-slot dashboard-game-slot-${slot.kind}`}>
      <div className="dashboard-game-slot-head">
        <div className="dashboard-game-eyebrow-group">
          <span className="dashboard-game-eyebrow">{slot.eyebrow}</span>
          {slot.warningBadge ? <span className="dashboard-game-badge">{slot.warningBadge}</span> : null}
        </div>
        <button
          type="button"
          className="dashboard-game-open"
          aria-label={slot.actionAriaLabel}
          onClick={slot.onOpen}
        >
          {slot.actionLabel} <span aria-hidden="true">→</span>
        </button>
      </div>

      {fixture ? (
        <div className="dashboard-game-body">
          <div className="dashboard-game-matchup">
            <span className="dashboard-game-side dashboard-game-side-fav">
              <FootballLogo src={fixture.team.logo} name={fixture.team.name} />
              <strong>{fixture.team.name}</strong>
              {fixture.isHome ? <span className="dashboard-game-home-tag">Home</span> : null}
            </span>
            <span className="dashboard-game-vs">{fixture.isHome ? 'vs' : '@'}</span>
            <span className="dashboard-game-side">
              <FootballLogo src={fixture.opponent.logo} name={fixture.opponent.name} />
              <strong>{fixture.opponent.name}</strong>
              {!fixture.isHome ? <span className="dashboard-game-home-tag">Home</span> : null}
            </span>
          </div>

          <div className="dashboard-game-schedule">
            <div className="dashboard-game-time-row">
              <time className="dashboard-game-datetime" dateTime={fixture.date}>
                {fixture.formattedDateTime}
              </time>
              {fixture.lateNight ? <FootballNight /> : null}
            </div>

            {fixture.state === 'in' ? (
              <div className="dashboard-game-live-row">
                <span className={fixture.liveStale ? 'dashboard-game-status' : 'dashboard-game-status is-live'}>
                  {fixture.liveLabel}
                </span>
                {fixture.liveScore ? <strong className="dashboard-game-live-score">{fixture.liveScore}</strong> : null}
              </div>
            ) : fixture.timeConfirmed && targetMs > Date.parse('1970-01-01T00:00:00Z') ? (
              <GameCountdownOrReached
                targetMs={targetMs}
                label={fixture.countdownLabel}
                reachedText={fixture.reachedText}
              />
            ) : (
              <small className="dashboard-game-note">{fixture.pendingTimeText}</small>
            )}
          </div>
        </div>
      ) : (
        <strong className="dashboard-game-empty">
          {slot.loading ? (
            <LoadingLabel>{slot.loadingText}</LoadingLabel>
          ) : slot.error && !slot.hasData ? (
            slot.unavailableText
          ) : (
            slot.emptyText
          )}
        </strong>
      )}
    </article>
  );
}

function GameCountdownOrReached({
  targetMs,
  label,
  reachedText,
}: {
  targetMs: number;
  label: string;
  reachedText: string;
}) {
  const [now, setNow] = useState(Date.now);
  const intervalMs = compactCountdownIntervalMs(Math.max(0, targetMs - now));

  useEffect(() => {
    const update = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    update();
    const timer = window.setInterval(update, intervalMs);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [intervalMs]);

  if (targetMs <= now) {
    return <small className="dashboard-game-note">{reachedText}</small>;
  }
  return <GameCountdown targetMs={targetMs} now={now} label={label} />;
}

export function NextGamesDashboardCard({ onOpenNba, onOpenFootball }: NextGamesDashboardCardProps) {
  const { snapshot: nbaSnapshot, loading: nbaLoading, error: nbaError, now: nbaNow } = useNbaScores();
  const [footballSnapshot, setFootballSnapshot] = useState<FootballSnapshot | undefined>(() => {
    const saved = readFootballCache();
    return saved ? cachedFootballSnapshot(saved) : undefined;
  });
  const [footballLoading, setFootballLoading] = useState(() => !readFootballCache());
  const [footballError, setFootballError] = useState<string | undefined>(() => readFootballCache()?.refreshError);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      void refreshFootballSnapshot()
        .then((result) => {
          if (!active) return;
          setFootballSnapshot(result);
          setFootballError(result.refreshError);
          setFootballLoading(false);
        })
        .catch((error: unknown) => {
          if (!active) return;
          setFootballError(error instanceof Error ? error.message : 'Football data is unavailable.');
          setFootballLoading(false);
        });
    };
    sync();
    const timer = window.setInterval(sync, 60_000);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
    };
  }, []);

  const effectiveNow = Math.max(now, nbaNow);

  const nextSixers = nbaSnapshot
    ? selectNextNbaTeamGame(nbaSnapshot.games, NBA_FAVORITE_TEAM_ID, effectiveNow)
    : undefined;
  const sixersIsHome = nextSixers ? nextSixers.home.id === NBA_FAVORITE_TEAM_ID : true;
  const sixersTeam = nextSixers ? (sixersIsHome ? nextSixers.home : nextSixers.away) : undefined;
  const sixersOpponent = nextSixers ? (sixersIsHome ? nextSixers.away : nextSixers.home) : undefined;
  const nbaWarning = nbaError || nbaSnapshot?.warning
    ? 'Limited'
    : nbaSnapshot && nbaIsStale(nbaSnapshot, effectiveNow)
      ? 'Saved data'
      : undefined;

  const footballMatches = footballSnapshot?.competitions.flatMap((competition) => competition.matches) ?? [];
  const nextMadrid = footballSnapshot
    ? selectNextFootballClubMatch(footballMatches, REAL_MADRID_TEAM_ID, 'Real Madrid', effectiveNow)
    : undefined;
  const madridCompetition = nextMadrid
    ? footballSnapshot?.competitions.find((item) => item.id === nextMadrid.competition)
    : undefined;
  const madridIsHome = nextMadrid
    ? nextMadrid.home.id === REAL_MADRID_TEAM_ID || (!nextMadrid.home.id && nextMadrid.home.name === 'Real Madrid')
    : true;
  const madridTeam = nextMadrid ? (madridIsHome ? nextMadrid.home : nextMadrid.away) : undefined;
  const madridOpponent = nextMadrid ? (madridIsHome ? nextMadrid.away : nextMadrid.home) : undefined;
  const madridStale = nextMadrid ? footballMatchIsStale(madridCompetition, effectiveNow, nextMadrid) : false;
  const madridWarning = nextMadrid
    ? footballFreshnessWarning(madridCompetition, effectiveNow, nextMadrid) ?? (footballError ? 'Saved data' : undefined)
    : footballError && footballSnapshot
      ? 'Saved data'
      : undefined;
  const madridLeagueName = nextMadrid ? footballCompetition(nextMadrid.competition)?.name : undefined;

  const slots: FixtureSlotView[] = [
    {
      kind: 'nba',
      eyebrow: 'Basketball · NBA',
      actionLabel: 'View NBA',
      actionAriaLabel: 'Open NBA details',
      onOpen: onOpenNba,
      loading: nbaLoading && !nbaSnapshot,
      loadingText: 'Loading 76ers schedule…',
      unavailableText: '76ers schedule unavailable',
      emptyText: 'No upcoming 76ers game in current window',
      hasData: !!nbaSnapshot,
      error: nbaError,
      warningBadge: nbaWarning,
      fixture: nextSixers && sixersTeam && sixersOpponent ? {
        date: nextSixers.date,
        timeConfirmed: nextSixers.timeConfirmed,
        formattedDateTime: `${nbaCalendarDate(nextSixers.date, effectiveNow)} · ${nextSixers.timeConfirmed ? nbaTime(nextSixers.date) : 'Time TBC'}`,
        team: { name: '76ers', logo: sixersTeam.logo ?? SIXERS_LOGO },
        opponent: { name: sixersOpponent.name, logo: sixersOpponent.logo },
        isHome: sixersIsHome,
        state: nextSixers.state === 'in' ? 'in' : 'pre',
        liveLabel: nextSixers.state === 'in' ? nbaGameStatus(nextSixers, nbaSnapshot!, effectiveNow) : undefined,
        liveStale: nextSixers.state === 'in' ? nbaIsStale(nbaSnapshot!, effectiveNow) : false,
        liveScore: nextSixers.state === 'in'
          ? `${nextSixers.away.abbreviation} ${nextSixers.away.score ?? '—'} – ${nextSixers.home.score ?? '—'} ${nextSixers.home.abbreviation}`
          : undefined,
        countdownLabel: `Countdown to 76ers vs ${sixersOpponent.name} tip-off`,
        pendingTimeText: 'Tip-off time not confirmed yet',
        reachedText: 'Scheduled tip-off reached · awaiting update',
      } : undefined,
    },
    {
      kind: 'football',
      eyebrow: madridLeagueName ? `Football · ${madridLeagueName}` : 'Football · Real Madrid',
      actionLabel: 'View Football',
      actionAriaLabel: 'Open Football details',
      onOpen: onOpenFootball,
      loading: footballLoading && !footballSnapshot,
      loadingText: 'Loading Real Madrid schedule…',
      unavailableText: 'Real Madrid schedule unavailable',
      emptyText: 'No upcoming Real Madrid match in current window',
      hasData: !!footballSnapshot,
      error: footballError,
      warningBadge: madridWarning,
      fixture: nextMadrid && madridTeam && madridOpponent ? {
        date: nextMadrid.date,
        timeConfirmed: nextMadrid.timeConfirmed,
        formattedDateTime: `${footballCalendarDate(nextMadrid.date, effectiveNow)} · ${nextMadrid.timeConfirmed ? footballTime(nextMadrid.date) : 'Time TBC'}`,
        lateNight: footballLateNight(nextMadrid),
        team: { name: 'Real Madrid', logo: madridTeam.logo ?? REAL_MADRID_LOGO },
        opponent: { name: madridOpponent.name, logo: madridOpponent.logo },
        isHome: madridIsHome,
        state: nextMadrid.state === 'in' ? 'in' : 'pre',
        liveLabel: nextMadrid.state === 'in' ? footballMatchStatus(nextMadrid, madridStale, effectiveNow) : undefined,
        liveStale: nextMadrid.state === 'in' ? madridStale : false,
        liveScore: nextMadrid.state === 'in'
          ? `${nextMadrid.home.score ?? '—'} – ${nextMadrid.away.score ?? '—'}`
          : undefined,
        countdownLabel: `Countdown to Real Madrid vs ${madridOpponent.name} kickoff`,
        pendingTimeText: 'Kickoff time not confirmed yet',
        reachedText: 'Scheduled kickoff reached · awaiting update',
      } : undefined,
    },
  ];

  return (
    <section className="dashboard-module-card dashboard-games-card" aria-labelledby="dashboard-next-games-title">
      <div className="dashboard-module-heading">
        <div className="module-title-wrap">
          <p>Sports · MYT</p>
          <h2 id="dashboard-next-games-title">Next games</h2>
        </div>
      </div>
      <div className="dashboard-games-list">
        {slots.map((slot) => (
          <FixtureSlot key={slot.kind} slot={slot} />
        ))}
      </div>
    </section>
  );
}
