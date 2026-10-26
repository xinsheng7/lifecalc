# LifeCalc — UI/UX Design Guidelines

> **Project-wide instructions for coding assistants**  
> Version: 1.1 · Last updated: 2026-10-13  
> Scope: All existing and future LifeCalc pages, components, dialogs, dashboards, and responsive layouts.
>
> **1.1 additions:** spacing and component anatomy, text hierarchy and truncation, time/status/legends, floating layers, motion, tables and standings, states and duplicates (sections 11–17); a Football module (section 9); change-safety rules and extra checklist items (section 18).

## How to use this document

**Read this file before starting any UI-related task.** Treat it as the default quality standard for new features, redesigns, bug fixes, and visual refactoring. Apply the relevant rules without blindly redesigning unrelated parts of the app.

This document describes problems observed during LifeCalc UI reviews and the conventions intended to prevent them from returning. It is **not** a request to rewrite the whole app at once. If a specific task or established product requirement conflicts with a recommendation here, confirm the intended behavior rather than silently changing features.

### Product design philosophy

**Feature-rich, visually simple.** LifeCalc can contain advanced functionality, but the interface should remain compact, coherent, readable, and easy to navigate.

Four foundations:

1. **Consistency** — one visual and interaction language across modules.
2. **Responsiveness** — layouts adapt to *available space*, not merely a device label.
3. **Information hierarchy** — the important result comes first; supporting details follow.
4. **Progressive disclosure** — expose advanced information when needed, not all at once.

Preserve the established LifeCalc identity: dark-first presentation, restrained borders, rounded cards, legible typography, and module-specific accent colors (for example, Finance green, Goals purple, Parking orange, F1 team colors/red). Support existing light mode if present. Reuse design tokens and shared components; do not introduce arbitrary new styles.

---

## 1. Recurring problems to avoid

| Anti-pattern | Why it is a problem | Required design response |
| --- | --- | --- |
| Oversized cards and excessive empty space | Makes simple information take too long to scan | Reduce unused height; regroup related data; do not add filler |
| Equal emphasis on every number and label | Obscures what matters most | Establish one main result and clear secondary metrics |
| Inconsistent page padding, gaps, heights, and alignment | Makes navigation feel visually unstable | Use common layout tokens, containers, and component conventions |
| Desktop layout squeezed onto narrow screens | Produces wrapping, overlap, overflow, tiny text | Reflow columns and rearrange content intentionally |
| Page-level horizontal scrollbars | Make content hard to use and pages feel broken | Fix actual intrinsic sizing/overflow causes; do not mask them |
| Thick, visually intrusive native scrollbars | Break dark UI coherence | Use intentional shared scrollbar treatments, without disabling scrolling |
| Nested scrolling inside ordinary cards | Creates awkward wheel/touch behavior | Prefer natural page scrolling unless a separate scroll region serves a purpose |
| Permanently expanded long forms | Causes endless scrolling and poor comparison | Use summaries, grouping, accordions, or task-oriented editing modes |
| Repeated financial values, statuses, and explanations | Adds visual noise without new insight | Show the primary fact once; link or expand for details |
| Unclear action labels, icons, and states | Makes users guess what will happen | Use explicit labels, accessible affordances, and feedback |
| Mixed actual, estimated, and hypothetical values | Risks misleading users | Label data origin, assumptions, freshness, and uncertainty |
| Cosmetic-only fixes | Problems reappear at other widths or pages | Correct the layout structure and verify rendered behavior |

## 2. Design-system consistency

- Use shared **page containers, spacing scales, grid gaps, card padding, radii, borders, typography styles, input sizes, and buttons**. Do not invent one-off values where existing tokens work.
- Maintain stable **outer alignment and main-content width** across tabs/pages, including between short and long pages.
- Align labels, numbers, icons, inputs, and card footers on consistent baselines or grid tracks. Avoid isolated badges floating in empty regions.
- Distinguish primary action, secondary action, destructive action, disabled state, and navigation. Preserve consistent hover, active, focus, and loading feedback.
- Prefer meaningful whitespace: enough room to breathe, but no oversized gaps created only to fill a row.
- Do not make every card the same height by adding pointless text. If equal-height cards are desirable, distribute meaningful secondary metrics or reconsider the layout.
- Preserve each module's recognizable accent system; **color is not a substitute for text labels or statuses**.
- Keep the global sidebar and sticky navigation from changing content widths or jumping during route changes, tab changes, scrolling, or modal opens.

