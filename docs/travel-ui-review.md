# Travel & Trip Optimizer review

## Findings and implemented changes

| Area | Underlying issue | Redesign |
| --- | --- | --- |
| Header | Oversized introduction competed with the destination; the total appeared in four sections. | Destination, duration and travelers lead a compact header with one primary MYR estimate and a secondary local-currency equivalent. |
| Trip management | Four equally prominent actions consumed space and wrapped on phones. | Saved-trip selector and New trip stay visible. Duplicate, Rename and Delete live in a keyboard-accessible disclosure. Delete requires confirmation, retains undo and cannot remove the last trip. |
| Planner | An auto-fit configuration grid and unrelated three-column expense rows obscured relationships. | Five semantic fieldsets group trip details, transportation/accommodation, food/daily expenses, activities/shopping/other costs and contingency. All editing fields stay visible. |
| Money inputs | Unformatted numbers were difficult to scan. | Money displays use grouping and two decimals. Focus selects the full-precision value for natural replacement; valid edits update calculations immediately. Formatting never rounds the stored value. |
| Currency | Destination currency and expense-entry currency had different roles but insufficient explanation. | Destination currency remains the local conversion currency; entry buttons explicitly choose local currency or MYR. Flights stay in MYR and summaries stay in MYR. Preset, manual, cached and live rate sources are labeled accurately. |
| Distribution | A flex legend wrapped labels and amounts inconsistently. | Existing category colors and distribution bar are retained with aligned label/amount/percentage rows. Tablet and phone legends use two columns; secondary metrics stack on narrow phones. |
| Summaries | Repeated totals and an identical solo-traveler cost obscured useful information. | Supporting metrics show per-person cost only for multiple travelers, average daily cost, per-person daily cost and subtotal. Buffer amount remains in the category breakdown. |
| Insights | Large explanatory cards repeated amounts and buried the distinguishing metrics. | Four compact insight cards retain cash-yield days, work hours/days, monthly sinking fund and installment yield. Native disclosures expose assumptions and formulas; departure months remain directly editable. |
| Responsiveness | Viewport-only rules ignored space consumed by the sidebar and stacked short duration fields unnecessarily. | Content-width container queries choose the planner/overview and insight layouts. Days, nights and travelers stay grouped. Tabs have short labels and touch-sized controls. |
| Quick Add | A fixed floating button could cover scrolling content. | Travel renders the existing Quick Add control in the header with its actions preserved. |

## Preservation and implementation boundaries

- Travel calculators, scenario state updates, storage schemas and saved-data normalization are unchanged.
- Existing currency-switch conversion and its rounding behavior are unchanged; display formatting adds no numerical rounding to calculations.
- Regional transport comparison, trip creation, selection, duplication, rename, deletion/undo and preset/undo remain available.
- No dependencies were added. Travel-specific styling is scoped in `src/components/travel/travel.css`; shared theme tokens and category colors are reused.
- Existing unrelated checkout changes were preserved. Implementation is local; no hosted deployment was performed.

## Verification

- Production TypeScript/Vite build.
- Existing calculation verification script.
- Full unit suite, including money precision, input validation and currency-equivalence coverage.
- Isolated browser fixtures prevent edits to the user's SQLite records.
- Travel browser checks exercise 320, 390, 480, 768, 1024, 1100 and 1440 pixel widths, long destinations, large amounts and multiple travelers.
- Browser checks cover saved edits after reload, solo-traveler presentation, MYR/local currency switches, keyboard tab navigation, disclosures, trip actions, delete cancellation/undo, preset/undo and Quick Add navigation.
- Shared layout tests exercise light and dark themes across application routes.

Long destination text remains horizontally editable inside its native single-line input; the complete name wraps in the page heading. Extremely large monetary figures can wrap within summary cells instead of extending the page width.
