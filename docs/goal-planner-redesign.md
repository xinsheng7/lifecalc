# Goal Planner redesign

The planner retains its saved goal schema, four presets, Finance/Travel/Commute sources, shared Save Status and Quick Add, and SQLite storage path. No dependencies or automatic allocation rules were added.

## Review findings and changes

| Finding | Result |
| --- | --- |
| Introductory copy displaced the planner | Compact header identifies the current goal, target and status. |
| Funding, future surplus and monthly affordability were conflated | Funding card separates target, allocated savings, remaining requirement and projected balance. A distinct cash flow message explains affordability, including when a funded goal has a future deficit. |
| Saved amount could be mistaken for all liquid cash | `startingAmount` remains a manual goal allocation. Finance liquid cash is a reference with an explicit replace action. Nothing is added automatically or reserved in Finance. |
| Module links appeared to imply continuous synchronization | Presets copy amounts; source notes show whether the stored amount matches the current module or differs as a manual override. Refresh is explicit. No saved value is silently replaced. |
| Form mixed targets, capacity and desired deposits | Three fieldsets organize Goal Details, Financial Capacity and Savings Strategy. Affordable capacity and the forecast's capped deposit are distinct. “Use affordable amount” changes only planned monthly savings. |
| “Start” already contained the first deposit | Forecast starts with today's allocated amount and then shows 12 calculated monthly period ends. A selector, exact start/deposit/end values and expandable table support touch, keyboard and assistive technology. |
| Target-date rounding could include deposits after the deadline | Target projections now count only monthly deposit dates on or before the target, including clamped month ends. |
| Installment count assumed all remaining payments began immediately | Goal forecasts consume Finance's actual remaining due dates. Future payments wait until their period; capacity is released after the final payment. Legacy month-count calculator callers remain supported. |
| Route comparisons could repeat identical finish dates | Comparisons show monthly/yearly commute savings, capacity change and the calculated 12-month goal balance difference. Completion dates appear as a before/after comparison only when different and the goal is unfunded. |
| Viewport breakpoints ignored sidebar width | The planner uses two columns at 900px of available content width. Below that, the order is funding status, settings, forecast, commute. Form fields adapt to their own card width. |

## Calculation contract

- Today's goal balance is `startingAmount`, never `startingAmount + liquidCash`.
- Affordable capacity is income less essentials, included subscriptions, selected commute and scheduled installments for that monthly period; it may be negative.
- A forecast deposit is `max(0, min(plannedMonthlyContribution, capacity))`.
- Deposits occur on monthly anniversaries, clamped to the final calendar day when necessary. The first deposit is one month after today.
- Actual installments are charged in intervals `(previous period end, current period end]`; the first interval also includes payments due today. Each due payment is counted once.
- The savings forecast excludes interest and withdrawals. A cash flow deficit is disclosed and prevents deposits; it does not subtract from allocated savings. This preserves the existing savings model rather than presenting it as a forecast of all liquid assets.
- A past target date has no historical reconstruction: the UI shows today's allocation and starts future forecasts today. A goal funded today is not claimed to have been funded at the previous deadline.
- Annual route cost differences assume 12 months of the same commute. They are not automatically added to goal deposits when the desired plan already caps those deposits.

## Validation

Regression tests cover funded and partially funded goals, past/current/imminent targets, month ends, negative capacity, plans above and below capacity, expiring and future installments, period-boundary payments, unchanged route completion, module presets and manual refresh, allocation copying, accessible forecast details, and saved settings.

Browser coverage checks dark/light themes at 320–1440px, desktop column retention, narrow-screen section order, large monetary amounts, expanded monthly values, date/amount alignment, keyboard selection, and save/reload behavior. Browser fixtures use isolated storage rather than personal records.

Completed validation: 172 unit tests passed; the Goal Planner, existing LifeCalc, Finance, Travel and layout browser suites had 52 passes and two expected platform-specific skips; calculation checks and the production build passed. Lint passes for changed files. Full-project lint remains affected by a pre-existing hooks-rule error in the generated `outputs/f1-built-files.fixture.ts` and an existing App effect-cleanup warning.