## 3. Responsive layout rules

**Design against the actual content container width** (including the space remaining after a sidebar), not just `window.innerWidth`.

- Use CSS Grid/Flexbox responsibly: wrap, stack, or change layout before content becomes cramped. Consider container queries for reusable card grids.
- Check `min-width`, intrinsic sizing, text wrapping, and long currency values. Flex/grid children may need `min-width: 0`.
- Avoid fixed pixel widths that cause clipping. Use appropriate minimums and maximums.
- Do **not** solve unwanted horizontal overflow by applying global `overflow-x: hidden`; fix the element causing overflow.
- Keep important text and inputs accessible; don't hide needed information just to remove a scrollbar.
- For long labels and names, use officially available abbreviations in compact contexts or allow graceful reflow. Do not blindly split names or truncate meaningful financial amounts.
- On small screens, make deliberate content-order decisions: **summary → main task → supporting details**.
- Use multi-column layouts only when each resulting column remains readable. Reflow to two or one column based on usable space.
- In known six-contender F1 displays, a balanced **3 × 2** desktop grid is preferable to an awkward 4 + 2 arrangement when space allows. This is not a universal three-column rule for other counts.
- Avoid page-level horizontal scrolling. A genuinely wide data table may use **one clearly bounded local horizontal scroller** only if a responsive alternative would lose important meaning.
- Avoid floating action buttons obscuring data or controls; account for safe areas and bottom padding.

### Required viewport checks

Inspect at approximately **360, 390, 768, 1024, and 1440 CSS px**, plus intermediate widths where layouts switch. Test narrow portrait, landscape, expanded/collapsed sidebar, browser zoom, long names, and large numbers. A 900px-wide portrait screenshot is **not** a substitute for a real phone-width check.

## 4. Scrolling, scrollbars, and dialogs

The intent is a **clean visual appearance with fully functional scrolling**, not a blanket ban on visible scrollbars.

- Define intentional scroll owners: document/page, sidebar, dropdown, modal content, or advanced workspace panel.
- Ordinary dashboard cards should generally grow with content and scroll with the page, rather than creating small internal vertical scrollers.
- Preserve deliberately independent desktop panes where they improve workflows, e.g. **WDC Scenario Builder (left) + live Championship Results (right)**.
- Mobile versions of complex workspaces should favor a **single primary scroll direction/region** with stacked content.
- Use shared hidden/subtle/native scrollbar utilities according to context. Hidden scrollbars must **not** disable mouse wheel, trackpad, touch, or keyboard access.
- If scrollbars are hidden, provide discoverability where useful (subtle edge fade, partial next item, directional cue). Cues should reflect actual scroll position and disappear at an edge.
- Avoid thick grey tracks and redundant scrollbar gutters in standard dark-mode presentation. Respect high-contrast and other accessibility needs where visible native scrollbars are helpful.
- Prevent body and main-content wrappers from accidentally creating duplicate scrollbars for the same page.
- Keep modal title, close action, and necessary context reachable. Manage focus, Escape, background scroll locking, and scroll restoration correctly.
- Opening/closing a modal or switching tabs must not cause horizontal jumps or reset the background page's scroll position unexpectedly.
- Never use `overflow: hidden` as a shortcut when it makes content unreachable.
- Inspect **actual rendered DOM/computed styles**: a CSS utility existing in source does not prove it affects the real scroll container.

## 5. Content hierarchy and progressive disclosure

Use a consistent default order:

1. **What is this / where am I?** Short heading and contextual status.
2. **What matters now?** Primary KPI, result, or decision.
3. **What can I do?** Clear primary action or editable controls.
4. **What else explains it?** Secondary metrics and short context.
5. **How was it calculated?** Expandable methodology, source, or assumptions.

