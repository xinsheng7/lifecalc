# Stocks audit and implementation — 7 Nov 2026

## Stack and scope

React 19.2, TypeScript 5.9, Vite 8, shared CSS tokens and AppDrawer, Lucide icons,
SQLite-backed `useLocalStorage`, Vitest and Playwright. No new dependencies.
Changes are confined to Stocks, its quote route/build integration and tests.
Saved holdings, watchlist, fractional quantities, average cost and recorded cost
were preserved. Quotes use a separate cache and never post Finance transactions.

## Reproduced root cause

Before changes, a direct GET to the user's running server on port 3000 at
`/api/stocks/quotes?symbols=NASDAQ:MU,AMEX:SPMO` returned HTTP 200 with
`Content-Type: text/html` and the Vite SPA document. The active Vite process was
verified to belong to this workspace. Its stock API middleware was not serving
this route. The old client called `response.json()`, swallowed the parse error,
cleared every quote, and displayed the same generic message used for upstream
provider failures.

Restarting the verified workspace Vite server loaded the route and resolved this
specific failure at the user's normal port 3000. The repaired route is registered
before SPA handlers, returns JSON for unknown `/api/stocks/*` paths, and identifies
itself with `X-LifeCalc-Quotes: 2`. The client now checks content type, distinguishes
an HTML/missing-route error, logs a safe error code and retains last-success data.
The normal launcher continues to work; no unrelated process was stopped.

Additional faults in the old pipeline:

- One-minute, memory-only cache with no reuse after provider failure or restart.
- Client replaced its entire quote map on every failed request.
- Catch-all errors hid HTTP status, timeouts, HTML, parsing and validation issues.
- Symbols were just split at `:`; US share-class notation was not translated.
- No delayed/EOD/stale classification or fetch-versus-trade timestamps.
- USD-only valuation model could not safely support Malaysian holdings.

## Endpoint, auth, rate and provider checks

Live direct tests returned HTTP 200 JSON from Yahoo's chart endpoint independently
for MU and SPMO, with matching symbols, USD currency and positive regular-session
prices. No API key, cookie or authentication token was needed in these tests.
The browser calls the same-origin backend, so upstream CORS is not involved.
No 429 was observed in this live check; rate limits are a possible provider
failure, not the diagnosed cause of the user's persistent error.

Free alternatives evaluated:

| Provider | Findings | Decision |
| --- | --- | --- |
| Yahoo Finance chart | MU and SPMO verified individually. No-key endpoint, unofficial; no published SLA. | Working default, primary and secondary hosts, conservative delayed/EOD labels. |
| Alpha Vantage GLOBAL_QUOTE | Official documented EOD default; free key required, 25 requests/day. No user key was available, so live MU/SPMO coverage on this provider is not claimed. | Optional backend-only EOD provider; validate every response and fall back if missing/limited. |
| Stooq downloads | Both MU.US and SPMO.US historical CSV requests returned HTTP 403. Multi-symbol quote test did not yield usable data. | Rejected for this implementation; no scraping or access-control bypass. |

