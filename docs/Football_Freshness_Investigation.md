# Football freshness investigation — 12 October 2026

## Confirmed code causes

1. `FootballPage` applied `stale: !!error || competition.stale` to every displayed
   competition, and used the same global error in `staleFor`. Any browser request
   failure immediately invalidated all retained data, irrespective of age or
   competition. The Refresh click cleared the error before the request finished,
   reversing that forced state during loading. This directly explains flicker.
2. `footballIsStale` treated any competition error as expiry. The proxy also set
   `stale: true` on every failed competition retrieval, even for usable cache.
   Failure of a refresh and expiration of displayed data were conflated.
3. Every non-live feed expired at five minutes, including completed results. The
   server's five-minute reuse deadline matched the UI expiry exactly: a cached
   response close to the deadline could arrive already expired. A 30s UI clock
   could change the label without any new provider response. This was deterministic
   aging, but the shared deadline and missing explanation made it appear unstable.
4. Normalization silently filtered malformed events, assumed missing `timeValid`
   meant confirmed, and accepted a status object without requiring explicit state
   and completion fields. A partial schedule could receive a new local `fetchedAt`
   and appear updated. HTTP success did not establish complete valid coverage.
5. Server `checkedAt` was response-generation time even when all data came from
   cache. No distinct attempt, validation, or retry metadata existed. The page's
   latest competition time also did not describe every displayed fixture.
6. Rapid concurrent proxy loads were already shared, but the browser aborted and
   restarted requests and lacked a post-await generation guard. Unmounted or
   superseded responses could still write snapshots. Navigation re-requested data.
7. Provider failures had no retry cooldown/Retry-After handling. Repeated refreshes
   could repeat failed monthly queries immediately after cache expiration.

The MYT window conversion itself was correct: UTC epoch milliseconds are used
for age and explicit Asia/Kuala_Lumpur formatting for day/time. No timezone-caused
expiry defect was found. The UI clock makes no background provider requests.
Historical provider failures were not logged, so their exact network cause cannot
be reconstructed. The incorrect state transitions above are reproduced by tests;
real API checks during this investigation did not encounter 429s or outages.

## State definitions after the fix

- `fetchedAt`: last complete validated local retrieval; unchanged on failure or
  cache reuse. Header says latest validated update, not all-data verification.
- `attemptedAt` / `lastAttempt`: actual per-competition provider attempt and outcome.
- `refreshAttemptAt` / `refreshError`: browser API attempt, separately persisted.
- `retryAt` / `refreshRetryAt`: provider/API cooldown, preserved across reuse.
- `providerResponseAt`: conservative HTTP Date/Age time. Never claimed as the time
  ESPN updated a match; that timestamp is not supplied by the sampled feeds.
- `validation`: passed only for a complete, structurally validated competition.
- Match `verification`: explicit provider name/state/completion flags and required
  score fields were present. This means provider-reported, not independent truth.
- Staleness: calculated from data age and shared context-dependent thresholds;
  refresh failure alone does not expire data. A passed scheduled kickoff without
  a changed provider state is separately unverified. No inferred live/final state.

The existing cache, proxy, favorites, persistence, interactions and design remain.
See [Football.md](Football.md#caching-and-failure-behavior) for intervals and the
conservative behavior when previously reported events disappear.

## Real provider audit

On 12 Oct 2026 around 11:18 MYT, six sequential scoreboard requests for October
and November returned HTTP 200:

| Feed | October events | November events | Missing status state / timeValid |
| --- | ---: | ---: | --- |
| Premier League (`eng.1`) | 38 | 32 | 0 / 0 |
| La Liga (`esp.1`) | 36 | 35 | 0 / 0 |
| Champions League (`uefa.champions`) | 36 | 36 | 0 / 0 |

HTTP Date was current; Cache-Control was max-age=1 for the domestic feeds and
max-age=2 for Champions League. Age and Last-Modified were absent. Sampled events
had no lastUpdated timestamp. Provider months, not date-range queries, are used.
Upcoming domestic fixtures included placeholder 0 scores; those remain hidden.
Champions League had no completed fixtures within the rolling seven-day window,
whereas both domestic feeds did. La Liga included an abandoned match with
`state: post`, `completed: false`; it remains abandoned, never full-time.

At 11:34 MYT, the fixed local proxy returned ten validated competitions without
errors: in-window fixture counts were 50 / 51 / 54 for Premier League / La Liga /
Champions League. EURO and World Cup returned valid empty windows, not an assertion
that those tournaments are on a confirmed break.

Three ESPN `/summary?event=...` responses also returned HTTP 200 and matched their
scoreboard date, participants, status and applicable scores:

- `eng.1`, event `401879268`: Arsenal–Leeds, provider-reported full-time 2–1.
- `esp.1`, event `401882851`: Málaga–Espanyol, provider-reported full-time 1–1.
- `uefa.champions`, event `401915418`: Lens–Sporting CP, scheduled, no result inferred.

These checks establish provider consistency and supported field coverage at that
time. They do not establish independent accuracy or a real-time delivery guarantee.
No fabricated fixtures, fallback scores, scraping or frontend credentials were added.

## Maintainable alternative

ESPN's public endpoint has no documented contract, per-match update time or service
guarantee. For stronger provenance, use a documented server-side provider adapter
while retaining this normalization/cache/UI contract. [football-data.org coverage](https://www.football-data.org/coverage) includes Premier League, La Liga and
Champions League. Its [pricing](https://www.football-data.org/pricing) states that
free scores/schedules are delayed and live scores require a suitable paid plan.
Its [API policies](https://docs.football-data.org/general/v4/policies.html) require
authentication for match resources. Confirm all ten competitions and the required
live service before migrating; keep any token in server secrets. No subscription,
provider replacement, credential configuration or deployment was performed.

## Regression evidence

`footballFreshness.test.ts` exercises successful/cache-only refreshes, failures,
partial months, empty/malformed schedules, missing status/scores, independent aging,
legacy cache validation, HTTP cache age, seconds/date Retry-After, shared limits,
concurrent requests, recovery and navigation/reload cache persistence.

`football-freshness.spec.ts` checks actual desktop/mobile Chrome rendering, stable
loading feedback, failure/reload/navigation retention, cold-server partial merges,
mixed freshness, expiry, missing validation, unverified kickoff and rate limits.
Expanded details and compact warnings are checked at 360/390/768/1024/1440px.
All Football browser suites mock storage and avoid personal SQLite data.
