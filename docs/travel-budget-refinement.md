# Trip budget refinement · 18 Oct 2026

This revision changes the Trip budget presentation. The itinerary planner, map,
transport comparison, calculator functions and saved budget schema are unchanged.
The flight card now appears only in Trip budget, as requested.

- Flight details default to a summary with Edit route. All four fields use the
  same native airport suggestion picker and retain custom airport names. Editing
  airports does not affect any budget calculation.
- Destination currency is labelled Display currency. Existing expense conversion
  behavior is retained and explained. Dated equivalents use the trip's recorded
  rate or an existing validated cache. A ringgit Japan budget can display an
  existing cached yen equivalent. No rates are fetched automatically or added as
  new hardcoded defaults by this revision.
- The donut includes the total. The stacked allocation bar is removed. Compact
  amount/percentage rows lead into Subtotal, Safety buffer and Total. Supporting
  metrics are Per person, Per day (everyone), and Per person per day.
- Food and accommodation have read-only computed subtotals alongside their unit
  inputs. Multiplication explanations retain stored precision and include the
  conversion factor when entering foreign currency. Days, Nights and Travelers
  have unit suffixes.
- Lifestyle trade-offs share a departure-month control and a single assumptions
  disclosure. Four equal-height cards use aligned rows and line icons. Rounded
  displays use approximation marks; assumptions show the stored values and
  division formulas, including the unrounded daily interest.
- A mobile sticky estimate follows the measured global header height. Its own
  height is observed for scroll clearance. It is absent from other tabs.

## Verification

- All 302 unit tests passed, including dated-rate selection, existing conversion
  behavior, exact-yield disclosure, storage and backup coverage.
- Calculation verification, production build, and scoped ESLint checks passed.
- Trip browser regressions passed on desktop and mobile Chrome. Additional budget
  checks cover collapsed/persistent route details, shared airport pickers, dated
  cached yen display without a request, donut totals, category ordering, computed
  subtotals, equal card heights, and sticky total positioning.
- Rendered checks cover 360, 390, 768, 1024 and 1440px, long destination names,
  a 123,456,789,012.123456 transport input and 12,345 travelers. Existing tests also
  cover 320, 480 and 1100px, both themes, and page zoom.
- Before/after Itinerary planner geometry, colours and typography match at 360,
  768 and 1440px. The comparison excludes non-rendered zero-size elements, whose
  document-relative zero rectangle changes when the flight card is removed.
  Local comparison artifacts are in `tmp/travel-budget-review/`.

## Observed and left unchanged

- Existing currency switching rounds converted expense entries to two decimal
  places. This calculation behavior was preserved.
- The production build still warns about the existing large application bundle.
  Splitting unrelated modules was outside this tab-only revision.

## Follow-up · 19 Oct 2026

This follow-up supersedes the currency and donut descriptions above. Main totals
remain MYR. Optional displayCurrencyCode is persisted separately from expense
currency, normalized and validated in backups; selecting or refreshing the display
currency never changes financial inputs. Existing foreign expense entry,
conversion, manual rates and rate refresh remain available under Expense currency.

The shared Travel header now presents the same total and dated equivalent on each
tab. Only that header shows the rate date, inverse rate per RM1 and amber warning
when the rate date is more than seven days old. Rates come from recorded or cached
data and refresh only on request. No new exchange rates were hardcoded.

The donut centre shows the largest category and percentage. Desktop results use
sticky positioning at 16px, with the existing mobile total retained. Unit hints,
two-decimal display factors (marked approximate if rounded), route action labels,
legend percentages and lifestyle titles were clarified without changing formulas.

Verification: browser checks at 360/390/768/1024/1440px, long destination names,
large monetary values, display-currency persistence and unchanged budget totals.

## Compact groups and spending target · 19 Oct 2026

Trip budget now has five keyboard-accessible native disclosure groups: Trip
details (open initially), Flights & accommodation, Daily expenses, Activities &
shopping, and Safety buffer. Collapsed expense groups retain live MYR subtotals.
All existing fields, expense conversion, input precision, and calculation logic
remain available. Disclosure state does not enter saved financial data.

