# Japan itinerary refinement · 18 Oct 2026

This revision is limited to Japan itinerary. Existing saved city IDs, stop notes,
night counts, airport selections and budget data are preserved. Trip budget markup,
styles and calculations are unchanged.

- Stop cards lead the planner and use plain Nights / Plans labels. English city
  names have separate Japanese display names; multilingual search aliases remain.
- Add stop reveals search after the existing cards. Quick-add chips share one
  compact, keyboard-accessible horizontal row beside the button.
- Removal is inside a disclosure menu with Escape/outside dismissal. An eight-second
  Undo toast restores the complete record and its position. The toast renders at
  the document level so it remains visible above the mobile navigation.
- One top status states Planned X of Y budgeted nights. Sync budget nights requires
  an explicit button and confirmation, changes only accommodation night count,
  and leaves trip days and other budget inputs alone. Editing or reordering stops
  never synchronizes budget values automatically.
- Fit route includes reference connection points and reserves padding around
  markers. City labels use readable English/Japanese text and leader lines, with
  collision-aware placement at narrow widths. Legend entries depend on visible
  line and airport features, including when focusing or zooming.
- Transport suggestions show ordered connections with a service name per leg,
  including intermediate cities and airport transfers. No invented times or fares
  were added; the UI says no time or fare estimates are included.
- A non-Japan destination displays a Japan-only explanation, retains saved Japan
  plans, and disables budget-night synchronization for that destination.

## Verification

- 308 unit tests passed, including plain labels, explicit confirmation, preservation
  for non-Japan destinations, directional connection steps, padded fitting, and
  non-overlapping eight-stop labels with airports on a phone-sized map.
- Existing Travel and budget browser regressions passed on desktop and mobile
  Chrome. Focused itinerary checks cover confirmation cancellation/acceptance,
  note and order restoration, reload persistence, keyboard disclosure/search,
  non-Japan context and conditional map legends.
- Eight-stop browser checks cover 360, 390, 768, 1024 and 1440 CSS px. Saved plans
  span Tokyo, Kyoto, Osaka, Nara, Kobe, Hiroshima, Sapporo and Naha/Okinawa.
- Before/after budget-card geometry, colours, font sizes and layout match at 360,
  768 and 1440px on both browser projects, allowing one CSS pixel of rectangle
  rounding. The comparison anchors the persistent cards independently of the
  shared tab buttons' transient height animation when crossing breakpoints.
  Captures are in `tmp/japan-itinerary-review/`.
- Production build, calculation verification and scoped ESLint checks passed.

## Observed and left unchanged

- Nearby Kansai markers can cluster at national zoom. Names remain separately
  labelled, and the existing stop-focus/zoom controls allow local inspection.
- Transport connections remain schematic reference suggestions, without live
  timetables or fare estimates.
- The existing large-bundle build warning remains outside this tab-only change.

## Follow-up · 19 Oct 2026

Use itinerary nights in budget explicitly states the direction, is disabled at
zero planned nights and for non-Japan destinations, and still requires confirmation.
Stop cards and transport suggestions share the left column; the route map sticks
at 16px on desktop and follows both sections on mobile. Quick-add buttons have +
prefixes and scroll-position-aware edge fades, retaining native touch and keyboard
scrolling. Multi-step transport references explain that cities do not necessarily
represent separate train changes.

Map interaction now supports captured pointer dragging, mouse-wheel zoom using a
non-passive listener, +/- buttons, arrow-key panning and Home/Fit route reset.
Zoom is bounded and map interaction changes no saved itinerary or budget data.
The shared Travel header is consistent across all three tabs, as explicitly requested.

Verification: eight stops and bilingual marker labels at 360–1440px, zero-night
protection, confirmation cancellation/acceptance, pointer drag, wheel zoom without
page scrolling, keyboard panning/reset, mobile order, quick-add fade endpoints,
and unchanged budget markup after itinerary editing.

## Rich stop summaries and city timelines · 19 Oct 2026

