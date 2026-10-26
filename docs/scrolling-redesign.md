# Scrolling architecture

The application uses native document scrolling for ordinary content. The shared
`src/components/common/scrolling.css` loads after component styles and defines
theme-aware scrollbar tokens and three opt-in treatments:

| Treatment | Use |
| --- | --- |
| Document | Hidden scrollbar chrome, native document overflow and input. No reserved gutter in quiet mode. |
| `scrollbar-subtle` | 6px themed thumb in Chromium/WebKit, standard thin in Firefox; transparent track, stronger hover/focus; long panels, menus and wide tables. |
| `scrollbar-hidden` | Sidebar navigation and WDC scrollers. Sidebar has directional controls when it overflows. Wheel, touch and keyboard remain native. |
| `scrollbar-native` | Explicit native appearance; also retained for native selects and textareas. Forced colors and increased contrast restore native chrome for every treatment. |

The WDC panes and document have no scrollbar gutter in quiet mode. They reserve
a native gutter only in increased contrast, forced colors, or the persisted
"Show scrollbars" preference (sidebar footer / mobile More menu). Classic native
space remains reserved while dialogs lock the page. The lock helper checks the
actual computed gutter instead of inferring it from browser feature support.
There is no application-wide horizontal overflow suppression.

## Follow-up root cause investigation — 12 October 2026

The earlier implementation left the document styled as `thin`, rather than
hiding its chrome. Real Chromium 154.0.8037.99 measurements showed a **10px**
viewport gutter despite `::-webkit-scrollbar` computing to **6px**. The same
conflict affected `.f1-wdc-config` and `.f1-wdc-results`: standard non-auto
`scrollbar-width` / `scrollbar-color` override WebKit pseudo-element styling, so
Windows rendered native thin bars with arrow buttons. The rules were loaded
and matched; this was not a missing stylesheet or missing component class.

The previous screenshot verification also had a blind spot: Playwright's
headless Chromium defaults include `--hide-scrollbars`. The scrolling config
now removes that argument. The audit saves **viewport** screenshots, because
full-page screenshots alone are not reliable evidence of scrollbar chrome.

The actual DOM audit found:

| Element | Before | After |
| --- | --- | --- |
| `html` (`document.scrollingElement`) | Sole ordinary page scroller; `thin`, `stable`, 10px viewport gutter | Native `overflow-y:auto`; hidden chrome; no gutter in quiet mode |
| `body`, `#root`, `#root > main`, `#workspace-panel.app-content`, page wrappers | Natural full content height; computed `overflow:visible`; no competing page scroller | Explicit natural flow remains; no bounded app/page scroller added |
| `aside.app-sidebar` | Final CSS already overrode an older `overflow-y:auto` declaration | Removed the old declaration at its source; navigation alone scrolls |
| `.sidebar-navigation > .sidebar-nav` | `overflow-y:auto`, `scrollbar-width:none` | Same hidden, focusable scroller with up/down cues |
| `.mobile-more-sheet` | Final CSS overrode older media-query declarations for `display:block; overflow-y:auto` | Removed competing outer-scroller declarations at source; fixed heading and contained grid |
| `.mobile-more-grid`, `.quick-actions-menu`, `.holding-row-menu` | Subtle class matched but used OS thin scrollbar rendering | Actual scrolling element uses the exclusive WebKit 6px path in Chromium |
| `.f1-wdc-config`, `.f1-wdc-results` (desktop) | Two intentional independent scrollers, 10px native gutters | Two independent native scrollers with `scrollbar-hidden`; no visible bars or reserved gaps |
| `.f1-wdc-workspace` (below 1000px), `.f1-wdc-data-details > div` | Primary workspace / expanded metadata with subtle chrome | Hidden chrome on the actual overflow elements; stacked child panes grow naturally |
| `.f1-track-modal-body`, `.f1-track-tooltip` | Intentional bounded regions with subtle class | Same regions, corrected 6px Chromium rendering |
| `.snapshot-table-scroll`, `.commitment-schedule-table-wrap`, `.table-scroll`, `.f1-table-scroll` | Horizontal regions with subtle class; ordinary schedules already grew vertically | Corrected 6px horizontal rendering; no added vertical card scroller |
| `textarea`, `select`, `.scrollbar-native` | Native controls | Retain native appearance |

No duplicate ordinary page scrollbar was reproduced in this checkout. In the
WDC screenshot the two bars belonged to **different** panels; the background
document was locked. Its old stable gutter also left a strip at the right of the
viewport while locked. Quiet mode removes that strip. The audit explicitly
checks for vertical overflow in ordinary page descendants and records all
overflow candidates, including containers that fit and do not currently scroll.

The Chromium/WebKit branch now resets standard properties to `auto` **on the
subtle scrolling elements themselves**, then styles their pseudo-elements.
Hidden document/navigation/WDC chrome uses both standard `none` and the WebKit
fallback. All custom pseudo-element rules are scoped to quiet normal-contrast
mode. Simply reverting those properties still creates custom scrollbars with
transparent default parts in Chromium; the screenshots exposed that during
verification. Native controls, explicit visibility, forced colors and increased
contrast now match **no** custom pseudo-element rules, restoring actual visible
native bars. No wheel/touch handlers or custom scrolling
engine were introduced. `ScrollRegion.tsx` already puts the treatment on its
actual inner overflow element; its structure did not need another utility.

