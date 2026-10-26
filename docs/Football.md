# Football now

Open `/football`, the Football sidebar item, or **More → Football** on a phone.
The page covers ten major competitions without an account or API key. It provides
today’s matches, in-play status, the next fixtures, recent results, competition
guides and simple match overviews. All dates and times use Asia/Kuala_Lumpur
(MYT, UTC+8), including the definition of “today”. No predictions or rankings of
match importance are inferred.

## Following teams and competitions

**My Teams** starts with Real Madrid (ESPN ID 86) and FC Barcelona (83) for
users without saved preferences. Manage teams opens a searchable directory with
crests and competition/region context. Stars add/remove teams; up/down buttons
reorder them. Stars on competition cards and match overviews work independently.
Click a team for its recent results and live/upcoming fixtures.

**My Matches** prioritizes favorite-team live matches, today's fixtures, then
upcoming fixtures across all ten supported competitions. Favorite-competition
fixtures follow. **All Matches** adds other supported fixtures after them. Each
group is chronological; recent completed results (including today) stay in a
separate section, newest MYT days first with favorite teams prioritized within
each day (then kickoff time descending). This bounds the preference to one day,
so an old favorite-team result cannot displace a more recent day's result.
Events are deduplicated by global ESPN event ID,
so a match between two favorites appears once. Competition guides remain
available in either view. Initial competition favorites are Premier League,
La Liga and UEFA Champions League.

The homepage uses bounded previews: today's overview, My Teams, three My Matches,
My Competitions, three fixtures from those competitions, and three recent results.
View all opens a keyboard-accessible dialog with the complete list; All Matches
retains team/competition priority and includes other supported fixtures. Other
competition cards are in the collapsed Explore other competitions section.
The today overview includes matches still reported in play across MYT midnight,
reported results and the next match to follow when no recent live state is known.
Highlights explicitly say **Next favorite-team match**, **Next favorite-competition
match**, or **Next match in supported competitions**. A later followed fixture is
never implied to be the next overall fixture. My Teams uses the provider's actual
home-versus-away order. Competition cards shorten provider seasons to their year
or year range while preserving the complete edition in the competition dialog.

The header shows **Updated**, **Cached**, **Stale**, **Unverified** or **Unavailable**
counts per displayed competition and the latest successful validated retrieval.
This is separate from refresh attempts and provider match-update time. Expand
**Data status details** for each competition's age, validation, actual provider
attempt/outcome, HTTP response time, retry deadline and error. Match cards retain
compact exceptional indicators; opening a match exposes full accessible details.
One unavailable feed does not obscure other feeds' freshness. Updated means a
complete schedule passed validation, not an independent real-time guarantee. A cached
scheduled match whose kickoff passes becomes **Status unverified** in the UI;
its provider state remains unchanged. Only a new provider report supplies live or
completed status. Old in-play reports show **Previously live**. Pending older
fixtures remain accessible in the full list under Status needs confirmation.

Preferences use the existing LifeCalc StorageClient/SQLite journal under separate
`lifecalc.football.favoriteTeams` and `lifecalc.football.favoriteCompetitions` keys.
Defaults are read fallbacks, never automatic writes; even saved empty lists take
precedence. Editing waits for storage hydration, preventing defaults from
overwriting preferences held in SQLite. API refreshes and season changes do not
change preferences. Backup schema 10 includes both lists; importing an older
backup leaves current favorites unchanged. Reset all data restores the defaults.

`/api/football/teams` aggregates the provider's `/soccer/{competition}/teams?limit=1000`
directory across supported competitions, merges stable IDs and caches for six
hours. Cached teams/current fixtures remain searchable during failures. Partial
directory coverage is explicit. Team-specific `/teams/{id}/schedule` endpoints
were checked and exist, but the existing competition snapshots supply the bounded
cross-competition fixture list consistently without extra per-favorite traffic.
Unsupported competitions and unpublished fixtures are not inferred. No upcoming
fixture means none returned within the next 30 days of supported schedules.

## Data choice and limits

The implementation uses ESPN’s public soccer scoreboard feed, verified against
all ten competition IDs during implementation:

`https://site.api.espn.com/apis/site/v2/sports/soccer/{competition}/scoreboard?dates=YYYYMM&limit=1000`

ESPN’s soccer feed accepts a month but rejected date-range queries during
verification. The proxy therefore reads the UTC months covering the last seven
days and next thirty MYT days, deduplicates events and filters that window. It
uses the provider’s names, logos, editions, scores, match states, fixture notes
and stages. Upcoming provider placeholder zero scores are hidden. Postponed,
abandoned, delayed, extra-time and penalty statuses retain their meaning.