- For daily-use pages, avoid oversized marketing-style headlines and repeated introduction paragraphs. Keep the personality but lead with useful data.
- KPI cards should summarize distinct facts, not reprint the same total several times. Use context-sensitive display (e.g. per-person travel cost need not be a second equally prominent KPI when there is only one traveler).
- Compress repetitive labels with a section header, table header, or shared legend; do not remove context that makes data understandable.
- Put advanced calculations, full assumptions, and long technical descriptions behind clearly labeled **Details / Methodology / Show calculations** controls.
- A collapsed state must still be useful; an expanded state must provide meaningful additional detail.
- Avoid placeholder graphics, badges, or charts used solely to fill blank space.

## 6. Cards, forms, and interaction patterns

- Compact mode must actually be compact. Full Details means **full functionality is accessible**, not that every editable field must stay permanently open.
- Favor scan-friendly summary rows with expand-to-edit for repeated accounts/records, while allowing efficient quick edits and, where useful, Expand All.
- Group forms by task and meaning (e.g. trip details, accommodation, daily costs; or goal, cash flow, savings strategy).
- Make units explicit: **per trip, per night, per person/day, RM, %, months, points**, etc.
- Do not give unrelated properties equal prominence simply because they fit in a three-column grid.
- Prefer a stable `···` menu for less frequent actions such as duplicate, rename, convert, and delete; keep key actions discoverable. Confirm destructive changes.
- Separate **state/type** from **actions** (e.g. “Flexible” account type vs “Convert to FD” command).
- Each interactive item should communicate its action (Edit, Expand, Open, Refresh, Reset). Do not rely only on ambiguous `+` or chevron icons.
- Provide clear success/error feedback for quick actions and safe undo where supported; prevent accidental duplicates.
- Large calculators should place **configuration near live outcomes**. Desktop may use left inputs/right results; mobile should stack without losing immediate result visibility.
- Do not change saved data from what-if interactions until the user explicitly confirms the relevant action.
- Keyboard and touch alternatives are required for hover-only information and drag-only reordering.

## 7. Typography, names, dates, and numbers

- Maintain a consistent type hierarchy across modules. Avoid relying on large amounts of 10–11px helper text.
- **Money must not break across lines at the decimal point.** Reserve space, use tabular digits, reflow columns, or adapt typography modestly.
- In display mode, format MYR consistently, e.g. **RM4,455.60**, with thousands separators and two decimals. Allow natural editing, then format after edit. **Do not round intermediate calculations merely for display.**
- Use consistent precision and signs for percentages, yields, gains, and costs; explain negative values and baseline comparisons.
- Prefer unambiguous dates (e.g. **2 Mar 2027**) over ambiguous `03/02/2027`. Use **MYT** clearly for F1/event times when applicable; don't confuse time zone or event local date.
- Driver names: use full names when space permits; in compact lineup contexts use trusted short names/surnames (e.g. **Antonelli / Russell**). Handle multi-part surnames properly.
- Shorten repetitive race status when appropriate, e.g. **Through Singapore GP · R17**, while preserving full provenance in a tooltip or data-details view. Distinguish **latest race included** from **last refresh time** and **cached/live** status.
- Long strings must not silently disappear. Offer wrapping, tooltip/popover, or details as appropriate.

## 8. Data accuracy, provenance, and states

Visual polish must never conceal incorrect or ambiguous information.