References: [Alpha Vantage quote documentation](https://www.alphavantage.co/documentation/#latestprice),
[free API limits](https://www.alphavantage.co/support/).

Configure optional `ALPHA_VANTAGE_API_KEY` in local backend environment or deployed
worker environment. Never use a `VITE_` prefix. No key is necessary for the default
Yahoo path. Adding a key requires restarting the server. It is not exposed to the
browser, URLs in logs, request headers in logs or arbitrary provider response logs.
The Alpha daily guard is per running service; quote cache TTLs also limit use.

## Data service and semantics

- Per-symbol validation: positive finite price, matching symbol/currency, valid
  non-future price time. US BRK.B -> BRK-B. Numeric MYX:1155 -> 1155.KL with MYR.
  Named Bursa watchlist entries remain valid links, but are not guessed into quote
  codes; the service explains that a numeric code is needed.
- Coalesces in-flight requests. Delayed data caches 15 minutes, EOD 6 hours.
  All-provider failures back off five minutes. A Refresh checks the backend cache;
  it does not spend API calls every time the button is pressed.
- Local backend persists successful quotes atomically in
  `data/stock-quotes-cache.json`, separate from `lifecalc.stockPortfolio`.
  Reads survive server restarts. Corrupt cache data is rejected/recovered.
- Deployed worker uses the platform Cache API for a 30-day best-effort last-success
  snapshot. This cache is evictable and is not a permanent database guarantee.
- Browser also persists validated last-success quotes under
  `lifecalc.stockQuoteCache` using existing storage. Transport/HTML/provider errors
  cannot erase a valid cached valuation; fallback is explicitly marked stale.
- A failed refresh, quote age over four days, or successful-fetch age over one day
  marks a price stale. Four days allows ordinary weekends; this is conservative,
  not a complete holiday-calendar service. Stale quotes can value holdings only
  with a visible stale valuation label. Never-fetched symbols remain unavailable.
- Free Yahoo quotes are never labelled live. Supported states are Live, Delayed,
  Previous close, Stale, Unavailable. Alpha date-only EOD data is displayed as a
  date, not as an invented intraday trade timestamp. Successful fetch time and
  price-as-of time remain distinct.
- No partial complete totals: if one holding lacks a valid price, the currency's
  Market Value and P/L summaries are withheld, with priced coverage shown.
- Quantities and average cost are saved unchanged; total recorded cost is the P/L
  baseline. Decimal products are computed without fixed-place intermediate rounding.
  P/L = quantity × latest valid price − recorded cost; P/L % uses recorded cost.
  Zero cost means no meaningful percentage. USD/MYR totals are calculated separately.

## UI

Replaced the oversized holdings panel with three compact Invested, Market Value
and Unrealized P/L cards. Holdings use a right-aligned numeric table on wide
containers and labelled two-column records on narrower containers. Original
per-share precision remains visible. Stale/unavailable states are compact, with
accessible quote/source/price-time/fetch-time details.

US/Malaysia selection controls the currency portfolio. Holdings link to the
chart; watchlist, filtering, symbol selection, add/edit/delete, explicit save and
cancel, reference-FX details, refresh and TradingView timeframes remain available.
A holding can now be removed with confirmation; this does not place a trade.
Dark styling reuses app tokens and green accents; existing light mode still works.
Chart failures collapse to a compact retry/link state rather than an empty chart.

## Verification

- 14 unit tests across `stockPortfolio.test.ts` and `stockQuoteStore.test.ts`:
  fractional/decimal precision, recorded cost, P/L, zero cost, invalid/missing
  quotes, mixed currencies, per-ticker coverage, EOD parsing, 429, malformed JSON,
  HTML, provider errors, stale/old data, concurrency, persistent restart recovery,
  older-data protection and secret-safe diagnostics.
- Playwright Stocks suite: saved watchlist, filter, duplicate prevention, delete,
  navigation, live TradingView embed, safe holding edit/cancel/save/delete,
  persisted browser fallback through HTML errors and reload, incomplete totals,
  USD/MYR separation, large values, light mode and mobile drawer behavior.
- Browser measurements and screenshots at 360, 390, 768, 1024 and 1440px; desktop
  table cell and refresh-control centers within 1 CSS px. These widths exercise
  expanded sidebar, automatic rail and mobile navigation. Long watchlist names,
  multi-million-dollar figures, quote errors and missing-price states were checked.
- Direct live API regression on the repaired normal port 3000: JSON/version header,
  positive MU/SPMO USD quotes, previous-close status and last-success timestamp.
- TypeScript, focused ESLint, production build and generated-worker syntax checks.

Tests intercept storage to isolate fixtures from the user's saved database.
Screenshots: `outputs/stocks-audit-*.png`. Actual-data screenshots and live quote
checks are separate from mocked layout/failure tests.

## Remaining limitations

No keyless feed provides guaranteed availability or real-time licensing. Yahoo is
unofficial; optional Alpha coverage must be verified with the user's own free key.
No quotes are fabricated when both providers fail and no cached quote exists.
Malaysia quote fetching requires a numeric Bursa code; other name-based symbols
continue to use their existing TradingView links. Index watchlist items are not
stock holdings. Prices can differ from the TradingView feed or Moomoo, especially
after hours. Fees, dividends, realized trades, FX gains/losses and broker account
synchronization are outside this calculation. No paid service was enabled.

## Files changed in this audit

- `src/server/stockQuotes.ts`: validated providers, classification, cache/fallback,
  request coalescing, retry budget and sanitized diagnostics.
- `src/server/stockQuoteStore.ts`: atomic local last-success quote persistence.
- `src/server/stockQuotesPlugin.ts`: early JSON API routing and backend configuration.
- `src/hooks/useStockQuotes.ts`: content-type checks, client-side last-success
  persistence, stale fallback and actionable API diagnostics.
- `src/state/stockPortfolio.ts`: currency-aware valuation, quote validation and
  exact-decimal input multiplication before final numeric conversion.
- `src/components/stocks/StockPortfolio.tsx`: summary cards, responsive holdings
  table, quote details, safe editors and confirmed removal.
- `src/views/StocksPage.tsx`, `src/views/stocks.css`: market/navigation integration,
  compact layout, shared dark/light styling and chart failure presentation.
- `scripts/create-sites-worker.mjs`: deployed quote service and platform-cache adapter.
- `.env.example`, `.gitignore`: optional backend-only configuration and cache exclusions.
- `playwright.stocks.config.ts`, `tests/e2e/stocks.spec.ts`,
  `tests/e2e/stock-portfolio.spec.ts`: real-route and responsive UI regression coverage.
- `tests/unit/stockPortfolio.test.ts`, `tests/unit/stockQuoteStore.test.ts`:
  calculation, provider and persistence coverage.
- `docs/Stocks_Audit.md`: findings, provider evaluation, changes, validation and limits.

Final live chart inspection was performed after scrolling it into view (TradingView
can defer rendering outside the viewport). The Apple quote, graph and 1D/1M/3M/1Y/All
controls were visible in `outputs/stocks-audit-live-chart.png`.

## Extended-hours update — 7 Nov 2026

This section supersedes the earlier US regular-session/EOD-only quote policy.
US Yahoo requests now use `interval=1m&range=1d&includePrePost=true`. The service
compares valid timestamped closes with regular-market metadata and chooses the
newest valid price. It skips null/zero/non-finite/future points and bars outside
provider-declared session windows. Pre-market, regular and after-hours boundaries
come from provider epoch timestamps, including DST and historical session arrays.

Each quote records its price session separately from current market state. An
After-hours label can therefore describe a stored price while the market is
currently closed. The UI shows that quote's MYT bar timestamp alongside its
session and delayed/stale status. A one-minute bar is not claimed to be a tick
or a guaranteed real-time last trade.

US cache TTL is now 60 seconds, including regular closing-price fallbacks. The
service immediately upgrades older legacy cached records that have not been
checked for extended data. Yahoo is preferred; optional Alpha EOD is a fallback
with a separate six-hour cache. An older fallback never replaces a newer extended
quote or advances its last-success time. Provider failures still preserve a
visibly stale last-success quote. Malaysian cache and quote policies are unchanged.

Live checks on MU and SPMO returned valid independent after-hours prices and later
timestamps than regular close. The normal port-3000 API and actual saved holdings
were checked. No share quantities, average costs, recorded costs or watchlist
entries were changed. The fixed reference MYR conversion continues to apply.

Validation: 20 unit tests, 7 Playwright tests, focused lint, TypeScript, production
build and generated worker syntax. Added coverage for pre-market with yesterday's
regular close, regular-session selection, null/future bars, closed-market session
labels, one-minute caching, legacy-cache upgrade, older fallback rejection and
extended-hours USD/MYR P/L. Alignment and screenshots checked at all five widths;
see `outputs/stocks-extended-*.png` and `outputs/stocks-extended-live.png`.

## Compact dashboard refinement — 7 Nov 2026

Presentation-only update; quote fetching, extended-hours selection, share quantities
and recorded cost basis are unchanged.

- Holdings current price is one price plus an accessible status dot. Session,
  delayed/stale state, price time and source are available on hover, keyboard focus,
  tap and in Quote details. Tooltips reuse the shared InfoTooltip.
- RM equivalents appear only on summary cards, with larger, higher-contrast text.
  Removed redundant currency badges and special P/L card border. A right-aligned
  exchange-rate info control inside the summary region explains the fixed rate.
- Holdings monetary columns use one currency, right alignment and tabular figures.
  P/L is two lines (amount, percentage), both using gain/loss color. Quantity uses
  a shared decimal precision per currency portfolio: at least four decimal places,
  extended as needed up to the existing 12-place display precision; storage is untouched.
- Refresh is an icon with compact update time and full-date tooltip. Add to watchlist
  and Add holding are explicitly named. Both holdings and watchlist use native
  top-layer ellipsis menus, with Escape/outside dismissal, arrow/Home/End navigation,
  focus restoration and confirmed destructive actions.
- Removed the visible duplicate chart title and long footer disclaimer. Chart data
  details remain available through info. TradingView backgroundColor/gridLineColor
  match shared card tokens; all timeframe options remain configured.
- Held watchlist symbols have a small metadata-line badge. Section counts share a
  pill style, panel padding uses 24px desktop/16px mobile, and heading whitespace is reduced.

Validation: 8 Playwright tests, including five-width alignment and numeric-edge
measurements (within 1 CSS px), compact desktop rows (at most 76px), same-currency
and missing-quote states, menus and tooltips within viewport bounds, keyboard
interaction, held badges, unchanged cost basis, large figures, light mode, and
live TradingView palette/timeframe configuration. Focused ESLint, TypeScript and
production build passed. Desktop/mobile screenshots were inspected, including the
real saved portfolio and live chart. Screenshots: outputs/stocks-compact-*.png and
outputs/stocks-refined-live-*.png.

## Streaming rollback and chart clarification (13 November 2026)

The keyless Yahoo WebSocket delivered different prices from the embedded TradingView chart. These are separate sources with different timing and session handling; TradingView does not expose widget data through a quote API. Per user request, removed the newly added WebSocket hook, decoder and streaming regression tests, connection badge and one-second update behavior. Holdings use the existing one-minute cached REST quote service again, including available pre/post-market one-minute bars. Quote-cache normalization excludes quotes saved by the reverted stream; saved holdings, fractional quantities, cost basis, watchlists, fixed FX reference and calculations remain intact.

SP:SPX is not permitted in the external TradingView widget (as shown in the user screenshot). Instead of embedding that known-restricted symbol, show a direct link to the actual S&P 500 index, without silently substituting an ETF/CFD. The selected stock chart has a separate pre/post-market value row when Yahoo supplies such a quote, with source and MYT timestamp. If the active session is extended but only a regular quote exists, explicitly say the extended-hours price is unavailable. This does not change TradingView iframe header values or promise synchronization.

Changed: src/hooks/useStockQuotes.ts, src/components/stocks/StockPortfolio.tsx, src/views/StocksPage.tsx, src/views/stocks.css, tests/e2e/stock-portfolio.spec.ts. Removed: src/hooks/useUsStockStream.ts, src/utils/stockStream.ts, tests/unit/stockStream.test.ts.

Reference: https://www.tradingview.com/widget-docs/faq/data/ (symbol restrictions, delayed widget feeds and no data API).

## TradingView portfolio snapshots (13 November 2026)

The user requested keeping the embedded TradingView chart and refreshing holdings from TradingView every few minutes, without a login. Direct iframe DOM access is unavailable to the application, and TradingView offers no supported widget quote-export API. A live test of the public screener endpoint returned exact-symbol rows for NASDAQ:MU and AMEX:SPMO, including numeric price, USD currency, update mode `delayed_streaming_900`, session, and last_bar_update_time. This enables an unofficial TradingView snapshot provider, rather than copying pixels or reading the iframe.

Runtime US quotes now use this provider only. Each holding is requested by its own full TradingView ticker regardless of the selected chart. Successful snapshots are cached for 120 seconds; the client schedules its next request two minutes after the previous request completes so network latency cannot repeatedly hit a not-yet-expired cache. Concurrent requests for the same symbol coalesce. Failures retain only a validated last-success TradingView quote, label it stale and back off five minutes. Missing quotes withhold complete totals. US requests never fall back to Yahoo or Alpha. Malaysian quotes keep their existing path. Existing saved quantities, cost basis, watchlists and fixed FX remain untouched.

The regular-session `close` field is used for valuation, corresponding to the type of price in the widget header. It is not guaranteed to equal that iframe's independently updated value at any particular instant. Extended-session chart lines can move while the header still shows regular close. Available pre/post references are displayed separately and do not drive this regular-session P/L. Their `premarket_time`/`postmarket_time` describes the session/bar start, not a last trade. Likewise last_bar_update_time is explicitly labelled provider update, not a last-trade time; the declared 900-second feed delay is displayed separately, without inventing a timestamp by subtracting it.

Cache migration: local server uses data/stock-quotes-tradingview-cache.json, deployed cache URLs have a /tradingview/ namespace, and browser persistence uses lifecalc.stockQuoteCache.tradingview. Legacy Yahoo quotes cannot override TradingView snapshots merely because their timestamps are newer. The previous caches are retained, not deleted. Quote cache files remain ignored by Git.

Changed files: src/server/stockQuotes.ts; src/server/stockQuotesPlugin.ts; src/state/stockPortfolio.ts; src/hooks/useStockQuotes.ts; src/components/stocks/StockPortfolio.tsx; src/views/StocksPage.tsx; scripts/create-sites-worker.mjs; .gitignore; .env.example; tests/unit/tradingViewQuotes.test.ts; tests/e2e/stock-portfolio.spec.ts.

Validation: 28 quote/portfolio/store unit tests passed; 10 Stocks browser tests passed, including two-minute clock advancement, source migration, fixed USD/MYR arithmetic, stale retention, pre-market reference separation, unchanged costs, SPX link, add/edit/delete, tooltips, keyboard controls, numeric and vertical alignment and widths 360/390/768/1024/1440. Live API assertions require a TradingView source and timestamp-kind metadata for both MU and SPMO. The LifeCalc server was restarted to activate its backend provider. Actual widget prices and holdings were sampled; differences between independent update schedules were observed and explicitly disclosed. Desktop/mobile screenshots inspected. Focused ESLint, TypeScript and production build passed; existing large-bundle warning remains.

Limitation: the screener is an undocumented public website endpoint, with no stability or availability guarantee. This change is a two-minute snapshot approximation of the chart-header quote, not direct iframe scraping or exact synchronization, and does not turn a 15-minute-delayed feed into real-time data.
