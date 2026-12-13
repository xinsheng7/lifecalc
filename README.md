<p align="center">
  <img src="public/lifecalc-logo.svg" alt="LifeCalc logo" width="112" />
</p>

<h1 align="center">LifeCalc</h1>

<p align="center">
  Everyday trade-offs, made clear.
</p>

![LifeCalc preview](public/og.png)

LifeCalc is a private, local-first dashboard for comparing commute routes, understanding how cash grows across different accounts, planning goals and travel, monitoring renewals, recording parking saman, and keeping a simple work-version history. Its Home page keeps the useful parts visible without filling the screen with charts. LifeCalc uses Malaysian Ringgit (RM/MYR), updates calculations as you type, and saves records in a local SQLite database on your computer.

## Features

### Badminton

- Open **Badminton** in the sidebar or **More → Badminton** on mobile for main BWF tournaments underway by their published dates.
- Filter Super 300–1000, World Tour Finals and listed senior world championships; switch to upcoming or recent events. **Results** shows scores and winners; **Schedule** shows the next published match day, players, flags, court order and MYT times where confirmed. Match-day and singles/doubles filters use attributed independent reports, with estimated times labeled. Official BWF links remain available.
- Official association calendars refresh automatically with dated saved/offline fallback. Calendar status does not imply a live match. See [Badminton sources and coverage](docs/Badminton.md).

### NBA

- Open **NBA** in the sidebar or **More → NBA** on mobile for the 76ers, Lakers, Thunder, Spurs and Timberwolves.
- See today's reported scores, the next 30 days of games and recent results. Select a team to filter; open a game for details.
- All dates and tip-off times use Malaysia time (MYT, UTC+8), including “today” and “tomorrow”.
- Scores and schedules use ESPN's public API through `/api/nba`, with automatic refresh, dated cached data and explicit unavailable/stale states. No API key is needed. See [NBA data and behavior](docs/NBA.md).

### Pokémon GO item bag