The feed is undocumented, has no uptime/delay guarantee, and may change. A
successful fetch means a new snapshot, not a guarantee of real-time data or a
licensed production service. No data, scores, current statuses or dates are
invented if it fails. ESPN may not publish distant fixtures; a competition with
no fixtures in the window is **not** asserted to be on a confirmed break. The
edition is the latest one reported by the provider, even for inactive tournaments.
Stage labels refer to the nearest fixture, not an inferred current tournament
phase. Competition explanations are static educational copy.

An alternative investigated was [football-data.org](https://www.football-data.org/coverage).
It has a documented API, but requires authentication for match resources and its
free plan does not cover every requested competition with real-time scores.
See its [policies](https://docs.football-data.org/general/v4/policies.html) and
[pricing](https://www.football-data.org/pricing). No key or paid service is required
for the chosen first version.

## Caching and failure behavior

- `/api/football` runs through a Vite plugin for local development/preview and the
  existing generated Worker for deployment; a static-only host needs that API.
- Proxy refresh / display freshness intervals share one policy: live or near
  kickoff 60s / 90s; upcoming schedules 5m / 15m; completed-only results 30m / 6h;
  valid empty schedules 15m / 1h. Refresh precedes expiry. Individual completed
  scores age independently of live fixtures in the same competition.
- Concurrent browser/proxy requests share loads. Navigation/reload reuses validated
  snapshots until the refresh deadline. Scoreboards and team directories share a
  four-request limit per process/Worker isolate. 429 and 503 with Retry-After
  trigger a shared cooldown; other failures back off from 1m to 15m per competition.
  Memory caches/limits are isolate-local, not a distributed provider-account limit.
- The browser stores a validated last successful response under
  `lifecalc.football.v1`. It is separate from calculator records and backups.
- Failures retain each competition's validated data, original successful timestamp
  and freshness deadline. Attempts/errors are recorded separately and persist in
  the browser through navigation/reload. Failure alone does not make data stale.
- Every requested month must pass validation: matching league, non-truncated
  events, valid identity/date/home-away fields, explicit state/name/completion
  fields and scores for live/final matches. Missing kickoff confirmation is TBC.
  Cancellation/delay statuses can legitimately lack scores. Invalid events cannot
  silently disappear from a supposedly updated schedule.
- Unexpected removal of previously reported in-window fixtures is treated as an
  incomplete response. Keep the last complete competition with an explicit
  warning until corrected or outside coverage; never infer cancellation/results.
- The browser also merges per competition, preserving validated data when a
  restarted proxy/Worker returns an incomplete or older snapshot. Legacy caches
  stay readable but unverified until new validation succeeds.
- With no usable server cache the API returns 502 and Retry-After; browser data
  remains visible at its original age. API cooldowns persist through reload and
  manual Refresh. No successful timestamp is created merely for an attempt.
- HTTP Date/Age can only make freshness older; they are not ESPN match-update
  timestamps. Stale live reports show “Previously live”. A passed scheduled
  kickoff is separately unverified, even with recently retrieved data. A 30s
  display clock updates freshness/MYT without background provider requests.
- The page displays the latest validated retrieval and per-competition details.
  Logos retain text fallbacks. Personal records/favorites/backups are unchanged.

## Validation

`npm run test:unit -- tests/unit/football.test.ts` covers normalization, MYT date
boundaries, stage/activity separation, stale in-play labels, corrupt cache
rejection, month windows, proxy request sharing, caching, failures and recovery.

`npx playwright test tests/e2e/football.spec.ts` covers loading, empty, error,
offline/partial states, navigation, guide/match dialogs, Escape, focus and scroll
restoration, long names, and 360/390/620/768/1024/1200/1440px layouts. Test match
data is synthetic and confined to tests; production always uses the provider.

`tests/unit/footballFavorites.test.ts` covers stable IDs, independent defaults,
empty preferences, reordering, cross-competition ranking, deduplication, directory
caching/failures/recovery and backup compatibility. `tests/e2e/football-favorites.spec.ts`
checks search/add/remove/reorder/reload, delayed storage hydration, team details,
view switching, error states, keyboard/focus and 360/390/768/1024/1440px layouts.
All Football browser tests intercept storage requests to isolate personal data.

`tests/unit/footballFreshness.test.ts` and `tests/e2e/football-freshness.spec.ts`
add failure/partial-response retention, validation, independent expiry, HTTP cache
age, Retry-After, concurrency, navigation/reload and responsive status coverage.
See [Football_Freshness_Investigation.md](Football_Freshness_Investigation.md) for
the confirmed root causes, real-provider audit and documented provider alternative.
