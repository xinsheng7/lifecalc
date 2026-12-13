# Finance Hub — Phase 2 transaction ledger

## Available workflow

Open Finance → Activity → Preview opening balances → Enable transactions. The preview lists every tracked account and its opening amount. Choose a date only when the displayed balances represent the accounts on that date. Do not re-enter payments already included in those balances.

Activation is opt-in. Simply visiting the app does not migrate or deduct anything. Existing cash, FD, stock and EPF balances are retained as opening amounts. Existing purchase records, commitments, subscription schedules and forecasts are not converted into past payments.

Once enabled:

- Record a confirmed expense, income, transfer or refund through Activity or + Add New.
- Select a flexible cash account or e-wallet, description, amount and actual payment date. The date must fall between the opening date and today.
- A transfer records equal and opposite movements between two different cash accounts. It does not change total assets.
- Each operation creates one ledger record and updates the affected saved balance(s) in the same atomic finance write. Existing dashboards, goals and forecasts read those updated balances through the existing shared storage hook.
- Reverse a transaction to record its exact opposite movements. The original remains visible and is marked Reversed. Correct an amount or account by reversing the original and entering the corrected transaction.
- Search and filter by account (including archived accounts), type, date range and description. Optionally hide reversed entries.
- Existing purchase history remains accessible. Its Record payment action prefills a new expense and links it to the source record after explicit confirmation. The app prevents a second active payment for the same source record. It does not alter the legacy price or payment status automatically.
- Manual balance edits remain available in Accounts and create audit adjustments. Adjustments can also update FD, stock and EPF balances or valuations. These movements are excluded from income/expense cash flow.
- Removing an account from the holdings view retains its opening balance and ledger history as an archived account. Existing delete/undo and account ordering are preserved.

Overview shows confirmed monthly income, expenses less refunds, and recent ledger activity separately from budgeted cash flow and projected runway. Reversals net against the original transaction type in the month of reversal. Transfers and balance adjustments are excluded from monthly income/expense totals. Actual totals cover only recorded activity since the opening date.

## Data and persistence

`FinanceState.ledger` is optional. Existing finance states remain valid without it. The version 1 MYR ledger contains opening balances, an immutable finance checkpoint, archived account identities, and append-only entries with integer-cent account movements. Account IDs are the existing holding IDs.

Each draft has a stable operation ID. Repeating an identical operation is a no-op; reusing the ID with different details is rejected. Repeating a reversal is a no-op. Paired transfers, zero amounts, invalid dates, subcent amounts, insufficient funds, duplicate source links and malformed ledgers are validated before saving.

Current account balances are materialized from opening cents plus ledger movements so the existing calculation functions and data consumers remain compatible. Before ordinary finance edits are persisted, the shared storage hook reconciles the ledger and converts manual balance changes into adjustments. Opening balances and recorded entries cannot be overwritten through those editors.

Finance edits use a browser lock when available. SQLite uses the existing journal, atomic batch writes, expected-value conflict checks and idempotent acknowledgement handling. An interrupted save retains the whole finance record for retry. Concurrent conflicts retain the pending data and surface the existing storage notice; they do not silently overwrite the database.

Only confirmed cash transactions are supported. There are no negative balances, overdrafts, multi-currency postings, stock trade lots or automatic scheduled payments in this phase. Restricted investments use balance/valuation adjustments until their dedicated transaction workflows are introduced.

## Recovery and backup

Activation retains a pre-ledger finance checkpoint inside the ledger. Download it from the preview or reconciliation details. Until any transaction or balance adjustment exists, Undo activation restores that finance checkpoint after confirmation.

The checkpoint download is finance-only, not a complete LifeCalc backup. Use Home → Backup & restore → Export data for the normal complete app backup. Backup schema version 14 preserves the ledger and current balances. Versions 1–13 remain readable. Imports validate ledger history and reconcile materialized balances; malformed ledgers and inconsistent balances are rejected. Restoring a backup that predates the ledger explicitly warns that current transactions will be replaced.

After transactions exist, use a complete app backup for a full rollback. Export the current app state before replacing it. Finance recovery downloads also retain the complete current finance record for inspection; they are not advertised as whole-app import files.

Invalid stored ledger data is retained, not normalized into an empty ledger. Activity provides recovery/export guidance and new finance writes are blocked until a validated backup is restored.

Only the finance collection changes during normal ledger operations. Other financial collections and application modules retain their data. Cross-module source records are referenced, not automatically rewritten.

## Verification

- Existing unit suite and new ledger tests cover preserved financial calculations, exact-cent operations, opening balances, idempotency, transfer conservation, reversals, restrictions, source duplication, archive/adjustment behavior, backup compatibility and durable retry after a lost save response.
- Desktop and mobile Chrome tests use a separate temporary SQLite database, never the user's database. They exercise real API saves, reloads, payments, refunds, transfers, reversal, account editing and the actual Home export/import workflow.
- UI checks cover 360, 390, 768, 1024 and 1440 CSS px, long account/transaction names, large amounts, validation feedback, Quick Add and checkpoint download/undo. Browser screenshots are in `outputs/ledger-*.png`.

## Next phase

Phase 3 connects shopping completion, subscriptions, installment schedules, FD maturity and stock workflows through explicit linked operations. It must define partial payments, cancellations, duplicate detection, schedule reconciliation and confirmation/undo before enabling automatic cross-module changes. Forecasts already consume the updated account balances, but a comprehensive schedule-deduplication redesign is deferred to that phase.

Final acceptance: 6 Phase 2 browser tests passed using real temporary SQLite on desktop/mobile Chrome; 4 Phase 1 browser regression tests also passed. The full unit run passed 412 tests; the added monthly cash-flow regression and final targeted ledger/backup/snapshot run passed (22 tests). Final build and targeted lint checks passed. The build retains its pre-existing bundle-size warning.
