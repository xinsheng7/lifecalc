# Parking Saman UI/UX and analytics review

Implemented in the existing local React application. The dark theme, orange identity, global navigation, RM10 capture/manual defaults, Tue–Thu schedule default, RM8.40 assumed daily meter rate, SQLite storage client and saved record key are retained. Unrelated workspace changes were preserved.

## Confirmed findings and corrections

- History and time analysis both read `occurredAt`, not `createdAt`. The discrepancy was caused by classification: the former afternoon predicate matched every hour from 14 onward, while its label said 2–4 PM. Thus 8:29 PM entered “Afternoon.” Full-day, non-overlapping windows now cover 00–06, 06–12, 12–14, 14–18 and 18–24, with starts inclusive and ends exclusive.
- Legacy records store an incident-labelled timestamp and an added timestamp, but have no provenance confirming whether the clock time is an incident time. No historical time is inferred from timestamp equality or inequality. Legacy timestamps remain intact and visible as unverified; legacy, unknown and capture-only times enter Unknown time. The History period filter and analytics share `getRecordTimePeriod`.
- Office-day analysis previously subtracted ticket counts from scheduled days. Multiple tickets on one date therefore distorted the ticket-free rate. The corrected rate uses distinct calendar dates with tickets, while ticket-frequency ratios continue to use ticket counts. Tests distinguish these two denominators.
- `countTrackedWorkDays` previously invented a minimum of one workday, even for an empty schedule or an off-schedule-only period. It now returns zero; undefined per-office-day amounts display a dash. Future-dated tickets do not inflate elapsed office-day counts.
- The existing meter formula remains estimated scheduled days × configured rate, minus all recorded fine amounts. Annual extrapolation remains recorded total / inclusive calendar days × 365. Neither is described as guaranteed savings or a prediction.

## Records and capture

The compact header shows all-record totals once. The two tabs retain arrow-key navigation, focus states and drafts. Quick Capture exposes RM10 before recording, has a synchronous rapid-click guard, waits for persistence acknowledgement before reporting success, and offers Edit and Undo. Undo only removes the captured record if its values have not changed.

History has case-insensitive location/note search, inclusive From/To dates, newest/oldest sorting and monthly groups. Date, time provenance, note and amount remain visible without repeated labels. Native disclosure actions expose added date/time, Edit and confirmed Delete; Escape returns focus to the disclosure. Empty notes use a labelled dash. Editing only the amount preserves the original timestamp string, offset, seconds, milliseconds and creation timestamp.

Manual entry defaults to an explicitly labelled confirmed incident date/time and lets the user instead select unknown, capture-only or historical-unverified time. Quick Capture records the click as capture time, requiring explicit confirmation before entering time-of-day analysis.

## Analysis hierarchy and assumptions

Tracking dates and estimated office days follow the shared record totals. The remaining sections are weekday distribution, recorded ticket times, monthly trends, financial comparison, and observations/assumptions. Weekday ticket shares use all recorded tickets as their denominator; an expandable table separately shows ticket count / estimated weekday occurrences. Historical frequencies never claim predictive enforcement probabilities.

Monthly charts offer 6 months, 12 months and all history, with ticket-count and recorded-fine measures, explicit zero-based scales and accessible text values/tooltips. Empty months and the partial current month remain included. All-history grows with the page rather than scrolling inside a card.

Estimated ticket-free rate appears once with its numerator, denominator and distinct ticket dates. The repeating schedule does not establish actual attendance, parking payment, violations or enforcement outcomes. Holidays, leave, remote work and unrecorded costs are unknown. Stored dates still determine calendar/month analyses and may themselves need user verification. Dates use the device timezone consistently; no timezone or historical timestamp migration occurs.

## Data compatibility

`incidentTimeStatus` is an optional field: `known`, `captured`, `unknown` or `unverified`. Missing legacy provenance remains missing until the user explicitly changes it. Normalization and backup validation preserve valid optional provenance and all original timestamp values. Existing backup schema version 9 and older parking-compatible backups remain supported. SQLite stores the same JSON state under `lifecalc.parkingSaman`; no database migration or production-data rewrite is needed.

## Verification

- Production TypeScript/Vite build.
- Full unit suite and calculation verification script, plus parking regressions for every time-window boundary, 8:29 PM, unknown legacy/capture times, distinct ticket days, weekday denominators, empty schedules, future dates, unchanged historical records, optional provenance backup round-trips, and financial formulas.
- Dedicated Playwright configuration at `playwright.parking.config.ts` uses an isolated `work/parking-preview.db`. Real SQLite CRUD tests verify reload persistence, original historical timestamps, provenance and destructive confirmation. The tests refuse writes if the server reports any other database path.
- Desktop/mobile browser checks cover 320, 360, 390, 480, 768, 900, 1024, 1100, 1280 and 1440px, dark/light themes, long unbroken notes, seven-digit amounts, expanded assumptions, manual entry, touch actions, keyboard focus, and all-history/monthly amount views. They check page/panel overflow and absence of nested chart scrolling.
- Visual QA captures are in `outputs/parking-records-1440.png`, `outputs/parking-analysis-1440.png`, `outputs/parking-records-390.png` and `outputs/parking-analysis-390.png`.

The only build notice is the application's existing bundle-size advisory. This local SQLite module was not deployed to remote hosting.
