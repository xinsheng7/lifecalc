# LifeCalc — UI/UX Design Guidelines

> **Project-wide instructions for coding assistants**  
> Version: 1.1 · Last updated: 2026-11-01  
> Scope: All existing and future LifeCalc pages, components, dialogs, dashboards, and responsive layouts.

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
- When the user approves a design or asks for a narrow refinement, treat its existing layout and visual choices as constraints. Do not add unrelated redesigns, animations, or new UI elements as part of a spacing fix.
- **First-pass edge spacing:** For every bordered card, table, dialog, and other content container, establish intentional left and right inner gutters before polishing details. Reuse the existing spacing token or component convention (for example, 16px where appropriate); account for nested padding and the visible edges of icons and text. Inspect both sides independently so content is not pressed against either border. Make the gutters visually balanced unless the design calls for asymmetry.

## 3. Responsive layout rules

**Design against the actual content container width** (including the space remaining after a sidebar), not just `window.innerWidth`.

- Use CSS Grid/Flexbox responsibly: wrap, stack, or change layout before content becomes cramped. Consider container queries for reusable card grids.
- Check `min-width`, intrinsic sizing, text wrapping, and long currency values. Flex/grid children may need `min-width: 0`.
- Avoid fixed pixel widths that cause clipping. Use appropriate minimums and maximums.
- Do **not** solve unwanted horizontal overflow by applying global `overflow-x: hidden`; fix the element causing overflow.
- Keep important text and inputs accessible; don't hide needed information just to remove a scrollbar.
- For long labels and names, use officially available abbreviations in compact contexts or allow graceful reflow. Do not blindly split names or truncate meaningful financial amounts.
- **Check long content on the first implementation and after every layout or content change.** Use representative longest names, team names plus logos and positions, status labels, scores, timestamps, numbers, and missing-data messages in the real component. Check whether they wrap, clip, overlap, change row/card height, or push adjacent elements out of alignment. Include the normal content width and smaller responsive widths.
- When a design expects a single line, size the content area for realistic text and its neighboring icons before using `white-space: nowrap`; keep complete information accessible. At genuinely constrained widths, choose and verify an intentional fallback such as local horizontal scrolling or readable wrapping rather than clipping content or forcing an unreadable layout. Do not silently shorten important information to preserve a fixed height.
- On small screens, make deliberate content-order decisions: **summary → main task → supporting details**.
- Use multi-column layouts only when each resulting column remains readable. Reflow to two or one column based on usable space.
- In known six-contender F1 displays, a balanced **3 × 2** desktop grid is preferable to an awkward 4 + 2 arrangement when space allows. This is not a universal three-column rule for other counts.
- Avoid page-level horizontal scrolling. A genuinely wide data table may use **one clearly bounded local horizontal scroller** only if a responsive alternative would lose important meaning.
- Avoid floating action buttons obscuring data or controls; account for safe areas and bottom padding.

### Required viewport checks

Inspect at approximately **360, 390, 768, 1024, and 1440 CSS px**, plus intermediate widths where layouts switch. Test narrow portrait, landscape, expanded/collapsed sidebar, browser zoom, long names, and large numbers. A 900px-wide portrait screenshot is **not** a substitute for a real phone-width check.

### Tables and repeated cards: size from real content

- Define one shared set of column widths for table headers and body rows. Reserve space for the **whole cell**, including drag handles, avatars, team logos, gaps, external-link icons, padding, long names, and secondary details; an invisible-on-hover icon still occupies space unless the layout explicitly handles it.
- Do not treat text being present in the DOM as proof it is visible. Inspect the actual rendered text, clipping, wrapping, and hover/focus states with realistic long names, team names **with logos and positions**, missing data, and large values. Prefer complete text; if it cannot fit, allow deliberate wrapping or provide an accessible full-value alternative.
- Measure gutters from the visible content to the corresponding outer borders, accounting for icon hit areas, glyphs, cell padding, and nested containers. Compare both sides in the rendered UI; equal CSS padding alone does not prove visual symmetry. Check adjacent column gaps and header/value alignment in the same pass.
- Keep numeric headers and values aligned using the same column geometry; reserve sorting-indicator space so arrows do not shift labels or crowd neighboring columns. Use tabular figures where values are compared.
- Test desktop layouts at the **actual content width**, not only the viewport width. Preserve readable column minimums; where they cannot fit, use the existing local table scroller rather than compressing or clipping content. Verify there is no unnecessary horizontal scroll at the intended desktop width.
- For the same component in multiple states, reuse a common structure and compare its actual dimensions and element positions side by side. Include long and short names, badges present and absent, and loading, missing-data, live, scheduled, and completed states where applicable. Reserve space for optional content only when consistent alignment requires it.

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
- Position tooltips and popovers using their full layout dimensions, not bounds temporarily changed by an entrance animation. Keep them inside the viewport, prefer placement that leaves related content readable, and verify at edges, after scrolling, and at different widths. Keep full text and scores readable; provide focus, touch, and Escape behavior as appropriate.