Stops now have compact summaries and an explicit Edit stop disclosure. English and
Japanese city names, existing notes and nights remain. Relative day ranges start
at day 1 and advance by overnight stays; zero-night visits share that day. Arrival
method defaults to an explicitly suggested reference connection and accepts a user
override. Main sights are optional free text. Estimated stay uses the budget's
nightly all-rooms accommodation amount in MYR, or an optional per-stop nightly
planning override. None of these estimates updates the financial budget.

Reference connections use a visual city timeline with departure, via and arrival
roles. Passing a city does not assert a train change; exact stations, directness
and transfers remain unverified. Users can store optional time, per-person MYR
fare and transfer-count estimates. Zero transfers is labelled Direct · your
estimate. Values are tied to the complete ordered endpoint identities (including
stop IDs and city/airport identity), so reordering never applies an estimate to a
different journey. Existing external route/time links remain the way to verify
current services. No live timetables, fares or automatic transfer counts were added.

New optional stop metadata and journey estimates are normalized and validated for
backup import, with legacy data and repeated visits preserved. Undo restores full
stop records. Verification includes rich field persistence, reordering, zero and
invalid estimates, backup round trips, 8-stop routes, mouse-wheel zoom, 360–1440px,
long names/amounts and budget isolation.

## Visual hierarchy and progressive disclosure · 19 Oct 2026

Stop summaries use two distinct metrics (nights and estimated stay), compact day /
arrival / sights status badges, and a city-specific Edit action. Empty sights and
arrival data are expressed as pending states. Existing notes and saved sights
remain visible; existing editing, removal/undo and reordering remain available.
Repeated stay-calculation text is available from a keyboard/click/hover InfoTooltip,
with the exact stored rate and night multiplier. Relative-day rules are explained
once via the itinerary header tooltip. Money retains two decimals and adaptive
sizing for unusually long values; no saved data or financial formulas changed.

Each suggested journey is an endpoint card with three compact comparison cells:
duration, per-person fare and transfers. Missing values remain Not set / Unverified.
Saved values are labelled Your planning estimates once. Reference city timelines
and full service names move into Route details; verification links and estimate
editing remain visible. Passing a city never implies a verified transfer.

The sticky map column gains Trip progress and Route budget: allocated nights,
planned all-rooms stays, per-person fares for current journeys only, and coverage
of priced journeys. It does not treat missing fares as known zero or automatically
sync budget values. Map help moves into a tooltip while visible drag/scroll cues,
focus buttons, labels, legend, keyboard panning, wheel zoom and attribution remain.
Mobile keeps stops → transport → map → progress in native page scrolling.

Typography distinguishes 600-weight headings, 700-weight primary metrics, 500-weight
field labels and 400-weight normal/helper text. Status colors use existing Travel
accent and amber tokens. Browser verification covers tooltip click/Escape and
viewport bounds, disclosure editing, zero/missing estimates, progress changes,
360–1440px, dense routes, long values, budget isolation and saved precision.

## Compact stop and task summaries · 19 Oct 2026

This supersedes the larger stop summaries above. Default stop cards show the city,
compact nights/date/completion badges, an inline stay estimate and Edit disclosure.
Arrival, sights, notes and all existing inputs remain inside that disclosure.
Move up/down and removal are available from the same keyboard-accessible actions
menu, with disabled boundary moves and removal Undo preserved. Normal borders are
neutral; only the most recently focused/clicked stop or map focus target is blue.

When every stop has zero nights, each date badge says Dates not allocated. Once
nights exist, the original relative-day/day-visit calculation applies. This is
presentation only: neither allocation nor progress changes budget values.

Completely empty journey estimates use one short empty state with Add estimates.
As soon as any estimate exists, comparison metrics appear; missing fields remain
explicit and zero is valid. The editor keeps its DOM position while typing so a
first estimate does not interrupt input focus. Detailed service timelines remain
available separately, and all costs/times are user estimates.