- Distinguish **actual/saved**, **estimated/projected**, **hypothetical/scenario**, **cached/provisional**, and **live/confirmed** values.
- Do not imply simulated WDC winners have already won, or that mathematically possible outcomes are predictions.
- Show the assumptions behind forecasts, remaining championship points, countback, and source snapshots; preserve snapshot stability while simulations are in progress.
- Use source-derived season rules and data; never hardcode driver standings, race results, or point systems from screenshots.
- Goals: separate **goal funded** from **monthly savings capacity below plan**. Do not issue a contradictory generic error when the goal is already funded.
- Goals: distinguish **available cash** from **cash allocated to a specific goal** to avoid counting the same funds multiple times.
- Finance: distinguish liquid cash, term deposits, current stock market valuations, and EPF; do not imply that restricted retirement assets are immediately spendable.
- FD forecasts: check actual placement and maturity dates rather than silently treating all deposits as starting today; show renewal and interest assumptions.
- Finance purchase planner: compare cash vs installments on a consistent basis and avoid double-counting opportunity cost or commitments.
- Travel: distinguish **budget/display currency** from **destination/local currency** and state whether amounts are total or per-unit.
- Parking: distinguish **incident time** from **record creation time**. Never infer patrol schedules from timestamps that might be when a record was entered.
- Parking: label estimated office attendance, ticket-free rates, and hypothetical meter-cost comparisons as **estimates**, not proven win probabilities or guaranteed savings.
- Do not present a percentage without a clear numerator/denominator or meaningful definition.
- Show success, warning, and error states appropriate to their actual meaning. Do not use aggressive red warnings for neutral, informational projections.
- Keep data source, freshness, and methodology accessible, but avoid repeating long technical disclaimers throughout a page.

## 9. Module-specific patterns

### Home
- Show a few meaningful **at-a-glance KPIs** first; avoid copying every module's full detail card onto Home.
- Use a balanced responsive dashboard grid, not a long column of oversized summaries on wide screens.
- Lifestyle insights should highlight the key relationship (e.g. yield coverage of commute) and explain the assumptions on demand.
- Show storage state once globally with user-friendly wording (e.g. **Saved locally**); do not repeat SQLite implementation details across cards.

### Finance — Holdings and Full Details
- Prefer compact scan-friendly rows and expandable editors over permanently expanded, very tall account forms.
- Keep balance, account name/type, yield, and purpose aligned; use contextual fields for Flexible Cash, FDs, Stocks/Shares, and EPF.
- Avoid meaningless “Place 1/2/3” visual emphasis. Keep reordering and delete operations accessible.
- Fixed Deposits should emphasize actual **maturity date** and maturity value. Stocks emphasize market value rather than guaranteed interest.
- Keep the asset distribution graph and legend responsive and readable.

### Finance — Growth and Purchase Planner
- Forecasts should use clear periods, assumptions, and interpretable charts only when they improve comprehension.
- On wider screens, put purchase setup near a live results panel. Emphasize monthly payment, affordability, runway impact, and debt-free date.
- Make expense/commitment durations and payments correct, and keep simulation separate from real tracked commitments.

### Travel
- Group configuration into trip details, transport/stay, daily expenses, activities/shopping, and buffer.
- Preserve the useful cost-distribution graphic but avoid a crowded, wrapping legend.
- Reduce repetition of the same total across header, breakdown, and summary cards; ensure responsive numeric displays.
- Keep trip selection and New visible; place less frequent management operations into an accessible actions menu.

### Goals
- Distinguish funded status, monthly savings target, and actual affordable monthly surplus.
- Keep plan inputs adjacent to understandable forecast results where space permits.
- If switching commute routes does not change an already-completed goal date, show useful monthly/yearly cash-flow differences rather than repeating identical dates.

### Parking Saman
- Keep one-click capture easy, transparent about defaults, and clearly confirmed.
- Use a compact records list, optionally grouped by month, with accessible edit/delete and filtering.
- Separate recorded facts from extrapolations: **20 records** is factual; **ticket-free office-day rate** may be estimated.
- Avoid multiple panels restating the same win-rate figure; use clear metric definitions.
- Prefer normal page scrolling to tiny internal scrollbars in Monthly Trend or ordinary analysis cards.
- Compare meter charges vs recorded fines as a hypothetical historical cost comparison, not a recommendation or certainty.

### Formula 1 — Dashboard and standings
- Keep driver portraits, team colors, and existing visual character.
- Use concise KPI summaries; do not grant a large card to a less important **0 sprints remaining** value.
- Use balanced contender grids and a shared points scale, with a legend for earned vs theoretically available points.
- Shorten status labels (e.g. **P2 · In contention**) and ensure driver names, metric labels, and actions align.
- Use concise race run-in columns, such as **Race | Points left | Lead needed**, rather than repeating long explanatory labels in every row.
- Prefer **Results** over an inconsistent singular **Result** tab label.
- Preserve countback qualifications and avoid presenting possible clinch conditions as guaranteed real-world outcomes.