### Vertical alignment — required verification before completion

Recurring defects observed in NBA UI: date text looked off-center inside a fixed-height sticky header, and an inline-grid countdown sat above the center of its table row because its inline baseline left extra space below it. A declaration such as align-items: center or vertical-align: middle did not prove that the rendered content was centered.

For every UI change affecting rows, headers, badges, icons, timers or controls:

- Identify the intended alignment container. Center a multi-line label/value block as one unit. For deliberate mobile reflow, measure against its assigned cell rather than an unrelated full-page or full-row midpoint.
- Inspect actual line-height, margins, padding, borders, inline baselines and the dimensions of the visible child. Fix the layout structure; do not compensate with arbitrary top offsets or translateY adjustments.
- Before reporting completion, run a focused browser regression test measuring the actual content and container bounding boxes. For intended exact centering, use a tolerance of at most 1 CSS px, allowing fractional rounding. Assert that measured targets exist and are visible so an empty selector cannot silently pass.
- Check approximately 360, 390, 768, 1024 and 1440 CSS px, including normal, hover/focus and applicable sticky states. Check single-line and label/value content, icons, long text and missing-data states relevant to the change.
- Inspect screenshots at real desktop and phone widths. Geometric box alignment does not by itself prove that text glyphs look centered.
- Recheck neighboring columns and controls. Do not say a UI fix is complete solely because compilation passes or a centering CSS rule exists. If browser/visual verification is unavailable, state that limitation clearly.

Reusable browser assertions live in tests/e2e/layout-assertions.ts. NBA date headers and 76ers countdown regression coverage lives in tests/e2e/nba-schedule-days.spec.ts.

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
- Give data colors, highlights, status badges, and sample-size warnings an unambiguous meaning through nearby text, a legend, or an accessible explanation. Do not rely on color alone or let a decorative accent look like an unrelated warning. Verify ties and missing data against the actual calculation.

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
- Keep manual ordering and statistical sorting clearly distinct: explain or disable conflicting drag controls while sorted, preserve the saved order, and provide a way back to it. Any visual reordering preview must match the eventual drop position and support cancellation.
- Add motion only where it improves feedback and does not obscure content, move table columns, or interfere with sorting, dragging, and links. Respect reduced-motion settings and preserve immediate access to the real data during loading and transitions.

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

## 10. Accessibility and usability standards

- Keyboard-accessible controls, focus visibility, semantic labels, and predictable Escape/close behavior.
- Appropriate contrast and non-color status cues; support reduced motion and high-contrast requirements.
- Comfortable touch targets (aim for around **44 × 44 CSS px** where feasible).
- All essential tooltip/hover content must be reachable by focus/tap, not hover alone.
- All interactive scrolling and drag operations need keyboard/touch access when relevant.
- Never make hidden content unreachable, trap focus incorrectly, or disable browser zoom.

## 11. How an AI assistant should execute a UI task

1. **Inspect first.** Read this document and the relevant page/component, styles, tokens, routing, state, and test files. Understand the original functionality.
2. **Find the root cause.** Identify the actual DOM/layout source of misalignment, overflow, scrolling, or duplication. Do not patch screenshots with arbitrary offsets.
3. **Choose the smallest sufficient change.** Reuse components and styles; avoid redesigning unrelated areas.
4. **Preserve behavior.** Keep calculations, saved data, navigation, historical seasons, snapshots, accessibility, and existing user actions intact.
5. **Avoid fabricated content.** Never hardcode screenshot values, drivers, dates, rankings, rates, finance totals, or assumptions into production UI.
6. **Verify visually.** Check actual browser output, not just CSS source or a passing unit test. Compare intended before/after behavior.
7. **Test interactions.** Check typing, save/restore, dropdowns, menus, sorting, modals, touch/keyboard, scrolling, and unusual content lengths.
8. **Run existing tests.** Add focused regression coverage for changed behavior and mathematical edge cases; run build/lint as appropriate.
9. **Report concretely.** Explain what changed, what was tested, and any remaining known limitations. Do not claim visual completion without verifying the actual UI.