Trip planning progress now has three actionable tasks: allocate budgeted nights,
complete duration/fare/transfers on current journeys, and add sights to all stops.
The counter and progress bar derive from these criteria. Each task opens and
focuses an appropriate input (or Add stop search for an empty route). Original
allocation, stay total, per-person fares and pricing coverage remain under Route
budget & allocation. The map stays sticky on desktop and supports wheel zoom,
panning and keyboard controls. No new timetable/fare data is inferred.

## Journey timeline and destination drawer · 19 Oct 2026

This supersedes the separate stop-card/transport-card presentation. One ordered
journey list interleaves arrival airport access, destination rows, city-to-city
connections and departure airport access. Each connection exposes its existing
reference services, unverified intermediate points, estimate editor and external
verification links on expansion. There is no second route list: Transport overview
aggregates current per-person fare estimates and priced-route coverage, explicitly
labels partial totals, and links to the first incomplete journey editor. Airport
connections and repeated visits remain distinct and use their original estimate
keys; saved and unused estimates are not discarded when the route changes.

Destination rows show one night count, one Needs planning/Ready state, relative days
only after nights are allocated, optional saved sights and a stay amount only for
positive nights. Ready requires an allocated route, an entered arrival method and
sights; suggested transport alone does not imply a completed plan. Zero-night stops
can be day visits once another stop has nights. With all nights zero, no stop gets
a misleading Day 1 badge. Existing move/remove/undo menus remain available.

Edit destination opens a native modal side drawer, full viewport on phones, with
an opaque shared-theme surface, one scrollable body and reachable Save/Cancel
footer. Edits are drafts until Save changes; cancelling or Escape confirms before
discarding dirty drafts. Each editing session remounts stateful numeric inputs so
cancelled raw text cannot leak into a reopened editor. Shared scroll locking,
native modal focus trapping and opener focus restoration preserve background
position and timeline geometry. The progress task shortcuts open the relevant
drawer field or inline journey editor. The map, wheel zoom, quick-add/search,
Japan-only explanation and explicit confirmed budget-night syncing are preserved.

Validation covers all-zero and populated routes, 8 stops, long names/money, 360,
390, 768, 1024 and 1440px, both themes, save/reload, cancelling and reopening,
keyboard focus, background scrolling, route reordering, and unchanged budget
markup/calculations. Timetables, actual transfer counts and live fares remain
unverified reference/user estimates; no example prices or durations are invented.

## Interactive map exploration · 19 Oct 2026

City pins now preview saved sights, nights and allocated days, highlight the
matching destination, and open the existing draft destination editor. Repeated
visits retain their own stop identities; focus buttons select a particular visit.
Route lines preview reference services and saved journey estimates, highlight the
matching journey, and can open its existing route details. A button-based journey
chooser provides an alternative to selecting a thin or overlapping map line.

Explore cities reveals supported destinations outside the current itinerary.
Pins and a labelled city selector open a region/name preview. Only Add to route
appends a zero-night stop; inspecting the map does not change saved plans or the
budget. Day filtering follows the existing night allocation, including both ends
of transition days and intervening day visits. Routes with no allocated nights do
not show invented days. The day filter is temporary and resets after reload.

Expand map opens a native modal with a larger map and a compact itinerary panel,
stacked on phones in one scroll region. The close control stays reachable, native
focus trapping and shared page scroll locking apply, and closing preserves the
map view and background position. Opening a destination or journey editor closes
the expanded map first. Pointer handling supports two-finger pinch zoom, retains
wheel/buttons/keyboard controls, and distinguishes dragging from activating pins.

Validation: 16 focused unit tests and 24 unique desktop/mobile browser checks
passed, including the existing itinerary regressions, repeated visits, zero-night
routes, saved estimate previews, draft editing, focus/scroll restoration, pinch
gestures and accidental-drag protection. Actual map screenshots were inspected at
phone and desktop widths in both themes; layout checks cover 360, 390, 768, 1024
and 1440px. Production build and scoped ESLint passed. The existing production
bundle-size warning remains.
