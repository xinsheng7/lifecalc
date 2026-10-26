# F1 championship dashboard and WDC workspace

The previous overview gave four statistics equal space, split the championship timeline into tall cards, and placed final standings ahead of a long race editor. Scenario navigation mixed features and presets. Race expansion used ambiguous symbols, and hypothetical title messages could sound unconditional.

## Implemented design

- Three compact overview metrics emphasize remaining GPs, available points, and contenders. Sprint information appears on one supporting line, including when none remain.
- A combined championship timeline explains the optimistic clinch assumptions and distinguishes the final scheduled session from a predicted decider. The run-in shows remaining points and the minimum whole-point lead; the underlying condition is a strictly greater lead.
- Contender cards retain portraits, team logos, and team colors. Current points, ceiling, and gap align consistently. All progress bars use the leader's possible final total as their shared scale, with a visible solid/striped/unfilled legend and a warning that individual ceilings cannot all happen together. A compact standings view is available; eliminated drivers remain collapsed.
- Desktop simulation uses independent configuration and live-results columns. Below 1000px it becomes a full-screen workspace with one content scroller. The title, close button, selected-driver verdict, projected points, and feature navigation remain outside the scrolling content.
- Scenario Builder and Points Requirements are feature tabs. Win All, Minimum Required, Rivals Score Too, Win on Countback (when attainable), and Custom Results remain distinct presets/modes. All existing target examples remain loadable.
- Explicit Edit results controls expose one race editor at a time. Occupied scoring positions swap through the existing engine. Individual resets restore the loaded preset for that event; resetting the whole scenario requires confirmation.
- Live results identify the simulated champion, final points, winning margin or verified win-countback route, and the selected driver's outcome. Standings separate current, gained, final, and GP wins, with compact rows when space is limited. Deeper ties remain explicitly unresolved.
- The opened standings/calendar snapshot remains stable through background updates and incomplete refreshes. Check for newer data reuses the existing refresh flow. Changed calculation inputs expose an explicit, confirmed rebuild; updated check timestamps alone do not invalidate edits. The snapshot check time is visible, with both resource check times in data details.

## Calculation boundaries

The existing scenario and title engines are preserved. The model assumes full race and sprint points, excludes fastest-lap bonuses for 2025 onwards, and only resolves countback when verified GP wins prove the result. It does not invent missing second-place finishes or deeper race/qualifying countback. Earlier-season browsing remains available; the existing calculator restriction to 2025 onwards remains explicit. Reduced points, cancellations, penalties, and future driver changes are outside the scenario model.

Season wording and links were checked against the [FIA regulations](https://www.fia.com/regulation/category/110) and the [2026 general provisions](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_a_general_provisions_-_iss_02_-_2026-02-27.pdf). No live standings are embedded in production code.

## Validation

- Unit regression coverage includes missing/invalid finishes, position swaps, fractional existing points, recalculation, sprint/GP distinctions, 2025/2026 scoring, race-win ties, unknown win totals, zero-point messaging, event resets, and snapshot rebuilds.
- Browser coverage exercises dashboard and workspace layouts in light/dark themes at 360, 390, 768, 1024, and 1440px, plus 844×390 mobile landscape. It checks horizontal containment, fixed controls while editing, tab-state retention, snapshots, and sticky F1 navigation placement.
- Run `npm run test:unit`, `npm run build`, and `npx playwright test --config playwright.f1.config.ts`. The F1 browser config uses port 3011 to avoid interfering with the normal development server and limits browser workers to two.
- Reviewed screenshots are available in `outputs/f1-redesign/`.
