# Finance redesign — 11 October 2026

Implemented in the existing React application, preserving its dark and light themes, category colors, SQLite storage contract, account IDs, saved records and ordering. No dependencies were added.

## Account sorting — 15 October 2026

Both Compact Balances and Full Details now use pointer-based full-row sorting. The selected row follows mouse or touch movement while neighbouring accounts slide aside to preview its destination. Full Details sorts within each existing account category; Compact Balances can order all accounts together. Existing global move commands in the action menus remain available.

The preview transforms the existing account DOM without cloning controls or changing financial records. It accounts for variable heights, including expanded deposit forms. Only a completed drop writes the order through the existing storage callback; Escape, pointer cancellation and lost capture restore the original layout. Account IDs, balances, rates, purposes, placement dates, tenures, expanded state and calculations are preserved. Handles also support Up/Down and Home/End, restore focus after moves and announce the resulting position. Edge scrolling reveals hidden accounts and stops at list boundaries; neighbour transitions respect reduced motion.

Verified at 360, 390, 768, 1024 and 1440px, with cash, deposits, stocks and EPF. Coverage includes explicit save-on-drop, cancellation, reload, touch gestures, expanded rows, unchanged totals and record contents, short-screen autoscroll, and the existing Finance editing/conversion/undo/calculation checks. Run the browser checks with `playwright.finance.config.ts` and the existing Finance unit suite.

## Review and implementation

| Area | Finding | Result |
| --- | --- | --- |
| Full Details | Every account permanently expanded into a large form. | Compact expandable account summaries, inline balance/principal editing, Expand all and Collapse all. Newly added accounts open for editing. |
| Account management | Type badges mixed with conversion commands; repeated place labels and exposed secondary buttons. | Names lead each row. A keyboard-accessible menu handles conversions, global reordering and deletion. Drag sorting, purposes, last-account protection and deletion undo remain. Focus follows conversions into their destination category. |
| Categories | Large generic forms obscured each category’s purpose. | Flexible cash shows daily yield; FDs show principal, rate, maturity payout, daily accrual and status, with placement/tenure in details. Stocks show market value without assumed gains. EPF explicitly distinguishes retirement assets from liquidity. |
| Overview | Redundant totals and yield summaries; excluded EPF could display a misleading share. | Refined distribution legend, clear exclusion labels and removal of repeated bottom yield metrics. Portfolio balance, liquidity and yield stay visible in their existing primary summaries. |
| Growth | Stored placement dates were ignored. | Date-aware future accrual, a responsive growth chart with an accessible text description, wrapping period controls and disclosed assumptions. |
| Purchase planner | Inputs and results were separated by a long vertical layout. | Two columns above 900px of available panel width. Smaller screens stack, with a compact live summary above the form. Tenure controls and related fields are grouped; secondary calculations use labeled disclosures. |
| Results | Four equally weighted metrics; currency could wrap at its decimal point. | Monthly commitment and income burden lead, with runway and debt-free date visible. Monetary outputs use tabular numerals and stay on one line. The results grid adapts to its own width. |
| Simulations | Presets marked themselves active, and Goals ignored the tracking flag. | Draft edits stay in component state. Only Save as active commitment or Stop tracking writes the saved purchase. The currently tracked plan remains visible while another purchase is simulated. |

## Calculation review and corrections

- Dated FDs now use the stored placement date and a month-end-clamped maturity date, shared with the FD ladder. Future simple interest is the full contractual term interest multiplied by the fraction of placement-to-maturity days remaining within the forecast. Matured FDs add no new interest, and future placements do not accrue early. There is no automatic renewal.
- Forecast balances start with entered principal and add only future accrual. Previously accrued FD interest is excluded from the forecast; full principal plus contractual interest remains visible as the expected maturity payout. Redeemed deposits should be converted to flexible cash with their actual received balance. Undated legacy FDs retain the original simple-interest model and explicitly assume a term starting today.
- Scheduled opportunity cost now uses the same calendar due dates as the payoff schedule, including month-end clamping and start dates. Past payments are assumed reflected in current balances and do not lose additional interest in the future forecast.
- Strategy comparisons share one horizon, at least one year and long enough to include the final installment. Each strategy’s cost includes its purchase/payments plus its own interest forgone once. The net advantage is the difference between those costs. Separate figures show absolute interest forgone and the incremental interest difference.
- For past start dates, historical interest is excluded rather than reconstructed. Current cash holdings and unchanged rates are assumed; future income and changing rates are excluded. Future payment affordability is not guaranteed by this comparison.
- Runway impact now includes the upfront down payment. Explicitly tracked, unfinished plans feed Finance, Home and Goals burn-rate summaries; untracked simulations and paid-off plans do not. Goals uses remaining installments rather than restarting the original full term. Burn-rate runway remains an estimate at the planned monthly payment, rather than a month-by-month cash exhaustion simulation.
- New tracked plans persist an explicit local start date, preventing payoff dates from drifting after reload. Existing records and the legacy interpretation of an absent tracking flag remain compatible.
- The financing/fee rate remains a reference input, as in the original model. The quoted monthly payment determines scheduled financing cost; the UI now states this explicitly.

## Validation

- Full unit suite: **157 tests passed**, including 13 new finance regression tests for FD dates/accrual, maturity, legacy undated deposits, payment timing, shared comparison horizons, incremental interest, runway, EPF inclusion, inline editing, conversion/undo, simulation isolation and stable tracking dates.
- Finance and shared-layout browser suites: **25 tests passed, one touch drag test intentionally skipped**. Touch users retain keyboard-accessible action-menu sorting. The Finance suite was also rerun independently in desktop and mobile Chrome.
- Finance fixtures cover **360, 390, 480, 768, 900, 1024, 1100, 1280 and 1440px**, both themes, long names and large balances. Both collapsed and expanded accounts and expanded opportunity-cost disclosures are checked. Shared layout checks additionally cover 320px and other application routes.
- Browser interactions cover edits, conversions, keyboard focus and reordering, deletion/undo, persistence after reload, payment modes and plan types, quotes/discounts, schedules, EPF toggles, simulation isolation and explicit tracking. All storage endpoints use isolated synthetic records; personal saved financial records were not edited.
- Production TypeScript/Vite build and calculation verification script pass. Source lint passes with generated `outputs` and `work` excluded; the existing App effect-cleanup warning remains. The unfiltered lint command still encounters the pre-existing generated F1 fixture Hooks error.
- Finance-specific styles are scoped in `src/components/finance/finance.css` and reuse shared design tokens and input/menu components. Storage schemas and persistence code were not changed.

Screenshots are in `outputs/finance-1440.png`, `outputs/finance-390.png`, `outputs/purchase-1440.png` and `outputs/purchase-390.png`, using synthetic fixtures. Visual checks used Chrome and mobile Chrome emulation; physical devices, Safari and Firefox were not tested. Changes are local and have not been deployed.