Budget summary keeps its existing largest-category donut, breakdown, total and
three supporting metrics, with stronger per-person emphasis. An optional target
is explicitly enabled by the user, starts at the currently displayed estimate,
and can be edited or removed. Remaining budget is target minus estimate including
the safety buffer; a deficit is labelled Over target. No sample budget cap is
pre-filled on existing trips. Optional targetBudgetMyr persists per scenario and
survives normalization, duplication and validated backup round trips, including
zero targets. Targets never alter expense or lifestyle calculations.

The existing desktop sticky summary and mobile mini total remain. Verified compact
and expanded views at 360/390/768/1024/1440px, keyboard toggles, precise edits across
collapse/reopen/reload, large targets, over-target/zero/unset states, and itinerary
isolation. Existing reference fares/timetables and other Travel tabs were unchanged.

## Shared Travel overview and readability · 19 Oct 2026

All Travel tabs share four overview metrics: duration, people, total estimate and
per-person cost. An adjacent currency row groups the first equivalent with the
single rate date, computed inverse rate, stale warning and manual display-rate
refresh. It is separate from the compact metric cards to avoid stretching three
cards around rate metadata. Refreshing display currency preserves financial inputs.

Budget summary shows its current estimate near the top so the total remains in
view while the desktop card sticks. Existing target, remaining/over-target amount,
largest-category donut and per-person emphasis remain. The budget panel includes a
saved-journey preview with View itinerary. Inputs normally use 15–16px; helper text
and currency prefixes use at least 12px with a brighter theme-derived secondary
color. Long monetary values retain adaptive sizing and stored precision.

Travel's global action trigger now says Travel actions and explicitly offers Edit
trip expenses and Add itinerary stop while preserving existing global actions.
Add stop opens and focuses search from either Travel tab, with route query state
consumed after opening. Travel storage status distinguishes All changes saved,
Saving… and Unsaved changes; other modules retain their current wording. Existing
sidebar selected backgrounds and link tooltips are preserved, with Travel planner
as the travel tooltip. No global theme or navigation layout was redesigned.

## Quieter budget form and distribution summary · 19 Oct 2026

This supersedes the earlier repeated-current-total presentation. Trip budget keeps
the total in the shared header and the necessary sticky mobile mini total. The
right card removes both the current-estimate block and final Total row, focusing
on the largest-category donut, allocation, target and remaining/over-target amount.
Subtotal, safety buffer and per-person/day calculations remain available. Target
usage has a separate progress bar (not a duplicate stacked category bar), with
explicit zero-target handling and no hardcoded example figures.

The Main currency / Also show in / Expense currency explanations are moved to
accessible InfoTooltip controls beside field labels. SelectInput's optional
labelAction preserves the original markup for all other existing selectors.
Stored amounts, currency conversion, refresh behavior and financial calculations
remain unchanged. Body text, labels and metrics have distinct weights rather than
using bold for every value. Existing dark/light themes and design tokens remain.

## Compact shared header and exchange-rate precision · 19 Oct 2026

Saved trip selection, New trip and the actions menu now share the title row where
space permits. The saved timestamp remains in that menu. Four overview metrics
remain, with a compact 2 × 2 phone layout; unusually long money values span both
columns. Currency equivalent stays in a short Rate details disclosure summary,
with one rate date, stale warning, refresh action and precision explanation inside.
Displayed inverse rates use two decimals, while conversion retains the full stored
rate; the exact stored per-unit rate is available in the disclosure. No financial
intermediate values are rounded or rates hardcoded. The journey overview is now
an itinerary-only compact line, removing its full-size card from Trip budget.

Validation: 360/390/768/1024/1440px, large amounts and long names, desktop/mobile
Chrome, eight stops, save/reload, moving and undoing stops, task-to-editor focus,
all-zero dates, keyboard disclosures, mouse-wheel map zoom, budget isolation,
existing calculation checks and unit tests. Existing bundle-size warnings and
unverified real-world transport timetables/prices remain outside this UI change.

## Budget card alignment and number hierarchy · 19 Oct 2026

The desktop planner and summary now stretch to the same grid-row height, without
fixed heights. The summary content itself remains sticky inside its matching card
surface when the form expands; at mobile widths both cards use natural heights.
The read-only main currency uses the same outlined control height as the secondary
currency selector. Category amounts retain primary emphasis; percentages use
smaller, regular-weight outlined pills. No calculations, currency values, saved
state, or itinerary markup changed. Browser checks cover collapsed/expanded equal
heights, aligned controls, sticky scrolling, 360–1440px and long monetary values.

