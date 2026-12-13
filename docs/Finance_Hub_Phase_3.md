# Finance Hub — Phase 3 connected financial workflows

## Where to use it

Enable the Phase 2 ledger in Activity first. Phase 3 then becomes available through the existing pages and the new **Planning → Payments & linked workflows** hub.

| Workflow | Entry points | Confirmed result |
| --- | --- | --- |
| Shopping purchase | Shopping checkbox, Buy / installments, workflow hub | One bought shopping/history record; full-payment expense or one linked installment plan |
| Installment payment | Saved commitments, linked purchase history, workflow hub | One expense; remaining installment amount and purchase status update together |
| Tracked purchase calculator | Record tracked installment; workflow hub | Payments reuse the saved calculator schedule, with no duplicate commitment |
| Subscription payment | Subscription row, workflow hub | One expense; partial-cycle progress or one renewal-date advance |
| FD placement | Accounts → Place fixed deposit; workflow hub | Cash-to-FD transfer, placement date, rate and tenure saved together |
| FD maturity | FD account, FD ladder, workflow hub | Principal transfer to cash plus a separate actual-interest income entry |
| Investment buy/sell | Stock account, Accounts actions, workflow hub | Paired cash/valuation movements using the amounts reviewed by the user |
| Cancel remaining installments | Saved commitments, workflow hub | Future schedule closes; recorded payments and balances remain unchanged |
| Undo linked operation | Activity entry or workflow history | Grouped ledger reversals and related source-record changes restored atomically |

The review dialog shows before/after balances and affected records before saving. Installment details include the first and final payment dates and amounts. Escape/Cancel changes nothing. Once saved, the normal storage status distinguishes persisted and pending changes.

## Purchases and payment schedules

For a new shopping purchase, choose full payment, installments, or record only. Full payment deducts the confirmed price once. Installments deduct only an explicitly confirmed down payment and create one commitment linked to the original shopping item. Record only preserves the ability to mark a purchase without deducting balances.

Bought shopping items continue to appear in the existing Purchase history view; no duplicate history row is created. The new linked plan supplies the later payment actions. The purchase becomes Paid only when the entire linked schedule is settled.

Installment schedules use integer cents. Regular payments use the floor of the equal split and the final payment includes the exact remainder. Monthly dates retain the original day where possible, clamping February and shorter months without later drifting away from the anchor day.

Individual installments accept partial payments, reject overpayment and preserve remaining amounts. First payment of a legacy list commitment creates an exact schedule from its saved total and term, visible for review before saving. Existing estimates/calculators are preserved.

The existing purchase calculator remains a single tracked plan. Its confirmed payments use a stable plan ID and its existing payoff dates; no second list commitment is created. A saved start date is required. Dates before the ledger cutover are not automatically replayed as payments. Completing the remaining tracked schedule stops its active commitment; undo restores the prior tracked state. Replacing its terms starts a new payment identity and retains old payment history.

List and tracked-plan payments already confirmed for a future month are removed from those scheduled amounts in Balance timeline and the list outlook, avoiding a second subtraction from the current balance. Broader goal forecasting, subscription cash-date modeling and financial intelligence remain Phase 4 work; existing budget-based calculators retain their assumptions.

## Subscriptions and cancellation

A subscription payment refers to one due date. Partial payments retain that date; full payment advances it exactly once. If the subscription had no saved due date, the first payment persists the explicitly chosen billing date. Monthly/yearly advancement retains a billing-day anchor, including month-end and leap-year behavior.

Recording an outstanding invoice for a paused subscription leaves it paused. It does not restart the service or create future automatic deductions. Existing pause/resume, subscription editing, calendar exports and reminder controls remain accessible.

Changing the price or due date while a cycle has a partial payment requires finishing or undoing that cycle first. The existing editor displays a validation message rather than silently orphaning its receipts.

Cancelling an installment schedule removes its future planned payments without refunding cash or representing the debt as paid. Existing receipts remain in Activity. An actual refund is still recorded explicitly through Activity; Undo is for reversing the app's linked record, not an instruction to a bank or merchant.

