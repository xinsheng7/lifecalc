# Personal Finance Hub UI system

The hub uses a shared presentation layer. Calculators, storage keys, ledger posting,
commitment schedules and forecast values retain their existing implementations.

## Data first, editing on request (G6)

Pages display saved financial information. Add and Edit open a drawer, with a local
draft and explicit Save/Cancel. Opening or cancelling an editor does not create a
record. Search, filters, account inclusion, chart exploration and period selection
remain inline because they control the displayed data rather than enter records.

Applied entry points:

| Area | Default presentation | Editor |
| --- | --- | --- |
| Accounts | Grouped saved balances, yield and maturity details | Add/Edit account |
| Emergency runway | Cash cushion and saved monthly budget | Edit budget |
| Activity | Transactions and purchase history | Ledger setup, Record transaction, Add/Edit purchase record |
| Wishlist | Saved to-dos and shopping items | Add/Edit item |
| Bills & installments | Saved commitments and subscriptions | Existing Add/Edit drawers |
| Balance timeline | Forecast, rules and purchases | Existing rule/purchase drawers; Other planned purchase |
| Monthly snapshots | History and comparisons | Add/Edit snapshot |
| Advanced installment records | Saved records | Add/Edit installment record |
| Legacy purchase simulation | Entry button | Tracked purchase & simulation drawer; original explicit save actions remain |

The last editor uses Done rather than Cancel because its original independent
tracking actions persist explicitly. It is not presented as an unsaved draft form.

Monthly Breakdown also embeds the existing Bills & Installments workspace beneath
the monthly table. Its Installments / Subscriptions & bills tabs use the same
records, Add/Edit drawers, schedule actions and renewal tools as Planning. Changes
refresh the forecast through the existing storage subscriptions. The existing
include-subscriptions budget setting continues to control forecast deductions.

The forecast now defaults to this month so unpaid current-month salary is not
skipped. The Forecast starts control can switch to next month. Both modes retain
full monthly budget/interest estimates, not automatic remaining-day proration or
ledger reconciliation. Adjust current-month living expenses with a one-month
forecast rule if costs are already reflected in the starting balance. The forecast
does not infer salary receipt or post income into real accounts.

Emergency runway's Edit budget drawer includes a separate monthly household /
family contribution (家用). `runway.monthlyHouseholdContribution` is optional in
older records and backups and normalizes to zero. It adds to base living expenses
once in runway, forecasts, linked Goals essentials and the legacy purchase
scenario. Living-cost forecast rules replace only base living expenses; household
contributions and included subscriptions stay separate. If household costs are
already part of the entered base budget, leave the separate field at zero or
remove that portion from the base amount. Forecasting never posts an actual
household payment or changes account balances.

Regression coverage: `household-budget.test.ts` and `household-budget.spec.ts`
verify legacy defaults, expense composition, rules, backup validation, persistence,
Cancel, account immutability and measured responsive spacing/alignment.

Monthly budget also stores optional `runway.monthlyInvestment` (定投), defaulting
to zero for older data/backups. This is a planned monthly transfer out of forecast
liquid cash, not a living expense. Balance Timeline, monthly details, scenario
forecasts and purchase comparisons use it once per month as a separate investment
outflow; the budget/Overview cash-flow summaries include it. Living-cost overrides
do not replace it. Emergency burn rate and buffer targets exclude this discretionary
allocation. It does not create trades, reduce real accounts, increase investment
holdings, or assume investment returns. Enter zero to disable. Regression coverage:
`investment-budget.test.ts` and `investment-budget.spec.ts`.
Without tagged stock principal, the investment tooltip shows this month's
contribution and the cumulative projected principal through that month (inclusive),
starting at the forecast's first month. It excludes returns and unrecorded history.

Stocks/shares may be tagged **Recurring investment (定投)** in their account editor.
Tagged holdings store `investedCapital` separately from market-value `balance`.
Their recorded principal is summed as the capital baseline, independently of the
portfolio inclusion toggles. The single Monthly budget investment amount remains
shared; it is never multiplied by the number of tagged stocks.

The first saved tag initializes `runway.investmentCapitalAsOfMonth` to this month.
Monthly budget exposes that common **Capital recorded through** checkpoint. All
tagged principal must cover contributions through this month. Forecast cash is not
deducted again through the checkpoint; later months deduct the shared budget once.
Capital totals equal recorded principal plus planned contributions after the saved
checkpoint, including intervening months when the forecast start advances. They
are projected totals, not automatic trade records or market valuations. When
recording new actual capital, update tagged principal and the shared checkpoint
together. Account Buy/Sell workflows do not infer contributed principal.