### Formula 1 — WDC Simulator and clinch conditions
- Desktop simulator: keep a two-panel **Scenario Builder + live Championship Results** workspace with independent scrolling when useful.
- Mobile simulator: prefer one main scroll path and clear navigation between input and result areas.
- Avoid duplicate WDC winner statements, layers of indistinguishable tabs, and excessively tall race/result rows.
- Presets and section navigation must be clearly distinct; race editing must handle finishing-place conflicts and reset behavior.
- Earliest-clinch dialogs should lead with **race → required results → conditional outcome**. Move full math and less relevant rival limits behind **Show full calculations**.
- Translate point limits into finishing positions only when supported by actual scoring rules and mutually consistent race outcomes.
- Track/maps: long track information and recent winners belong in a stable, responsive modal/workspace on click, not an oversized location-anchored tooltip. Keep concise hover preview and touch alternatives.

### Football (dashboard for casual / beginner fans)
- **Purpose:** a quick look at what to follow, not a stats site. Favourite teams, players, and leagues come first; everything else is secondary.
- **Section order:** Today's matches → My Teams (each with a "Next:" line) → My Matches → Leagues I follow / League tables → Matches from my leagues → Recent results → More leagues (collapsed) → About the data (collapsed).
- Use plain English everywhere. Explain unfamiliar terms (League Phase, Europa League, Nations League) via an ⓘ tooltip or "What is …?" button, not jargon in the main UI.
- **Favourite emphasis:** a match involving a followed team gets a left accent bar in that team's primary colour and a bold team name. Non-favourite cards stay neutral and un-animated.
- **My Teams chips:** `[logo] [name + Next: time] [star]`, all vertically centred, equal widths. Hover/tap shows opponent, Home/Away, and competition in a floating layer (see Floating layers).
- **Times:** show in MYT, with the timezone stated once in the page header. Use relative time ("Starts in 6 hours") plus a concrete slot ("Tomorrow 3:00 am"). Mark matches between 12:00 am and 6:00 am with the 🌙 icon and explain it once in the header ("🌙 = starts after midnight"); modals spell it out ("After midnight").
- **Results:** bold the winner, dim the loser, show a short tag (**Won** / **Draw**; do not repeat the team name in the tag). Modals lead with a one-line summary ("Real Betis won 5–2") that is visually secondary to the score. If a followed team is involved, the tag reflects that team's outcome.
- **League tables:** show P, W, D, L, GD, Pts, Form with ⓘ tooltips on abbreviations; highlight followed teams; zone markers (e.g. Champions League spots, relegation) must come from source data and season rules, never be hardcoded, and must include a text legend.
- **Competition cards:** two-level text (country/organiser above, competition name below) so full names stay readable; ⓘ shares the "Next:" row; competitions with no listed match are visibly quieter ("No match listed").
- **Player stats (My Players):** show only fields the data source actually provides; never placeholders or invented values. Cap the list (e.g. 8). Show Injured / Suspended tags only when the source reports them. "Last 5" dots use the same visual language as table Form.
- **Data provenance:** one global "Last updated" line; cache/validation/HTTP details live under "About this data". Distinguish scheduled, live, and finished, and never infer a result or status the source did not report.

## 10. Accessibility and usability standards

- Keyboard-accessible controls, focus visibility, semantic labels, and predictable Escape/close behavior.
- Appropriate contrast and non-color status cues; support reduced motion and high-contrast requirements.
- Comfortable touch targets (aim for around **44 × 44 CSS px** where feasible).
- All essential tooltip/hover content must be reachable by focus/tap, not hover alone.
- All interactive scrolling and drag operations need keyboard/touch access when relevant.
- Never make hidden content unreachable, trap focus incorrectly, or disable browser zoom.

## 11. Spacing, proximity, and component anatomy

