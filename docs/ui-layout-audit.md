# UI layout audit — 11 October 2026

Implemented locally across Home, Commute, Finance, Travel, Goals, Parking Saman, Work Log, and the missing-page screen. F1 pages, dialogs, feature styles, data, and functionality were excluded. Existing local work was preserved.

## Issues and fixes

| Area | Issue found | Change |
| --- | --- | --- |
| Shared forms | Text-only inputs had a 6px horizontal inset; labels, hints, and inline actions had uneven spacing. | 12px input insets, 8px label gaps, 16px field gaps, readable line heights, wrapping label actions, and consistent affix spacing. Phone inputs use 16px text to avoid automatic focus zoom. |
| Panels and headings | Outer card insets varied between 21px and 29px; status summaries and action groups squeezed headings. | Shared 24px panel inset, 20px on phones and 16px on narrow phones; shared section spacing; headings and controls wrap with clear separation. |
| Home summary cards | At intermediate desktop widths, three columns ignored the sidebar and squeezed headings and financial labels into fragments. | Home uses its actual content width: cards stack below 1000px of available space and retain three columns above it. Shared row alignment applies only in the three-column layout, with consistent 16px gaps between stacked cards. |
| Subscriptions | Fixed minimum column widths overrode the intended mobile grid. The page measured 788px wide at a 390px viewport and 1189px at 1024px. | Container-based two-column and single-column forms. Active/remove actions remain separate from labeled fields; monthly and annual entries fit their cards. |
| Holding details | Viewport breakpoints did not account for the sidebar or actual card width. Narrow layouts could overlap type controls and earnings. | Container-based field placement with separate rows for type, tenure, date, earnings, and actions. Removed obsolete viewport-based holding rules. Goal selectors have readable padding and height. |
| Compact holdings | Fixed table width forced a horizontal scrollbar; the first responsive version then used too much vertical space and exposed excessive row controls. | Rebuilt as account and balance groups: name/category/share together, with editable balance and secondary yield/rate. Desktop rows measure 80px; stacked phone rows measure about 118–138px. A single actions menu provides keyboard reordering and deletion, with a hover drag grip on desktop. Quick Add sits in the Finance header instead of over account rows. Both holdings views retain the same panel padding and heading alignment. |
| Finance hero and runway | Narrow phones clipped hero content; badges and monetary summaries lacked room to wrap. | Flexible grid tracks, responsive hero typography/insets, wrapping badges, and stacked narrow summaries. |
| Commute | Section actions competed with headings; table cells and monthly controls were dense. | Wrapping section actions and monthly controls, consistent field spacing, padded comparison cells, and keyboard-accessible table scrolling. |
| Travel | Transport presets squeezed the title; badges and paired metrics could become cramped. | Card-width-responsive headers, wrapping presets/badges, balanced metric columns, and separated trade-off labels/values. Renewal cards and transport fields also fit narrow containers. |
| Goals | Fixed-height milestone summaries could clip wrapped content. | Flexible milestone height and wrapping summaries, readable supporting text, and consistent form spacing. |
| Work Log | Long release titles competed with actions; populated cards could exceed narrow screens. | Wrapping actions/toolbars, shrinkable grid children, consistent card padding, and graceful long-note wrapping. |
| Parking Saman | Narrow period/rate summaries were crowded. | Stacked phone rate summaries, consistent editor/history padding, and wrapping section headings. Checked populated analysis, records, and manual entry. |
| Navigation and utility states | Short desktop sidebars could crowd their footer; the SQLite setup notice had no dedicated styling; the More sheet had unnecessary bottom space. | Scrollable sidebar, padded responsive setup notice, and a shorter More sheet that scrolls within short phone screens. |

## Design system

The existing palette, surfaces, rounded shapes, and calculator behavior are preserved. Shared spacing tokens follow a 4px scale: 4, 8, 12, 16, 20, 24, 32, and 48px. Panel padding, form gaps, and section gaps reference those tokens. Feature-specific heroes, charts, and deliberately compact controls retain contextual sizing.

## Verification

- Rendered all 12 non-F1 routes at **1440, 1024, 768, 390, and 320px**, in light and dark modes. Captured full-page screenshots and reviewed page layouts and representative detailed states.
- Checked full holding details, cash/loan purchase modes, expanded payoff schedules, empty and populated snapshots, long Work Log entries, populated parking records/analysis, manual parking entry, backup actions, quick actions, and the mobile More dialog.
- Checked the SQLite setup notice and More dialog at short **320/390 × 568px** phone sizes in both themes.
- Final browser measurements found **no unintended page-level horizontal overflow**. Holdings reflow without horizontal scrolling; other wide data tables remain in their labeled scroll containers.
- Added `tests/e2e/layout.spec.ts`: **15 desktop/mobile Chrome tests passed** (one touch drag test intentionally skipped), covering all routes in both themes, intermediate Home/holding-card widths, row-density limits, large balances/long names, keyboard menus and focus, drag sorting, holdings edit/reorder/remove/undo, Quick Add navigation/clearance, and keyboard snapshot-table scrolling.
- Follow-up Home verification captured populated summary cards in both themes at **320, 390, 768, 1025, 1100, 1150, 1280, 1343, 1344, 1366, and 1440px**, including both sides of the column transition. Reviewed narrow, intermediate, and wide renders; no page-level horizontal overflow was measured. These captures are in `work/ui-audit/dashboard-responsive/`.
- Follow-up holdings verification used populated flexible cash, stocks, fixed deposits, EPF, and a long account name in both themes at **320, 390, 600, 768, 1024, 1100, 1280, 1355, 1356, and 1440px**. Measured zero ledger overflow or overflowing cells, including both sides of the table transition. Panel insets and heading positions matched between Compact Balances and Full Details at every width. Screenshots and measurements are in `work/ui-audit/holdings-responsive/`.
- Final compact redesign captures are in `work/ui-audit/holdings-compact-redesign/`, at **320, 390, 480, 600, 768, 1024, 1100, 1280, and 1440px** in both themes. Checked actual viewport renders, header placement, and last-row action menus as well as whole-panel captures. All measured ledger cells fit their containers; no horizontal overflow or change in panel insets was found. Separate browser checks exercised a `123456789.12` balance and a long descriptive account name.
- Existing unit suite: **140 tests passed**. Calculation checks, production build/type checking, and source lint passed.
- The unfiltered lint command encounters an existing React Hooks lint error in generated `outputs/f1-built-files.fixture.ts`. Lint passes with generated `outputs` and `work` directories excluded. Those generated fixtures were not edited.

Screenshots and measurement logs are under `work/ui-audit/`, including `final-light`, `final-dark`, `auxiliary`, and the before captures. They are local audit artifacts in the existing ignored work directory. Browser storage was isolated with synthetic records, and the preview used a separate database; personal saved records were not modified.

## Verification limits

F1 was deliberately not visually audited. Visual QA used local Chrome and mobile Chrome emulation; Safari, Firefox, physical devices, and operating-system file/prompt dialogs were not visually verified. Synthetic records exercised populated states rather than private production records. Reference-rate provider success/failure behavior was not changed.