## Investments

FD placement uses a new account or an empty existing FD account. It registers a zero ledger opening, transfers the principal, and saves the selected placement date, annual rate and tenure. An already-funded term deposit cannot silently be combined with a new placement.

Maturity requires the saved maturity date to have been reached when placement dates are known. Principal and interest are separate entries saved as one operation. Interest starts with an estimate from the existing calculator, but the user confirms the amount actually credited. There is no automatic FD renewal.

Investment buys and sells are value-based because the existing account model tracks market value rather than share lots. Users confirm cash cost/proceeds and tracked value added/released separately, including the effect of fees if applicable. The app does not infer tax, cost basis or realized profit. These movements are excluded from income/expense cash-flow totals; FD interest remains income.

## Atomicity, integrity and undo

A linked action has one stable operation ID. Related finance and list changes are written in one existing SQLite batch/outbox entry under the shared finance-edit lock. Retrying a committed operation is a no-op. A lost acknowledgement retries the entire operation, not a second debit.

Ordinary list writes use the same lock. Confirmations check the latest source snapshot; a changed source requires another review. Ledger balances, operation associations and installment receipt totals are validated before workflow saves and on backup import.

`FinanceState.workflows` stores versioned operation history, grouped ledger entry IDs and before/after record snapshots. Ledger entries carry `workflowId`. Existing finance/list keys and financial calculations remain compatible. Optional schedule/payment fields extend existing list commitments; the saved calculator uses an optional `ledgerPlanId`.

Workflow history is append-only. A linked ledger entry cannot be individually reversed through the generic transaction action; Undo linked operation handles the whole group and its source fields. Undo newer dependent operations first. Unrelated source edits, such as renaming a purchased item, are preserved. Conflicting edits to affected fields require reconciliation before undo.

A newly created FD can be removed by undo only if its reversed balance is zero. Additional funds or valuations cannot silently disappear. Removed accounts retain their ledger identity/history. Source-record deletion never refunds cash or erases ledger history.

Financial fields of a linked installment plan/purchase cannot be silently overwritten in ordinary editors. Use the linked actions, or cancel the future schedule and create a replacement plan. Names remain editable. Legacy unlinked records retain their existing controls.

## Compatibility and recovery

Backup schema **15** includes workflow history, exact schedules, billing anchors and calculator payment identities. Schemas 1–14 remain supported. Imports reject broken workflow/ledger links and mismatched installment progress. Existing Phase 2 finance checkpoints remain available, but activation cannot be undone through a finance-only shortcut once linked operations exist. Use grouped undo or a complete validated app backup.

No live records are migrated or retroactively charged when this code loads. The ledger must be enabled, and each financial operation requires review and confirmation. Legacy purchase records are not inferred into paid transactions. Standalone to-dos, shopping flags without an enabled ledger, account editors and all advanced planning tools remain available.

The normal Home export/import path remains the complete app backup route. Finance-only recovery downloads are not advertised as complete app backups. Existing backup/request size limits remain in place.

## Verification commands

- `npm exec vitest -- run --maxWorkers=4`
- `npm exec playwright -- test --config playwright.finance-acceptance.config.ts`
- `npm run build`
- Targeted ESLint for the touched finance/state/view/test files.

The combined browser suite covers Phases 1–3 on desktop and mobile Chrome. Real persistence tests use a unique temporary SQLite database and assert its test-only path before writing. No user database is modified by verification. Checks include 360, 390, 768, 1024 and 1440 CSS px, long names, review/cancel behavior, partial payments, grouped undo, subscription renewal, FD placement/maturity, stock movements, source synchronization, reloads and existing backup restore. Screenshots are in `outputs/workflow-*.png`.

Final acceptance: 430 unit tests across 54 files passed with four workers. All 18 combined Phase 1–3 desktop/mobile browser cases passed. Production build and targeted ESLint passed. Existing unrelated workspace changes were preserved; live user data was not used for test writes. The build retains its existing bundle-size warning.