- Use a single spacing scale (**4 / 8 / 12 / 16 / 24 / 32 / 40 px**) for gaps and padding. Do not introduce one-off values.
- **Proximity rule:** a heading sits closer to its own content than to the previous section. Typical values: section gap 32–40, heading → content 12–16, label → value 2–4, name → secondary line 4–8.
- Two-level text (small label above a bold name) is **one unit**: keep the gap at 2–4px and vertically centre the logo against the whole block, not against the first line.
- **Card anatomy:** `[media] [text block] [action]` in one flex row with `align-items: center`. Actions (star, menu) are pinned to the right with at least 12px of clearance and matching `padding-right` on the text block, so text never touches or sits under them.
- Do not give an icon its own row. Info icons (ⓘ) share the row of the secondary line or sit right after the name.
- Cards in a row get equal height from the grid (`align-items: stretch`), not from a large `min-height` that creates empty space.
- Chips and compact cards in a row use equal or fixed widths so right edges line up.
- Hover, selected, and focus states must **not change layout size**. Use `box-shadow` or `outline` instead of changing border width or padding.
- Reuse one card component for the same kind of item across sections (e.g. all league cards). Do not restyle per section.
- Avoid a single orphan card on the last row of a grid. Choose a column count that fills rows evenly, or merge groups so the last row has at least two items.

## 12. Text hierarchy and truncation

- Name or title: 16px / weight 600 / full-brightness. Secondary text: 13px / weight 400–500 / muted. Never make secondary text as bold or bright as the title.
- In "Label: value" pairs, mute the label and slightly brighten the value. Use an accent colour only for the one item that is urgent (e.g. a match within 24 hours).
- **Truncation policy:** truncate only if what remains still identifies the item. Never ship stubs like "Europa Le…". Fix long names in this order:
  1. Reclaim space (move the info icon, shrink the action button, reduce a gap).
  2. Use an official short name (Man City, PSG, Europa League).
  3. Use two-level text (country/organiser above, name below).
  4. Allow two lines with a reserved two-line height so neighbouring cards stay aligned.
  5. Ellipsis plus a tooltip with the full name, as a last resort.
- Tags and badges never wrap onto a second row and push content down: `flex-shrink: 0`, short text, and a single-line header. When the information is already visible elsewhere (e.g. the winner is bold), keep the tag generic ("Won", not "Won · Manchester City").
- Do not stack redundant status chips (e.g. "Finished" next to "Won" or "Draw").
- **Stress-test with real worst cases** before calling a layout done: "Paris Saint-Germain", "UEFA Nations League", "Manchester City", the longest sponsor-style league names, and a two-digit score.

## 13. Time, status, and legends

- Prefer relative dates within a week (Today / Tomorrow / weekday) and an explicit date beyond that. State the timezone once in the page header, not on every card.
- A relative countdown ("Starts in 6 hours") and a concrete time ("Tomorrow 3:00 am") may appear together because they answer different questions, but the concrete line must always include the day. Do not drop the day to save space.
- Update countdowns live and change units as the event approaches (days → hours → minutes).
- Any icon that carries meaning (🌙, ★, ⚽) needs a visible legend or tooltip, and an equivalent text label in dialogs.
- Use beginner-friendly status words: **Coming up / Live / Finished**, **Won / Draw / Lost**.
- Technical status (cached, validation, response time, provider attempt) does **not** belong on every card. Show one global "Last updated" and put the rest under "About this data".
- Warning states must be accurate. Check that the trigger logic is correct before showing a stale/error label, use neutral or amber styling for informational states, and reserve red for problems the user must act on.
- When a list is truncated, say so ("Showing 2 of 5") and offer a matching action ("See all 5 matches").

## 14. Floating layers: tooltips, popovers, and modals

- A tooltip or hover card must look like a separate layer: opaque background one step lighter than the surface, 1px border, soft shadow, high `z-index`, and an optional arrow pointing at its trigger.
- Position it absolutely with a 6–8px gap so it never pushes content. Match or exceed the trigger's width and left-align it. Fade in within 150ms.
- Dismiss on mouse leave, blur, and Escape. On touch devices, open on tap. Never put essential information only in a tooltip.
- Lead with the fact, then context: **"vs AS Roma · Away match"** (bold) over **"Champions League"** (muted). Restructure copy so no single orphan word wraps onto the second line.
- Modals: lead with a one-line plain-language summary, but keep it secondary to the score or main figure. Put primary actions (Follow) above secondary or external links, label external links clearly ("Opens ESPN in a new tab"), and collapse technical metadata.
- Follow/unfollow controls show both states clearly (☆ Follow X ↔ ★ Following X) and update the rest of the page immediately.
- Do not give help buttons ("What is …?") more visual weight than the main actions.

