<p align="center">
  <img src="public/lifecalc-logo.png" alt="LifeCalc logo" width="112" />
</p>

<h1 align="center">LifeCalc</h1>

<p align="center">
  Everyday trade-offs, made clear.
</p>

![LifeCalc preview](public/og.png)

LifeCalc is a private, local-first dashboard for comparing commute routes, understanding how cash grows across different accounts, and keeping a simple work-version history. Its Home page keeps the useful parts visible without filling the screen with charts. LifeCalc uses Malaysian Ringgit (RM/MYR), updates calculations as you type, and saves your entries in the browser on your current device.

## Features

### Home dashboard

- See six practical numbers at a glance: liquid cash, daily earnings, weighted yield, monthly commute cost, commute time, and the value of the faster route.
- Keep EPF separate from the liquid-cash summary.
- Try a temporary purchase amount or fuel price without changing either detailed calculator.
- Jump directly into Finance or Commute when a number needs attention.
- Switch between light and dark mode; LifeCalc remembers the theme on this device.

### Commute calculator

- Compare two routes by distance, travel time, fuel consumption, tolls, and parking.
- See fuel used, fuel cost, and total one-way cash cost for each route.
- Identify the faster route and the cost of each hour saved.
- Estimate monthly time and cost differences from office days and trips per day.

### Finance calculator

- Track multiple named cash locations, each with its own balance and annual rate.
- Mark any holding as a fixed deposit and enter its actual whole-month tenure, including terms such as 3, 6, 9, or 10 months.
- Drag holdings to arrange them in your preferred order.
- View combined daily and monthly equivalents plus term-aware earnings over the next 12 months.
- Project flexible holdings with daily compounding and FDs with simple interest up to their maturity date.
- Record EPF separately and include or exclude it from tracked totals and projections while keeping it unavailable for purchases.
- Compare paying for a purchase in full or through installments.
- Estimate interest forgone and the opportunity-adjusted cash impact over one, three, and five years.

### Work log

- Record each version of your work with its release date and optional notes.
- See the newest releases first, then edit or delete any saved entry.
- Keep the version history private to the current browser and include it in LifeCalc backups.

### Backup and restore

- Export Commute, Finance, and Work Log together as `lifecalc-backup-YYYY-MM-DD.json`.
- Import a valid LifeCalc JSON backup after confirming that it should replace the current records.
- Reset only LifeCalc's three saved records after confirmation.
- Keep backup files entirely local—there is no upload or backend.
- Limit each backup to 5 MB so files can be checked safely in the browser.

## Run on Windows

Install [Node.js](https://nodejs.org/) `22.13.0` or newer, then double-click:

```text
run-lifecalc.bat
```

The launcher installs dependencies on the first run, starts LifeCalc at [http://localhost:3000](http://localhost:3000), and opens it in your browser. Keep the terminal window open while using the app. Press `Ctrl+C` in that window to stop it.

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

## Privacy and saved data

LifeCalc has no account, backend, database, analytics service, or external financial connection. Commute, finance, and work-log records are stored in browser `localStorage` under:

- `lifecalc.commute`
- `lifecalc.finance`
- `lifecalc.workLog`

The device-only light/dark preference is stored separately as `lifecalc.theme`. Backups contain the two calculator records and the work log, not the theme preference. Older schema-v1 and schema-v2 backups still import safely; schema-v1 imports leave any existing work log unchanged.

The data is specific to the browser profile and site address where it was entered. For example, localhost and a separately hosted copy do not share records. Clearing browser site data removes it, and it is not automatically synchronized elsewhere. Use **Home → Export data** to create a portable backup before clearing site data or moving browsers, then use **Import data** to restore it. The JSON backup is not encrypted, so store it somewhere private.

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
- Installment estimates treat the down payment as due today and monthly payments as due every 30 days. Only the immediate payment is checked against the current included balance; future income and full-plan affordability are not modeled.
- Rates are assumed to remain unchanged. Taxes, fees, inflation, future income, new deposits, and withdrawals are not modeled.

## Technology

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- Browser `localStorage`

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
