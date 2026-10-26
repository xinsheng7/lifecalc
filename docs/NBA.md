# NBA scores and Malaysia-time schedules

Open `/nba`, **Sport → NBA** in the sidebar, or **More → NBA** on a phone.
The section follows Philadelphia 76ers (ESPN 20), Los Angeles Lakers (13),
Oklahoma City Thunder (25), San Antonio Spurs (24), and Minnesota Timberwolves (16).
Team IDs, names and logo URLs were verified against ESPN's NBA team directory.

Today's games come first, followed by team filters and upcoming games/results.
Select a team to filter both lists; **All five teams** restores the full selection.
Games between two followed teams appear once in each applicable list. Open a game
for its scores, reported state, venue, season and ESPN link. Home/away order is
explicit. Scheduled zero placeholders are never shown as scores.
Only the losing team's final score is muted grey, in both cards and game details;
live scores and tied totals retain their normal emphasis.

The 76ers are your top favorite and stay first in My teams with a clear label.
Their game cards and schedule rows have a red-and-blue side stripe and a star,
whether they play at home or away. The same accent marks their team filter. All five teams
remain visible by default, and games keep their chronological order.

Upcoming games, results and pending statuses use compact schedule tables with
dates, opponents/matchups and MYT times or results. Selecting a team shows **vs**
for a home game and **@** for an away game; its finished rows also show the
reported overall W–L record and points, rebounds and assists leaders. The record
comes from the provider's overall record for that game, never a calculation from
the bounded results window. Missing records are marked with a dash. Broadcast
channels, ticket listings and advertisements are omitted. The existing coverage
window remains explicit; no unsupported season selectors imply a full-season feed.
On narrow content widths the same table rows reflow with visible field labels.
All information remains reachable without horizontal page scrolling. Click/tap
any row, or activate its opponent/matchup button with the keyboard, to open the
existing game overview. Today's score cards remain available above the tables.

Finished-game overviews also show each team's reported points, rebounds and
assists leaders, with full player names and game totals. Tied highest totals
include every tied player returned by the feed. Missing or invalid optional
leaders show **Not reported** without hiding the game score. These fields come
from each scoreboard competitor's `leaders` array, so no extra API call is needed.
Existing saved scores remain readable and refresh to populate the new fields.

All dates, times, “today”/“tomorrow” labels and date groups use
`Asia/Kuala_Lumpur` (MYT, UTC+8), independent of the device timezone or US daylight
saving time. Coverage is the previous seven MYT days, today, and the following
30 MYT days. A provider-unconfirmed tip-off shows **Time TBC**. A passed scheduled
tip-off does not imply the game is live or complete; it shows **Awaiting status
update**. Older pending games remain under **Status to confirm**.

## Provider and runtime

The same-origin `GET /api/nba` endpoint reads ESPN's public scoreboard feed:

`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=YYYYMM&limit=1000`

Live verification on 22 Oct 2026 confirmed monthly responses, the NBA league ID
46, all five team IDs, scores, statuses, venues and home/away fields. Date ranges
returned HTTP 400, so the proxy combines the UTC months covering the MYT window.
It deduplicates global event IDs and filters by team and window. No API key or
paid subscription is required for this implementation. This is an undocumented
public feed, with no guaranteed uptime or real-time latency; it may change.

The endpoint is attached to Vite development/preview servers by `nbaPlugin` and
included in the generated deployment Worker by `scripts/create-sites-worker.mjs`.
A static-only host needs a server providing this endpoint.

## Caching and failures

- Month requests share pending loads and cache snapshots. Live or near-tip-off
  schedules refresh at 60 seconds; other schedules at five minutes. The browser
  checks deadlines every 30 seconds while visible and on focus/reconnect.
- NBA and Football requests share the existing four-request ESPN concurrency
  limit and rate-limit cooldown. Failures pause retries for at least one minute;
  `Retry-After` is honored, including across browser reloads and manual refreshes.
- Full required-month coverage must validate before returning a schedule. Invalid
  identities, missing states or missing live/final scores reject the response.
  Previously reported games disappearing are treated as incomplete data rather
  than inferred cancellations. A failure retains the last complete data and its
  original retrieval timestamp, or returns HTTP 502 if none is available.
- The browser keeps a validated public-data cache in `lifecalc.nba.v1`, separate
  from personal records. Older or incomplete replacements are rejected. HTTP
  Date/Age can only make freshness older. Saved in-play reports past their
  freshness deadline show **Previously live**, without an active live treatment.
- Cached responses, retrieval times, coverage and provider limitations are
  accessible in the page. No scores, fixtures or results are fabricated.

## Verification

- `npm run test:unit -- tests/unit/nba.test.ts` covers MYT/UTC month boundaries,
  US daylight saving dates, state normalization, scheduled zero placeholders,
  validation, deduplication, request sharing, caching, failures, cooldowns,
  missing-game retention and HTTP cache age.
- `npx playwright test --config playwright.nba.config.ts` covers team filtering,
  results, MYT rollover, keyboard/Escape/focus in game details, mobile navigation,
  empty/unavailable feeds, offline retention and stale labels after reload.
  Layout is checked at 360, 390, 620, 768, 1024, 1200 and 1440 CSS pixels, including
  real DOM overflow checks and screenshots. Browser test fixtures are synthetic
  and confined to tests; production uses only provider data.
- The real local endpoint and rendered NBA page were also checked against ESPN.

