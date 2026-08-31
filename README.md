<p align="center">
  <img src="public/lifecalc-logo.svg" alt="LifeCalc logo" width="112" />
</p>

<h1 align="center">LifeCalc</h1>

<p align="center">
  Everyday trade-offs, made clear.
</p>

![LifeCalc preview](public/og.png)

LifeCalc is a private, local-first dashboard for comparing commute routes, understanding how cash grows across different accounts, planning goals and travel, monitoring renewals, and keeping a simple work-version history. Its Home page keeps the useful parts visible without filling the screen with charts. LifeCalc uses Malaysian Ringgit (RM/MYR), updates calculations as you type, and saves your entries in the browser on your current device.

## Features

### Home dashboard

- See six practical numbers at a glance: liquid cash, daily earnings, weighted yield, monthly commute cost, commute time, and the value of the faster route.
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

Organized into three dedicated, synergistic tabs:

#### 1. Cash & Yield
- Track multiple named cash locations with custom balances and annual interest rates.
- Earmark holdings by purpose with **Goal Tags** (*Emergency Cushion*, *Sinking Fund*, *Investments*, *General Cash*).
- Mark any holding as a fixed deposit with its actual whole-month tenure (e.g., 3, 6, 9, 10, 12 months) and placement date.
- View a pure CSS **Portfolio Allocation Breakdown** bar across flexible cash, fixed deposits, and EPF.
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

### Renewal actions

- Surface annual renewals due or overdue within 30 days on Home.
- Export one renewal or the full renewal list as an `.ics` calendar file.
- Mark an annual commitment renewed and safely advance its date by one year.
- Enable optional browser alerts where supported.

### Shortcuts & Mobile Ergonomics

- Fast keyboard navigation: `1`–`6` or `H`/`C`/`F`/`V`/`G`/`W` to jump between workspaces, and `T` to toggle light/dark theme.
- Responsive mobile bottom navigation bar supporting all 6 workspaces.

### Backup and restore

- Export Commute, Finance, Travel, Goals, named scenarios, and Work Log together as `lifecalc-backup-YYYY-MM-DD.json` (Schema Version 7).
- Import valid LifeCalc JSON backups (supporting v1 through v7) after confirmation, migrating older single-scenario records automatically.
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

## Privacy and saved data

LifeCalc has no account, backend, database, analytics service, or external financial connection. Commute, finance, and work-log records are stored in browser `localStorage` under:

- `lifecalc.commute`
- `lifecalc.finance`
- `lifecalc.travel`
- `lifecalc.goals`
- `lifecalc.workLog`
- `lifecalc.commuteScenarios`
- `lifecalc.travelScenarios`

The device-only light/dark preference and cached reference rates are stored separately. Backups contain calculator records, the goal plan, named scenarios, and the work log, but not the theme or rate cache. Older schema-v1 through schema-v6 backups still import safely; imports preserve any Goals data when the older backup does not contain it.

The data is specific to the browser profile and site address where it was entered. For example, localhost and a separately hosted copy do not share records. Clearing browser site data removes it, and it is not automatically synchronized elsewhere. Use **Home → Export data** to create a portable backup before clearing site data or moving browsers, then use **Import data** to restore it. The JSON backup is not encrypted, so store it somewhere private. Refreshing an exchange rate sends only the selected currency code to the Frankfurter reference-rate service; balances, budgets, and other LifeCalc data are never sent.

If browser storage is unavailable, LifeCalc can keep changes in memory only until the page is reloaded. Export still captures the values active in that session.

## Calculation assumptions

- Commute cost is fuel cost plus toll and parking for one entered route trip.
- Route values are treated as one-way trips; use two trips per day for a return commute.
- Monthly commute impact multiplies the route difference by office days and trips per day. Maintenance, depreciation, insurance, and changing traffic are not modeled.
- Flexible-cash and EPF summary earnings use daily and monthly equivalents at the entered annual rate; their growth projections compound daily.
- Fixed-deposit interest is estimated as `principal × annual rate × tenure months ÷ 12`. Projection buttons use their stated whole-month period, assume the term starts today, and stop growth at maturity without automatic renewal.
- The next-12-month figure compounds flexible holdings daily and includes each FD only through its stated maturity. Rates are still entered as `% p.a.` even when the FD term is shorter than a year.
- FDs remain part of tracked balances and earning projections, but are excluded from cash available now and purchase-funding calculations while locked.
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
- Browser `localStorage`
- Progressive Web App service worker and manifest
- Vitest, Testing Library, and Playwright regression coverage

## Project structure

```text
src/
  components/       Reusable controls and calculator cards
  hooks/            Local browser-storage hook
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