- Open **Pokémon GO** in the sidebar (or **More → Pokémon GO** on mobile) to enter bag item quantities.
- Quantities save locally. **Copy entire list** copies the grouped list as plain text, including zero quantities; a selectable text fallback appears if clipboard access is unavailable.
- Enter a bag size to see live **Total items** and **Bag space left**, including an over-capacity state. Items that use no bag space stay in the total but are excluded from space used; expand **How bag space is counted** for the rules. The copied list includes the summary.
- Item names come from the [Pokémon GO Wiki item catalog](https://pokemongo.fandom.com/wiki/Items). Encounter-only balls, retired passes and unused items are excluded. Bag quantities are included in LifeCalc backups.
- Each item has its own locally stored game icon. Image source details are in `public/pokemon-go/items/sources.json`.

### Formula 1

- Click any team name or logo in standings or calendar results for its drivers, verified 2026 car and power unit, Grand Prix/sprint statistics, team summary, and expandable full season results. Profiles use paginated constructor results plus the latest OpenF1 race and sprint and mark incomplete totals as pending. Historical seasons never reuse 2026 cars. The validated `/api/f1/:season/team/:id` endpoint has caching, request pacing, refresh, and dated offline fallback. Car facts and image provenance are in `src/data/f1TeamCars.json`.

- Open **F1** in the sidebar (or **More → F1** on mobile) for driver points, wins, constructor rankings, and the race calendar.
- Team colours identify standings rows, points bars, championship leaders, race winners, team profiles, and the Home F1 leaders. The F1 page uses neutral surfaces in light and dark mode; unknown teams receive a neutral accent.
- Calendar shows the detailed race view; the separate Result tab at `/f1/result` shows the compact results table and expandable upcoming races. Completed Grand Prix and sprint results include flags, driver photos, team logos, laps and total times; a completed sprint appears before its upcoming Sunday race.
- Switch between Drivers, Teams, Calendar, and Result at `/f1/drivers`, `/f1/teams`, `/f1/calendar`, and `/f1/result`; select seasons from 1950 onwards.
- Race times are shown in Malaysia time. Current standings identify the completed race they include, independently of when the response was fetched.
- Current-season points and positions use [OpenF1](https://openf1.org/docs/) championship data from the most recent non-cancelled, completed Grand Prix or sprint with published results. Sprint points update both championships; sprint victories do not increase GP win totals. [Jolpica](https://github.com/jolpica/jolpica-f1/blob/main/docs/README.md) supplies identities, historical standings, and the calendar. If the newer source fails validation, a warning identifies the unverified Jolpica fallback. Win totals are reconciled only when the complete baseline matches before/after race points; otherwise they appear as unknown.
- The allowlisted `/api/f1/:season/:resource` proxy identifies the app, limits OpenF1 requests to below three per second, deduplicates requests and caches for one minute. `?refresh=1` bypasses both app caches. The old v1 browser cache is ignored.
- All 23 listed current drivers have verified official portraits; all 11 teams have official logos. Assets are saved locally under `public/f1`, with accessible image labels and icon fallbacks. The images reflect the latest available profile (Yuki Tsunoda uses a 2025 portrait).
- The calendar displays official 2026 track layout PNGs for all 23 circuits beside the race names, including Sepang and Madrid. Images are matched by circuit ID, stored under `public/f1/tracks`, and labelled for accessibility. Historical seasons reuse the current layout where mapped; other circuits show an unavailable label.
- Click or tap a track image to open its full-size layout in an accessible preview. Close with the close button, Escape, or the backdrop; focus returns to the track button. The preview fits desktop and mobile screens while keeping track pictures borderless.
- The Next Grand Prix card counts down days, hours, minutes and seconds to the scheduled start. It recomputes from the UTC race timestamp every second, resyncs on focus/visibility, and advances to the next scheduled race when time is reached. Unknown start times show a confirmation message instead of invented numbers. The local clock does not trigger per-second API requests or screen-reader announcements.
- Grand Prix names show the circuit's host-country flag. Completed races show the published winning driver, portrait and team. Winners are loaded in one Jolpica position-one results request; the latest current-season result is supplemented by the shared OpenF1 snapshot, matched by date and circuit locality. No winner is inferred from championship points or a passed start time. If results are unavailable, the calendar remains visible with a warning or pending result label. Flags are locally stored FlagCDN PNGs under `public/f1/flags`.
- The browser stores dated public responses separately from personal records. If a refresh fails, the tab explicitly labels saved data; no standings are invented. API caches are excluded from personal backups.
- Results update when opening the tab, every minute while visible, on returning to the tab/reconnecting, or pressing **Refresh F1 data**. Provider delays are possible; the displayed race and fallback warning make freshness explicit.

### Home dashboard

- A compact KPI row shows liquid cash, daily yield and the active trip's estimated budget. Finance, F1, Travel and Quick What-if use one or two columns based on available content width. Detail cards add runway, projections, the next race and trip context without repeating the headline amounts.
- Lifestyle coverage includes a progress bar capped at 100% while its percentage includes surplus yield. Expand the calculation assumptions; travel funding uses constant daily yield rather than compounding.
- Navigation uses the full sidebar at wide widths, a labeled accessible icon rail at intermediate widths and bottom navigation with a focus-contained More drawer on mobile. Quick Add and a single “Saved locally” status share the global toolbar, keeping page controls unobstructed.
- See Finance, Formula 1, and Travel at a glance. The F1 card shows the next Grand Prix with a live countdown and Malaysia start time, plus the published driver and team championship leaders. It shares the F1 data cache, refreshes every minute while visible and on return/reconnect, and labels saved or unverified data.
- Connect finance and commute with the **Lifestyle trade-off insight** (percentage of daily commute costs covered by liquid cash yield).
- Keep EPF separate from the liquid-cash summary.
- Try a temporary purchase amount or fuel price without changing either detailed calculator.
- Track when data was last exported and backup with one click.
- Switch between light and dark mode; LifeCalc remembers the theme on this device.
- Open every workspace and internal tab through a direct, refresh-safe URL with browser Back/Forward support.
- Install LifeCalc as an offline-capable web app on supported browsers.

### Commute calculator

- Compare two routes by distance, travel time, fuel consumption, tolls, and parking.
- Set your personal **hourly time value benchmark** (e.g. RM30/hr) to get an immediate recommendation on whether a faster toll route is worth the cash cost.
- See fuel used, fuel cost, and total one-way cash cost for each route.
- Swap routes or duplicate routes with one click to quickly test alternative scenarios.
- Choose from Malaysian fuel price presets (RON95, RON97, Diesel).
- Keep multiple named commute scenarios, duplicate alternatives, and share direct scenario links on the same device.
- Switch between **Monthly impact** and **Annual impact** (yearly cash and time spent driving).

### Finance hub & cash optimizer

Organized into four dedicated tabs:

#### 1. Cash & Yield
- Track multiple named cash locations with custom balances and annual interest rates.
- Earmark holdings by purpose with **Goal Tags** (*Emergency Cushion*, *Sinking Fund*, *Investments*, *General Cash*).
- Mark any holding as a fixed deposit with its actual whole-month tenure (e.g., 3, 6, 9, 10, 12 months) and placement date.
- Add stocks or shares using their current market value in RM.
- View a pure CSS **Portfolio Allocation Breakdown** bar across flexible cash, fixed deposits, stocks/shares, and EPF.
- Reorder holdings seamlessly with drag-and-drop or touch nudge buttons (`▲` / `▼`).
- View combined daily and monthly equivalents plus term-aware earnings over the next 12 months.
- Compare paying upfront vs 0% installments with **Cash Discount vs Installment Opportunity Cost**.

#### 2. Life Runway & FD Maturity Ladder
- **Emergency Runway in Months**: Connects liquid cash holdings directly to your monthly burn rate to calculate how many months/years of living expenses your cash covers.
- **Runway Status Gauge**: Instant visual resilience rating (*Tight Runway*, *Healthy Cushion*, *Secure Runway*, *Financial Freedom*).
- **Goal Buckets Allocation**: Multi-segment progress breakdown showing cash allocated toward emergencies vs sinking funds vs investments.
- **12-Month FD Maturity Ladder**: Visual timeline showing when active Fixed Deposits mature, principal returned, and interest payouts.

#### 3. Subscriptions & "Silent Leaks" Optimizer
- **Recurring Commitments Tracker**: Add and toggle monthly/annual subscriptions (Unifi/Time broadband, mobile postpaid, Netflix, Spotify, gym, car takaful/insurance, iCloud/Google One).
- **Funded by Yield**: Calculates how much liquid cash you need to put into a high-yield account so interest completely pays for your subscriptions forever.
- **Work Hours Required**: Converts monthly commitments into hours of your time based on your hourly rate.
- **Renewal Calendar & Alerts**: Highlights countdown alerts for upcoming annual renewals (roadtax, takaful/insurance, domains).

#### 4. Monthly financial snapshots
- Save one independent snapshot per month, prefilled from all current holdings (including EPF), or enter historical cash, FD, stock/share and EPF balances manually.
- Enter outstanding liabilities to see total assets and net worth; live holding edits never change recorded history.
- Compare recorded months with a net-worth trend and a detailed history table. Edit snapshots or delete them with Undo.
- Optionally enter external additions minus withdrawals since the previous recorded snapshot. Include savings and employee/employer EPF contributions; exclude interest, dividends, market gains and transfers between tracked accounts. Debt repayments from tracked assets are withdrawals.
- Estimated asset return/other changes equals asset change minus net additions; debt changes are shown separately. Blank contributions mean unknown, while zero confirms no net additions. This residual is not a measured investment return.
- Missing months compare with the previous recorded month. Inserting or deleting a preceding month requires reconfirming the affected contribution period before returns can be estimated.

### Travel & Trip optimizer

- Plan domestic and international vacations with real-time multi-currency conversion (JPY, THB, SGD, KRW, TWD, EUR, GBP, USD, CNY, AUD, IDR, VND, MYR).
- Refresh reference exchange rates from Bank Negara Malaysia data via Frankfurter, with dated cached and manual fallbacks.
- Enter expenses in local foreign currency or directly in Malaysian Ringgit (MYR).
- Track categorized vacation costs: Flights & Transport, Stays, Food, Activities, Shopping, and a customizable Contingency safety buffer (0%–15%).
- View a visual **Cost Distribution Bar** and key metrics: Total Trip Cost, Cost per Person, and Daily Burn Rate.
- Compare door-to-door regional transport options: **Drive (Car)** vs. **Fly** vs. **Train (ETS/Bus)** with built-in route presets (KL ↔ Penang, KL ↔ Singapore, KL ↔ Ipoh).
- Connect trip budgets to LifeCalc's **Lifestyle trade-off insights**:
  - 🌴 **Yield-Funded Vacation**: Days of cash yield required to pay for the trip without touching principal.
  - ⏳ **Work Hours Equivalent**: Hours and standard work days needed to fund the vacation based on your hourly rate.
  - 🎯 **Sinking Fund Plan**: Monthly savings target until departure.
  - 💳 **0% Card Installment Advantage**: Extra bonus yield earned by deferring cash payments over 6 months.
- Keep multiple named travel scenarios with duplicate, rename, delete/undo, and direct links.

### Goal & cash-flow planner

- Plan a vacation, purchase, emergency fund, or custom target using a target amount and date.
- Model monthly take-home income, essential expenses, expected savings, active subscriptions, and installment commitments.
- See the estimated completion date, required monthly contribution, projected target-date balance, and an **On track / Short by RM** result.
- Pull target amounts from the active Travel budget, Finance purchase, or emergency-runway target.
- Compare active commute routes and see how the monthly cost difference changes the projected completion date.
- Review a simple 12-month savings timeline and warnings when subscriptions or installments make the plan unrealistic.

### Work log

- Record each version of your work with its release date and optional notes.
- Search and filter releases by keyword or version tag in real time.
- Toggle sort order between **Newest first** and **Oldest first**.
- 1-click **Copy Markdown Changelog** formatted for documentation and release notes.

### Parking saman

- Compact **Records** and **Analysis** tabs retain keyboard navigation and the current draft. The header shows all recorded tickets and fine amounts once.
- Quick Capture keeps the RM10 default, records the click time, blocks rapid repeat clicks, and provides Edit and Undo after capture. Capture times are explicitly unconfirmed incident times.
- Add manual records, confirm an incident time or mark it unknown, edit existing tickets, and confirm before deleting. Every record retains its separate added timestamp.
- Search locations/notes, filter an inclusive date range, sort by date, and browse compact monthly groups with accessible Actions controls.
- Weekday distribution shows share of recorded tickets. A separate expandable comparison shows tickets divided by estimated scheduled office days. Historical frequencies are not enforcement predictions.
- Time-of-day analysis uses only explicitly confirmed incident times. Legacy, unknown and capture-only times enter **Unknown time** without changing original stored timestamps. Full-day windows correctly classify evening records; History filters use the same classification.
- Monthly trends offer the last 6 months, last 12 months or all history, and ticket-count or recorded-fine measures. Empty months are included and the current month is marked **So far**, without nested scrolling.
- Estimated ticket-free rates use distinct ticket dates and the selected weekly office schedule through today. Attendance, holidays, paid parking and unrecorded tickets are unknown.
- Meter cost and its hypothetical difference from recorded fines are labelled estimates. The configured schedule, RM8.40 default rate, financial formulas and SQLite save path remain compatible. Optional incident-time provenance round-trips in JSON backups.
- See the implementation and verification notes in [the parking review](docs/parking-ui-review.md). Run browser regressions with `npx playwright test --config playwright.parking.config.ts`; they use an isolated SQLite database under `work/`.

### Renewal actions

- Surface annual renewals due or overdue within 30 days on Home.
- Export one renewal or the full renewal list as an `.ics` calendar file.
- Mark an annual commitment renewed and safely advance its date by one year.
- Enable optional browser alerts where supported.

### Shortcuts & Mobile Ergonomics

- Fast keyboard navigation: `1`–`6` or `H`/`C`/`F`/`V`/`G`/`W` to jump between workspaces, and `T` to toggle light/dark theme.
- Responsive mobile bottom navigation bar supporting all 6 workspaces.

### Backup and restore

- Export Commute, Finance (including monthly snapshots), Travel, Goals, named scenarios, Work Log, Parking Saman, and Football favorites together as `lifecalc-backup-YYYY-MM-DD.json` (Schema Version 10).
- Import valid LifeCalc JSON backups (supporting v1 through v10) after confirmation, migrating older single-scenario records automatically. Older backups without snapshots or Football preferences preserve those existing records.
- Reset LifeCalc's saved records after confirmation.
- Keep backup files entirely local—there is no upload or backend.
- Limit each backup to 5 MB so files can be checked safely in the browser.

## Run on Windows

Install [Node.js](https://nodejs.org/) `22.13.0` or newer, then double-click:

```text
run-lifecalc.bat
```

The launcher installs dependencies on the first run, starts LifeCalc at `127.0.0.1:3000` (or the next available local port if 3000 is already in use), and opens it in your browser. Keep the terminal window open while using the app. Press `Ctrl+C` in that window to stop it.

If port `3000` is already running LifeCalc, the launcher opens the existing app. If another program is using that port, close it before trying again.

## Run manually

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To create and inspect a production build:

```bash
npm run build
npm run preview
```

## Available commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server on port 3000. |
| `npm run build` | Type-check the app and create a production build. |
| `npm run preview` | Preview the production build on port 3000. |
| `npm run lint` | Check the source with ESLint. |
| `npm run test:calculations` | Run calculation, saved-state, and backup checks. |
| `npm run test:unit` | Run focused utility and component regression tests. |
| `npm run test:e2e` | Run desktop and mobile browser interaction tests. |
| `npm run test:e2e:snapshots` | Check snapshots, real SQLite persistence, and backup/restore on desktop/mobile using an isolated database on port 3012. |

## Privacy and saved data

LifeCalc has no account, cloud database, analytics service, or external financial connection. When running locally, records are stored in:

```text
data/lifecalc.db
```

The browser keeps a local cache for immediate display, while SQLite is the source of truth. On the first run after upgrading from browser-only storage, open LifeCalc in the browser profile that contains your records and click **Move data to SQLite** once. This copies every existing `lifecalc.*` item into the database.

The main record groups include:

- `lifecalc.commute`
- `lifecalc.finance`
- `lifecalc.travel`
- `lifecalc.goals`
- `lifecalc.workLog`
- `lifecalc.commuteScenarios`
- `lifecalc.travelScenarios`
- `lifecalc.parkingSaman`

The device-only light/dark preference and cached reference rates are stored separately. JSON backups contain calculator records, monthly financial snapshots, the goal plan, named scenarios, the work log, and parking records/settings, but not the theme or rate cache. Older schema-v1 through schema-v8 backups still import safely; imports preserve Goals, Parking Saman and snapshot data when an older backup does not contain them.

To move LifeCalc to another PC, stop the LifeCalc terminal first and copy the entire project folder, including `data/lifecalc.db`. Start LifeCalc on the new PC and the records will be available in any local browser. For an extra backup, copy the database file while LifeCalc is stopped. The database and JSON backup are not encrypted, so keep them somewhere private. Refreshing an exchange rate sends only the selected currency code to the Frankfurter reference-rate service; balances, budgets, and other LifeCalc data are never sent.

If the local SQLite service is unavailable, LifeCalc keeps pending writes (including deletions) in a browser journal and retries on reconnect, focus, and every 15 seconds. A reload replays pending writes before reading SQLite. The app confirms a save only after SQLite acknowledges it. Imports and resets use one database transaction. If another browser changed the same records, LifeCalc keeps both versions and asks whether to keep the pending edits or use the saved records. If browser storage is full or blocked, keep the page open and export your data before closing it.

## Calculation assumptions

- Commute cost is fuel cost plus toll and parking for one entered route trip.
- Route values are treated as one-way trips; use two trips per day for a return commute.
- Monthly commute impact multiplies the route difference by office days and trips per day. Maintenance, depreciation, insurance, and changing traffic are not modeled.
- Flexible-cash and EPF summary earnings use daily and monthly equivalents at the entered annual rate; their growth projections compound daily.
- Fixed-deposit interest is estimated as `principal × annual rate × tenure months ÷ 12`. Projection buttons use their stated whole-month period, assume the term starts today, and stop growth at maturity without automatic renewal.
- The next-12-month figure compounds flexible holdings daily and includes each FD only through its stated maturity. Rates are still entered as `% p.a.` even when the FD term is shorter than a year.
- FDs remain part of tracked balances and earning projections, but are excluded from cash available now and purchase-funding calculations while locked.
- Stocks/shares count toward portfolio value at the entered market value. They are excluded from cash available now and interest estimates; future price changes and dividends are not projected.
- EPF is excluded by default because it is treated as unavailable until age 55. The switch controls tracked earnings and projections, but EPF stays outside cash-available-now and purchase calculations. The app does not validate actual withdrawal eligibility or current EPF rules.
- Full-cash purchase opportunity cost assumes the payment is drawn proportionally from available flexible-cash holdings.
- Finance purchase estimates treat the down payment as due today and monthly payments as due every 30 days. The Goals workspace separately models future monthly income and installment affordability.
- Goal forecasts cap monthly contributions at the remaining cash after essentials, selected commute costs, enabled subscriptions, and active installments. Income, expenses, and rates are assumed to stay unchanged during the forecast.
- Rates are assumed to remain unchanged. Taxes, fees, inflation, future income, new deposits, and withdrawals are not modeled.

## Technology

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- Local SQLite database using Node.js `node:sqlite`
- Browser cache for responsive UI and one-time migration
- Progressive Web App service worker and manifest
- Vitest, Testing Library, and Playwright regression coverage

## Project structure

```text
src/
  components/       Reusable controls and calculator cards
  hooks/            SQLite-backed local state hook
  server/           Local SQLite API and database access
  state/            Defaults and saved-data normalization
  types/            Commute, finance, and work-log data types
  utils/            Calculations, formatting, and backup validation
  views/            Home, Commute, and Finance pages
scripts/
  verify-calculations.mjs
public/
  lifecalc-logo.png
  og.png
run-lifecalc.bat
```

## Disclaimer

LifeCalc provides planning estimates only. It is not financial, tax, investment, or retirement advice. Confirm important decisions using current account terms and professional guidance where appropriate.

## Contributing and Security

- See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, verification commands, and pull request guidelines.
- See [SECURITY.md](SECURITY.md) for how to report security vulnerabilities privately.

## License

LifeCalc source code is licensed under the [MIT License](LICENSE).

Third-party logos, flags, driver photos, team marks, and game item icons referenced or bundled for display remain the property of their respective owners and are not covered by the MIT license.