## 15. Motion and emphasis for personalized content

- Emphasize what the user follows (accent bar, bold name, "Next:" info) before adding any animation. Static emphasis is the baseline; motion is optional polish.
- Animate only `transform` and `opacity`. Hover effects ≤ 300ms, entrance effects ≤ 400ms, staggers ≤ 80ms per item and played **once** on first load.
- Looping animation is allowed only for live indicators and for followed events starting within 24 hours, and must be slow and low-amplitude.
- Never animate non-favourite content just to add life. When everything moves, nothing stands out.
- Celebratory effects (e.g. a win shimmer) play once, last under one second, and exist only for positive outcomes.
- Respect `prefers-reduced-motion`: disable all of the above while keeping static emphasis.
- Motion must never be the only way to convey information.

## 16. Tables, standings, and ranked lists

- Column headers use standard abbreviations with an ⓘ tooltip (P, W, D, L, GD, Pts, Form). Numbers are right-aligned in tabular figures, and rows have a fixed height so columns line up across tables.
- Keep the header sticky inside bounded scroll areas. On narrow screens keep rank, name, a key stat, and form; hide secondary columns behind a "More stats" control (shown only when needed).
- Zone markers (qualification, relegation) use a coloured edge **and** a text legend. Colour is never the only cue.
- Highlight rows the user follows (subtle background, bold name, star) and always include them, even if they fall outside the default window.
- Default to a condensed view (top rows plus followed teams and their neighbours) with a "Show full table (N teams)" control.
- Form dots include the letter (W / D / L), not only colour. Show positive/negative values with an explicit sign (+11, −3) in addition to any colour.
- Show "Last updated" under each table, and provide loading skeleton, empty, and error states.
- **Integrity checks before shipping:** played = won + drawn + lost for every row; ordering matches the competition's tie-break rules; totals match the data source.
- Show only fields the data source actually provides. If a field is missing, hide it. Never display placeholders or invented values, and report which fields were available.

## 17. States, duplicates, and page length

- Every data block needs loading (skeleton), empty ("Add a player to follow"), error (with retry), and partial/stale states.
- A given item (e.g. a match) appears **once** per page region. If the same match qualifies for two sections (Today and Recent results), exclude it from one.
- Section titles must be distinct and describe their contents. Avoid near-identical names such as "My Leagues" and "From my leagues"; prefer "Leagues I follow" and "Matches from my leagues".
- Legends and hints reflect real states. If everything is followed, do not show a "Tap to follow" legend; show "Tap the star to unfollow".
- Manage page length: personalized and time-sensitive content first; configuration and discovery lower or collapsed ("More leagues", "About the data").
- Duplicate controls for the same action (a section-level Refresh next to a global Refresh) create confusion. Keep one, or make the section-level one clearly scoped.
- Copy is plain English, consistent, and free of internal terms ("snapshot", "validated", "provider").

## 18. How an AI assistant should execute a UI task

1. **Inspect first.** Read this document and the relevant page/component, styles, tokens, routing, state, and test files. Understand the original functionality.
2. **Find the root cause.** Identify the actual DOM/layout source of misalignment, overflow, scrolling, or duplication. Do not patch screenshots with arbitrary offsets.
3. **Choose the smallest sufficient change.** Reuse components and styles; avoid redesigning unrelated areas.
4. **Preserve behavior.** Keep calculations, saved data, navigation, historical seasons, snapshots, accessibility, and existing user actions intact.
5. **Avoid fabricated content.** Never hardcode screenshot values, drivers, dates, rankings, rates, finance totals, or assumptions into production UI.
6. **Verify visually.** Check actual browser output, not just CSS source or a passing unit test. Compare intended before/after behavior.
7. **Test interactions.** Check typing, save/restore, dropdowns, menus, sorting, modals, touch/keyboard, scrolling, and unusual content lengths.
8. **Run existing tests.** Add focused regression coverage for changed behavior and mathematical edge cases; run build/lint as appropriate.
9. **Report concretely.** Explain what changed, what was tested, and any remaining known limitations. Do not claim visual completion without verifying the actual UI.