## Linked donut highlighting · 19 Oct 2026

The donut and legend share local hover, keyboard-focus and pinned selection state.
Hovering a real ring arc or category row emphasizes that category, dims the other
five, and updates the centre caption/percentage. Leaving restores the largest
expense unless the user has pinned a category. Legend controls support keyboard
focus, Enter/Space selection and Escape reset; taps can select or toggle a category
on both the legend and donut. A tap in the donut hole clears selection. Empty
categories have no segment and their controls are disabled; zero/single-category
chart rendering remains supported. No financial or saved data is changed.

Pointer coordinates are resolved by radius and cumulative category angle, rather
than assigning events to overlapping dashed SVG circles. Shared reduced-motion
styles are respected. Browser verification covers all six arc hit areas, matching
legend state, reset, keyboard and touchscreen input, 360–1440px, long amounts,
equal-height cards and sticky summary behavior. Existing chart/calculation/control
unit tests, build and scoped lint also pass.

### Mouse-exit reset correction · 19 Oct 2026

Non-touch pointer exit now clears hover, focused-category display and pinned
selection together, including after a mouse click on a legend control or ring
segment. Moving into the donut hole also resets the mouse state. Touch pointer
exit still preserves tap selection so touch/keyboard alternatives remain usable.
Regression checks explicitly click Activities and a real ring arc, move the mouse
away, and verify every segment/row returns to normal and Largest expense returns.

## Planned-spending summary and optional target action · 19 Oct 2026

The cost distribution now displays only the five planned expense categories. A
shared presentation helper derives their percentages from the planned-expenses
subtotal, excluding the safety buffer; the ring, centre and legend use this same
basis. The existing budget calculator, total-based percentage data, saved expenses,
exchange rates, reserve amount and per-person/day calculations are unchanged.
The header explicitly says Spending breakdown / Excluding buffer. Percentages are
plain muted text without pill borders. Linked hover, mouse-exit reset, touch and
keyboard controls apply to the five displayed categories.

Budget target uses Set target / Remove target buttons instead of a checkbox. It
preserves the existing optional target value, including zero, saved-trip isolation,
usage progress and remaining/over-target calculations. Progress and warnings appear
only when a target exists. The default target panel is one compact action row and
a short helper line.

Below the category list, Planned expenses, Safety buffer (input percentage) with
an explicit + amount, and Total estimate form a separate reconciliation block.
The two-column metrics emphasize Per person and Per person / day; very long values
reflow to full-width cells. Per day (everyone), its available currency equivalent,
and the buffer-inclusive daily calculation are retained in an accessible tooltip.
No fields or functionality were removed from the planner or itinerary.

Regression checks cover planned subtotal versus buffered total, 100% and zero
breakdowns, saved target set/remove/zero/over-budget states, hover reset, keyboard,
touch, 360–1440px, long amounts, sticky results, matching card heights and unchanged
itinerary editing. Geometry comparisons sample both cards in the same browser
frame so in-flight document scrolling cannot create a false offset.


## Compact setup and uniform disclosure rows · 19 Oct 2026

Trip details contains destination, duration and travelers. Currency settings is a
separate, initially collapsed disclosure with a short currency summary; its single
accessible help tooltip explains the distinct main, display and expense/entry
currency roles. Existing rate editing, refresh, entry modes and conversions remain
available. Editing a currency preserves open groups; in-flight expense-rate requests
are cancelled on a currency change instead of remounting the whole budget form.

The Expenses heading groups the existing editors. Opening a group shows the named
components and their computed ringgit amounts using the same category names as the
right-hand spending breakdown. The left side does not duplicate the chart with
progress bars. Disclosure rows have a consistent minimum height, with deliberate
mobile reflow; section and footer separators meet the row edges without extra
margins beneath Currency settings or Safety buffer. Expanded editors grow naturally.

The two desktop cards now fit their own content, superseding the earlier matching
card-height treatment. Only the right summary is sticky on desktop; the mobile
mini total remains available. A compact estimated total closes the form. The
Updates as you type note was removed. An unset Budget target now displays Not set,
with progress and remaining/over-target information appearing after Set target.

Browser checks cover 360/390/768/1024/1440px, row heights and separator geometry,
long amounts, keyboard/touch disclosures, precision and persistence, category
mapping, chart hover/reset, currency cancellation and unchanged itinerary behavior.
