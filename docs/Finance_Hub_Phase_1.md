# Finance Hub — Phase 1 feature inventory

The finance workspace has four primary sections. Existing storage keys and financial calculators are reused. No transaction ledger, automatic deductions, balance synchronization, or data migrations are introduced.

| Preserved feature | New location |
| --- | --- |
| Tracked assets, liquid balance, estimated runway, budgeted cash flow | Overview |
| Recent recorded purchases and recurring payment summaries | Overview |
| Daily/monthly/12-month yield and blended rate | Overview → Yield insights; Accounts → Estimated account yield |
| Monthly snapshots, comparisons, balance history, snapshot CRUD and undo | Overview → Monthly snapshots & balance history |
| Flexible cash and e-wallet accounts, rates, balances, purpose tags | Accounts → Flexible & Liquid Cash |
| FD placement dates, tenures, interest and maturity details | Accounts → Fixed Deposits |
| Stock/share market valuations | Accounts → Stocks / Shares |
| EPF and portfolio inclusion controls | Accounts → EPF / inclusion options |
| Allocation chart, compact editing, grouped details, expand/collapse, convert, reorder, delete and undo | Accounts → existing holdings interface |
| Recorded purchases, bought shopping items, search, period filter, sorting, status, edit and delete | Activity |
| To-dos, shopping/wishlist, optional prices, complete/reopen, edit/delete | Planning → Wishlist & shopping |
| Commitment entry, schedules, goal installments, close/reopen and editing | Planning → Installments |
| Subscription presets, categories, billing cycles, pause/resume, opportunity cost, work time, renewals, calendar export and browser alerts | Planning → Subscriptions & bills |
| Savings goal types, forecasts, allocations, contribution and installment tools | Planning → Savings goals (also retains standalone Goals) |
| Monthly income, expenses, subscription inclusion, runway target and goal buckets | Planning → Emergency runway |
| Future balance chart, planned purchases, monthly breakdown and assumptions | Planning → Balance timeline |
| Projection periods and interest forecast | Planning → Growth forecast |
| FD maturity ladder and account jump | Planning → FD ladder |
| Shopping selection and installment comparisons | Planning → Purchase scenarios |
| Existing cash/installment calculator, financing options, opportunity cost, payoff schedule, track/stop purchase | Planning → Purchase calculator |
| Common entry points, using original forms | Persistent + Add New |
| Global backup/restore, storage feedback, theme and other LifeCalc modules | Existing global controls, unchanged |

Legacy `/finance/cash`, `/finance/runway`, `/finance/timeline`, `/finance/lists`, `/finance/subscriptions`, and `/finance/snapshots` links remain supported. Four primary URLs are `/finance/overview`, `/finance/accounts`, `/finance/activity`, and `/finance/planning`.

Activity deliberately describes the records available today. There is no historical income/expense/transfer ledger in the current model. Monthly income and expenses remain budget settings, reachable from Activity and Quick Add; forecasts remain in Planning. Adding payment transactions belongs to Phase 2.

## Duplicate entry flows found

- A shopping price can be re-entered in purchase history, a list commitment, the purchase calculator, and timeline planned purchases. Bought shopping items already appear in history; creating another history item can duplicate the purchase.
- List commitments, the single tracked finance purchase, and goal installments have separate amount, term and start date inputs. They can describe the same obligation without a shared identity.
- Subscriptions coexist with manually configured base expenses. The inclusion switch is preserved, but manually entering the same cost in both places can count it twice.
- Goals and runway share saved monthly income already; no second income source should be introduced.
- Goals allocation, account goal tags and goal target planning represent related intentions without a unified allocation ledger.
- Balances and monthly snapshots are manually managed. A purchase record does not deduct money; a subscription renewal does not debit an account.
- A planned timeline purchase can represent a shopping item or financed purchase independently. Scenarios must remain distinct from confirmed operations.

# Separate Phase 2 proposal — ledger and synchronization

1. Inventory and lock existing calculation behavior with regression fixtures. Back up all storage collections; define a versioned, reversible migration and preview its impact before enabling it.
2. Define accounts with stable IDs and a ledger of income, expense, transfer, adjustment and reversal entries. Represent money with explicit currency/precision; retain timestamps, provenance, operation ID and source links. Transfers use paired legs and conserve value.
3. Define an opening-balance cutover per account. Existing balances become opening snapshots, not inferred historical transactions. Preserve legacy purchases and uncertain dates without assuming payment occurred.
4. Add a reviewable transaction form that selects account, date and operation. Derive actual balances from opening balance plus confirmed ledger entries. Enforce atomic writes, idempotency and safe retries; use reversals for corrections.
5. Link shopping purchases, commitments and subscriptions to shared operation IDs. Offer an explicit confirmation step to create a transaction or payment schedule from a plan. Preview linked changes, prevent duplicates and support undo/reversal. Scheduled payments never count as actual until confirmed.
6. Keep scenario inputs separate. Forecasts read actual opening balances and future scheduled payments with source labels, avoiding duplicates across subscriptions, commitments, goal installments and planned purchases.
7. Add reconciliation, migration validation and restore exercises. Test transfers, installments, renewals, cancellation/refund, FD placement/maturity, stock buys/sells, partial payments and interrupted writes. Compare pre/post-migration balances exactly.
8. Roll out behind an opt-in boundary with a reconciliation report. Keep legacy records available during transition. Implement automation only after account reconciliation and explicit workflow approval.

Phase 2 acceptance: recording a confirmed RM800 purchase against a selected account creates one ledger expense and one linked activity record, updates its derived balance once, and leaves unrelated plans unchanged. Repeating the same request cannot debit twice.

## Verification

- Targeted finance, timeline and list unit suites: 27 tests passed.
- Finance Hub browser acceptance: desktop and mobile Chrome, four primary sections, all ten planning tools, legacy routes, Quick Add keyboard close/focus restoration, and purchase entry without account deduction.
- Layout checks at 360, 390, 768, 1024 and 1440 CSS px with a long account name and RM123,456,789.12 balance; screenshot evidence in `outputs/finance-hub-*.png`.
- Build and targeted ESLint checks passed. Build retains its existing large-bundle warning.
- `npm run test:calculations` fails at `scripts/verify-calculations.mjs:207`: it expects the included holdings array to retain object identity. The existing `getIncludedHoldings` implementation returns a filtered array. This Phase 1 change does not modify that calculator or assertion.
- Browser tests use isolated mocked storage; no live user records are edited by verification. Tests establish layout and form behavior, not a migration or ledger implementation.