The monthly investment column continues to show the month's cash outflow, with a
secondary capital total for tagged plans. Tooltip totals separate recorded and
planned capital; the month's expandable investment details list every tagged stock.
Tagging and editing principal never change cash, valuations or ledger transactions.
Regression coverage: `investment-capital.test.ts`, `investment-capital.spec.ts`.

Tagging a positive-value stock cannot silently save zero starting principal. The
editor offers an explicit “Use [market value] as starting capital” shortcut, or
the user may enter actual contributed capital. A genuinely unfunded plan can keep
zero only after confirming it explicitly. Market value is never an automatic
calculation fallback for missing principal.

Installment rows expose an Enabled/Disabled switch next to Edit and More, rather
than burying Close/Reopen in the menu. It retains the existing saved `done` state
and forecast inclusion behavior. Linked plans retain cancellation confirmation;
re-enabling reverses only an active cancellation, never a payment. Fully paid
tracked plans show Completed and keep the switch disabled; payment undo remains
an explicit separate workflow.

Monthly Breakdown month labels are keyboard-accessible dialog triggers. Clicking
the non-interactive part of a month row opens the same centered, read-only detail
card; individual value tooltips keep their own interaction. The dialog reads the
selected row and existing forecast breakdowns for salary/rules, interest, living
costs, household contribution, monthly subscription averages, unpaid installments,
planned purchases and balance reconciliation. It uses the shared native dialog
shell for focus restoration, Escape, backdrop dismissal and scroll locking, with
a scrollable body and compact top-right close action. Coverage:
`tests/e2e/timeline-month-dialog.spec.ts`.

The month detail card now follows a single reading order at all widths: closing
balance and net change → opening balance → income/interest versus total outflow →
Income Allocation → Income → Interest → Living expenses (including household
and subscriptions) → Installments → Planned purchases. Each section's total sits
on the same right-hand guideline. Categories default to compact, keyboard-expandable
summary rows. The header shows the month with “Monthly cash flow · Forecast”; the
forecast note scrolls with the content rather than occupying a fixed footer.
Subscription records, interest methodology,
schedule sources and reconciliation remain available in expandable details.
The composition bar shows net saved versus outflow for positive months, or income
coverage versus savings used/income shortfall for deficit months; zero cash flow
uses a neutral bar. Amounts and percentages share the bar's denominator (inflows
for a surplus, total outflows for a deficit), with an explicit deficit explanation.
These are presentation-only aggregates of the existing month
row. No forecast values are offset or recalculated by the visual redesign.

## Shared implementation

Balance timeline's **Compare purchase** action opens an isolated comparison drawer
for two to four price/payment options. Load a wishlist item or enter a new item;
prices include all quoted fees. Full-payment and installment options use the
existing cent-allocation schedule and shared forecast. The common endpoint covers
all payments (at least 12 months). Results distinguish extra quoted cost, interest
forgone, cash minimum and endpoint balance. A loaded wishlist item is replaced in
the comparison only, preventing duplicate deductions. No comparison edits persist
or change saved selections, commitments or accounts. Tests:
`purchase-comparison.test.ts` and `purchase-comparison.spec.ts`.

The comparison header leads with the item name and first-payment month. Inline
prices remain visible; terms, custom duration, common item/month settings and
payment schedules expand on demand. Equal-height option cards precede a compact
forecast verdict, followed by one metric-by-option table. Two-option tables stay
compact on mobile; three/four-option tables reflow each metric into labelled value
pairs. All values and best-outcome rankings use the original comparison utility.

- `src/components/common/ui-system.css`: spacing/control tokens, four button
  variants, icon actions, checkbox, focus states and drawer layout.
- `src/components/common/AppDrawer.tsx`: native modal dialog, scroll lock, Escape,
  backdrop dismissal, focus restoration, independent body scroll and fixed footer.
- `src/components/finance/finance-system.css`: bridges existing finance components
  to shared tokens, preserving their data and interactions.
- `DrawerActions`: Cancel on the left, primary Save on the right. Busy saves disable
  repeat actions and dismissal. Errors stay visible in the editor.
- Existing native finance drawers use the same dimensions, typography and gutters.

## Presentation rules (G1–G18)