Windows' "Always show scrollbars" setting has no web media query; the explicit
app preference supplements detectable contrast settings. It applies before
first paint, persists locally, and restores native bars throughout the app.
The user's follow-up screenshot explicitly rejected even the smaller WDC
thumbs, so all four WDC overflow elements now use the existing hidden treatment.
Their independent scrolling architecture is preserved.

### Screenshot and computed-style evidence

`outputs/scrollbar-audit/before/{desktop,mobile}/` contains the original rendered
bars and `computed-styles.json`. `after/{desktop,mobile}/` contains both themes
for Finance, snapshots, Goals, Travel, Parking Saman, F1 and WDC, plus short mobile
menu and horizontal history captures. `wdc/` captures the Kimi dialog and both
panes scrolled to the end. `accessibility/` contains native-mode, forced-color
and increased-contrast screenshots. The JSON includes root wrappers, dimensions, computed overflow,
standard and WebKit scrollbar properties, viewport gap, and scrolling element.

Verified on Windows Chrome/Chromium 154 in both headless and headed windows with
scrollbar chrome enabled, plus Chromium touch emulation. Opera GX itself was not available to launch in this
environment; this is a Chromium rendering verification, not a claim of testing
the user's Opera GX profile, extensions, or live deployment. Technical reference:
[Chrome scrollbar styling](https://developer.chrome.com/docs/css-ui/scrollbar-styling).

## Context audit

| Area | Scrolling decision |
| --- | --- |
| Home, growth projections, finance accounts in both modes | Natural document flow; cards do not create vertical scroll regions. |
| Purchases and commitments | Expanded payoff schedules grow with the page. Only genuinely wide table columns scroll horizontally. Existing expand/collapse remains available. |
| Monthly snapshots | Bounded horizontal table; sticky identifying column, native keyboard access, thin scrollbar and position-aware column controls. |
| Commute | Comparison labels wrap inside equal-width columns rather than forcing a wide page. Shared horizontal containment remains available if needed. |
| Travel, Goals, Parking Records/Analysis, Work Log | Natural page flow and existing responsive grids. Removed the obsolete bounded parking-month list style. Native form controls retain native scrolling. |
| F1 dashboard, drivers, teams, calendar, results | Natural page scrolling; existing responsive standings/results avoid unnecessary table scrolling. Wide table fallback uses shared subtle styling. |
| Desktop WDC | Preserve separate, focusable configuration/results scrollers with hidden chrome in quiet mode. Expanded tables follow their panel rather than adding another vertical scroller. |
| Mobile/tablet WDC | One primary workspace scroller; stacked panels expand naturally, header/close/navigation stay visible. Snapshot metadata has a small, separately bounded, focusable region only when expanded. |
| Circuit dialog | One focusable content scroller below its fixed heading/close controls. Informative hover previews are viewport-bounded. |
| Short-screen sidebar | Navigation scrolls independently with hidden chrome and responsive up/down controls. Brand and theme remain visible. Full sidebar and icon rail share this structure. |
| Mobile More menu | Fixed header/close and a single contained, focusable grid scroller. |
| Quick Add and account menus | Viewport-aware placement and available height; subtle native scrollbars. Scrolling within a menu does not reposition or dismiss it. |

`ScrollRegion` observes size and native scroll events to show only directions
that contain additional content. It never handles wheel/touch events or replaces
browser scrolling. Controls disappear when content fits, retain their row while
switching direction, and move focus to the region before reaching an edge.

`scrollLock.ts` shares reference-counted overlay locking, preserves inline
styles, and prevents native dialog autofocus from moving the background page.
Closing a dialog restores its page position; navigating from the mobile menu
keeps the destination route's position. Route changes use instant positioning;
in-page edit/anchor scrolling respects reduced motion. Parking editor focus now
runs after the editor mounts with cancellation on cleanup. Page-level navigation
shortcuts are suspended while focus is inside a modal, including its new keyboard
scroll regions.

## Verification

Run `npx playwright test --config playwright.scrolling.config.ts` for the affected
desktop/mobile suites. Tests cover responsive modules and themes, long names and
large balances, account expansion, page overflow, absence of internal vertical
card scrolling, scroll cues at both edges, short-screen menus/sidebar, modal
position/width stability, keyboard and native touch scrolling, contrast modes,
and the existing F1 calculation/editing interactions. Screenshots are saved under
`outputs/scrolling/` and the existing module screenshot locations.

The parking SQLite integration check intentionally uses its own isolated server:
`npx playwright test --config playwright.parking.config.ts --grep "CRUD persists provenance"`.
The shared suite excludes that check so it cannot write to the normal app database.

Run `npm run test:unit`, targeted ESLint, and `npm run build` for the remaining
checks. Browser touch tests use Chromium device emulation; physical-device and
other-browser checks are still useful before release.