### Change-safety rules (prevent "fix one thing, break another")

- **One block per request.** Treat a request as scoped to the named section or component. Do not change unrelated sections, and say so if you noticed something elsewhere instead of silently editing it.
- **Regression sweep after every change.** Re-check sibling components that share the same component, grid, or token: card heights, alignment, truncation, spacing, and dark/light contrast.
- **Worst-case content test.** Re-test with the longest names, the longest tags, the largest numbers, a missing field, and the narrowest supported width.
- **Do not execute literally when the result is worse.** If a requested tweak (bigger text, truncation, new column count) makes the layout worse, adjust to the intent, explain the trade-off, and show the alternative.
- **Self-audit report.** End with a short list of anything you noticed but did not change (suspicious data, inconsistent spacing, possible bugs), instead of presenting the work as flawless.
- **Verify data claims.** Where numbers are displayed, check the arithmetic and ordering against the source before reporting completion.

### Definition of done — mandatory acceptance checklist

- [ ] Visual hierarchy is clear: main result/action stands out, secondary detail is secondary.
- [ ] No excessive card height, unnecessary blank regions, or repetitive full-size labels.
- [ ] Page widths, padding, gaps, and component alignments remain consistent while navigating.
- [ ] No **unwanted** page-level horizontal scroll or clipped interactive content.
- [ ] Natural scrolling works; there are no unnecessary nested scroll regions or distracting default bars.
- [ ] Intentional scroll regions preserve wheel, trackpad, touch, keyboard, and discoverability.
- [ ] Layout adapts at 360/390/768/1024/1440px and sidebar-expanded/collapsed states.
- [ ] Currency values, long names, dates, flags, labels, and buttons render without awkward truncation/overlap.
- [ ] Dialog focus, position, close behavior, scroll lock, and background restoration work correctly.
- [ ] Data displays distinguish actual, cached, estimated, forecast, and hypothetical states.
- [ ] No existing calculations, persistence, records, interactions, or accessibility features were lost.
- [ ] Screenshots or actual rendered-browser inspections confirm the intended visual improvement.
- [ ] Relevant tests/build checks pass, or failures and limitations are stated explicitly.
- [ ] Longest names/tags/values were tested; nothing is truncated into an unidentifiable stub, and tags never wrap or push content.
- [ ] Spacing uses the shared scale; headings are closer to their own content than to the previous section.
- [ ] Hover/selected/focus states do not change component size; no layout shift.
- [ ] Cards of the same type share one component and equal heights within a row; no single orphan card in a grid.
- [ ] Icons with meaning have a legend or tooltip; essential info is not tooltip-only.
- [ ] Floating layers are opaque, layered above content, never push layout, and work on touch and keyboard.
- [ ] Animations use transform/opacity only, respect reduced motion, and are limited to emphasized items.
- [ ] No duplicated items or near-identical section titles; truncated lists say "Showing X of Y".
- [ ] Table/list data was checked (totals, ordering, signs); missing fields are hidden rather than faked.
- [ ] Sibling sections were re-checked after the change, and anything noticed but not changed is reported.

---

## Suggested instruction for AGENTS.md / coding-agent project instructions

Place **this file in your repository** (e.g. `docs/LifeCalc_UI_UX_Design_Guidelines.md`) and add the following to the coding agent's main project instructions:

```md
Before implementing or modifying any LifeCalc UI, read
`docs/LifeCalc_UI_UX_Design_Guidelines.md` and follow its applicable
principles and Definition of Done. Preserve existing functionality,
use shared design tokens, verify actual browser behavior at multiple
widths, and avoid cosmetic-only overflow fixes. When a requested
change conflicts with these guidelines, explain the trade-off.
```

**Reminder:** The rules are quality guardrails, not permission to make broad unsolicited redesigns. Complete the user-requested task first, with changes proportionate to its scope.