For a reported visual defect, reproduce the specific screenshot or state first, then verify the **visible outcome**, not just the CSS property or a DOM text assertion. Compare before and after using representative neighboring elements and states. A passing build or a mocked-data browser test does not prove live API behavior; say what was actually checked and disclose any blocked validation. When changing a shared component, check its other callers for regressions.

### Definition of done — mandatory acceptance checklist

- [ ] Actual vertical alignment of changed text/icon/control blocks was measured in browser tests and checked in screenshots at desktop/mobile widths before claiming completion.
- [ ] Visual hierarchy is clear: main result/action stands out, secondary detail is secondary.
- [ ] No excessive card height, unnecessary blank regions, or repetitive full-size labels.
- [ ] Page widths, padding, gaps, and component alignments remain consistent while navigating.
- [ ] No **unwanted** page-level horizontal scroll or clipped interactive content.
- [ ] Natural scrolling works; there are no unnecessary nested scroll regions or distracting default bars.
- [ ] Intentional scroll regions preserve wheel, trackpad, touch, keyboard, and discoverability.
- [ ] Layout adapts at 360/390/768/1024/1440px and sidebar-expanded/collapsed states.
- [ ] Currency values, long names, dates, flags, labels, and buttons render without awkward truncation/overlap.
- [ ] Where applicable, visible table gutters, adjacent column gaps, header/value alignment, and long identity details including icons have been checked in the rendered UI.
- [ ] On the first pass and after changes, both visible inner edges of affected bordered containers have enough balanced spacing; long-content and missing-data examples have been checked for unintended second lines, clipping, overlap, and layout shifts.
- [ ] Where applicable, alternate card states and tooltip content/placement have been compared, including long names, optional badges, missing data, and viewport edges.
- [ ] Dialog focus, position, close behavior, scroll lock, and background restoration work correctly.
- [ ] Data displays distinguish actual, cached, estimated, forecast, and hypothetical states.
- [ ] No existing calculations, persistence, records, interactions, or accessibility features were lost.
- [ ] Screenshots or actual rendered-browser inspections confirm the intended visual improvement.
- [ ] Relevant tests/build checks pass, or failures and limitations are stated explicitly.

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

## Personal Finance Hub shared components

Use the data-first editing and shared presentation rules in [Finance_UI_System.md](Finance_UI_System.md). Reuse AppDrawer and ui-system tokens for new financial record forms; keep search, filters and chart exploration inline. Default views show saved data, and Add/Edit open the editor. Preserve original financial calculations and explicit actual-money confirmation.

## Approved application refinements — November 2026

- `src/components/common/application-layout.css` owns the shared page rhythm and compact presentation conventions. It loads after module styles. Use its `--app-title-size`, `--app-page-inset`, `--app-page-top`, and `--app-panel-radius` tokens rather than adding new page-specific header offsets.
- Home prioritizes financial summaries and renewals needing attention, then planning and sports. Keep the sandbox separate from saved plans.
- Goals opens with the outcome and a compact saved-plan summary. Individual settings expand on request; valid edits still save immediately. Unreserved Finance cash provides **coverage**, not an allocation. Reserve **funded** wording for allocated savings. Reset must be confirmed.
- Finance Accounts uses compact portfolio context above the holdings, while Overview retains the detailed summary. Planning tools use compact navigation. Mobile monthly breakdowns and embedded bill management expand on request; all monthly rows and editing actions remain reachable.
- Travel shows compact trip metadata and one primary header estimate. Category amounts and proportions are directly labeled. The interactive category chart remains available through its disclosure. Preserve currency equivalents, targets, presets, flight routes and all calculation assumptions.
- Workspace shortcuts must name navigation honestly. Use Add/Create only when the action begins that operation.
- Invalid numeric drafts retain the last valid calculated value and show an associated recovery message after blur; do not silently discard the invalid draft.
- `tests/e2e/ui-refinement.spec.ts` covers disclosure/edit/reset behavior, containment, shared gutters, measured vertical alignment, both themes and 200% layout zoom. Keep its storage fixture isolated from personal records.
- Avoid overusing middle dot separators (`·`) in new or updated UI copy; prefer layout spacing, line breaks, subtle grouping, badges/chips, or natural punctuation instead. Do not modify middle dots in existing untouched content unless explicitly requested.