| Rules | Standard |
| --- | --- |
| G1–G2 | Top-level cards: 24px desktop / 20px mobile. Nested sections use spacing rather than additional card chrome. |
| G3, G9–G10 | Page 24px, section 18px, subsection 14px; title → concise description → content → footer. Advanced explanations remain expandable. |
| G4 | Mint signals primary actions, selection and positive values. Neutral text and surfaces carry ordinary content. Existing category colors remain meaningful. |
| G5, G7 | Primary, Secondary, Ghost and Danger. Repeated Edit/Delete actions use Lucide icon buttons with accessible names. Destructive operations retain confirmation or existing Undo/reversal behavior. |
| G6, G8, G16 | Record forms open on demand; drawer width 440px maximum, full-width on narrow screens; 20px matching horizontal gutters; scrollable body and separate footer. |
| G11, G17 | Ordinary finance lists target 56–72px; longer names/schedule details may grow. Empty states remain concise. |
| G12 | Display currency through existing currency formatters: RM, grouping separators and two decimals. Do not round stored financial data for presentation. |
| G13–G15 | Lucide 16–20px; consistent custom checkbox; visible keyboard focus and hover states; forced-colors checkbox fallback. |
| G18 | Account details use a responsive list on narrow screens. Timeline monthly breakdown retains table semantics/data and renders labelled month cards below 640px. |

Do not fix overflow by hiding financial information. Keep advanced workflows,
tooltips, filters, keyboard reordering and explicit actual-money confirmation.

## Verification

`tests/e2e/finance-ui-system.spec.ts` covers 360/390/768/1024/1440px, data-first
sections, drawer width, equal gutters, measured footer text centering (≤1px),
Cancel/Save ordering, focus restoration, Escape, cancel-safe edits, persistence and
mobile timeline rendering. Additional editor regressions cover bills, planned
purchases and forecast rules. Browser tests use isolated mock storage, never the
user's saved database. Screenshots are written under `outputs/finance-system-*`.

Before future UI changes, follow the full browser alignment and screenshot
checklist in `LifeCalc_UI_UX_Design_Guidelines.md`.

## Growth projection: continued work

Growth forecast retains Assets only and adds Keep working with 10/20/30/40/50-year
horizons. Include all assets starts with every Finance holding, independently of
the Overview inclusion filters; switching it off uses the current selected accounts.
The saved projection-period preference supports these horizons and backup restore.

The continued-work scenario starts next month and uses saved take-home income,
Finance living/household costs, included subscriptions, finite unpaid commitments,
and dated purchases through the shared monthly forecast. Future salary/expense
rules are intentionally excluded to model the same salary and base budget.
Commuting costs must be included in the saved Finance budget when applicable.
Monthly investment outflows are added back as future asset principal once; existing
recorded stock principal is never added on top of its starting market value.

Cash uses the shared weighted-rate forecast; dated FDs stop earning at maturity;
existing EPF uses its entered dividend assumption. Stock values and future
investment principal have no assumed return. No future EPF contributions,
retirement cutoff, inflation or extra tax calculation are inferred. Pay raises
and bonuses apply only when explicitly configured.
Negative cash remains a visible funding gap, deducted from projected assets rather
than silently covered by selling other holdings. Projection modes never post
salary, investment trades or other transactions into saved accounts.

Regression coverage: `working-assets-projection.test.ts` verifies arithmetic,
transfers, maturity, EPF, deficits, schedules and backup horizons;
`growth-working.spec.ts` verifies toggles, all decade totals, unchanged balances,
keyboard controls, measured alignment and light/dark screenshots at five widths.

Both projection modes share a chart with MYR amount labels and time labels.
Keep working opens a separate Scenario settings dialog for starting employment,
take-home pay, annual adjustments, bonus months and payout month, spending and
investment assumptions, and dated salary, bonus, stop-work or resume-work changes.
Bonuses use the payout month's salary and are paid only while employed; they are
not prorated for partial employment years. Salary changes and resuming work restart
the annual adjustment clock. Saved Timeline rules remain excluded to avoid counting
changes twice.

Apply validates the draft; Cancel and Escape discard it. Custom scenarios survive
switching projection tabs but are temporary and do not change saved Finance data.
Use saved values restores the saved assumptions after Apply. Scenario unit and
browser tests cover employment breaks, raises, bonus timing, validation, draft
safety, unchanged saved records, responsive dialog layout and focus restoration.
