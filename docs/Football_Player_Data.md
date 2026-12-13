# My Players data

Checked against ESPN on 13 October 2026 for Kylian Mbappé, Lamine Yamal, Jude Bellingham, Vinícius Júnior and Erling Haaland.

The existing `/api/football` snapshot contains team fixtures and scores, not player data. The new `/api/football/players` endpoint adds ESPN player profiles, current team rosters and player match logs. Existing schedule and standings payloads are unchanged.

| Field | Audit result |
| --- | --- |
| Player ID and name | Available for all five |
| Team name and logo | Available for all five |
| Plain English position | Available for all five |
| Current season and league | Available for all five |
| Season goals and assists | Available for all five, including reported zeroes |
| Five recent appearances | Available for all five: opponent, match date, win/draw/loss, score, goals and assists |
| Full ESPN stats link | Available for all five |
| Player photograph | Absent in ESPN for all five. Optional portraits are separate: the user's selected local images and the retained FC Barcelona image for Yamal. |
| Current injury/suspension | No explicit injury/suspension reported for these five; tags hidden |

Totals and recent appearances cover the player's ESPN default league (La Liga or Premier League for these players), not all competitions. The section says this explicitly. Player search uses ESPN's soccer player search and supports players beyond the five defaults.

Provider endpoints:

- `https://site.web.api.espn.com/apis/common/v3/sports/soccer/all/athletes/{id}`
- `https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/teams/{team}/roster`
- `https://site.web.api.espn.com/apis/common/v3/sports/soccer/{league}/athletes/{id}/gamelog`
- `https://site.web.api.espn.com/apis/common/v3/search?query={name}&limit=20&type=player&sport=soccer`

The ESPN snapshot accepts source-supplied ESPN photos and links, and can also include a validated TheSportsDB photo as described below. The separate portrait catalog handles user-selected and official supplemental images. A red/yellow card count does not imply a current suspension. Only an explicit injured/suspended player status creates a tag. A missing stat never becomes zero. Five-dot form is shown only when five matches have enough data to determine contribution; newest is on the left, following the revised UI request. A legend explains the colours and each dot exposes the opponent, full date and goal/assist counts on hover, focus or tap. Match scores are shown from the player's team's perspective. The football badge is derived from a reported goal in a match whose start is within the previous 24 hours; the feed does not supply the exact goal timestamp.

Player and shared roster caches last 15 minutes. Requests share the existing provider concurrency/rate-limit controls; failures back off. Saved stats retain their successful retrieval timestamp on failure. Favourites use the existing storage client, preserve intentionally empty lists, enforce eight players and are included in version 11 backups. Older backups leave player choices unchanged.

Player requests take the next available provider slot ahead of background schedules, without exceeding the four-request limit or bypassing rate-limit cooldowns. The browser requests and publishes players individually, with a 65-second timeout per player; a slow or failed request cannot hide successful cards. This replaces the previous all-or-nothing batch with a 35-second browser timeout.

The rail shows only whole cards, with fixed previous/next controls, one-card steps, native touch/trackpad scrolling, keyboard arrows/Home/End, and mouse dragging that suppresses accidental card opens. Card height is 276px (previously 288px). Team and position share one row; the neutral position badge has a softly filled background. The gap before season stats is 12px on wider cards and adapts on narrow cards with status tags. Desktop shows at most three cards, growing to 290–310px each, with 20px between the arrows and the scroll window. At narrow widths the shared card width adapts to the available space. Ordering is explained once in the legend.

The title shows the actual saved-player count. Under the rail, an accurate range (for example, `Showing 2–4 of 6`) and clickable position indicators reveal additional saved players. Each indicator represents one possible overlapping window, not a disjoint page. The range and current indicator follow arrows, native scrolling, dragging, viewport changes and favourite removal. Indicators use neutral marks distinct from the goal/assist dots. When every saved player fits, unnecessary position indicators are hidden.

Match tooltips render outside the clipped rail, below the card when space permits and above it otherwise, keeping the season statistics uncovered. They include the source-derived team score, opponent, date and player contributions. The player modal has one profile header, 68px match rows under normal content, bold scores and labelled, subdued win/draw/loss badges. Goal/assist dots remain a separate player-contribution indicator.

Run the opt-in real-data cold-start check with `FOOTBALL_LIVE_TEST=1` and `playwright.football.config.ts` against `tests/e2e/football-players-live.spec.ts`. It leaves football API responses unmocked and saves screenshots at all five required widths.

Saved players can be reordered in **Edit my players** using the handle beside each name. The whole row follows mouse or touch movement while neighbouring rows slide aside to preview the destination. A subtle slot marks the insertion position, and the dialog scrolls near its edges. Slot calculations use untransformed layout positions to prevent oscillation while neighbours animate; only a completed drop saves the new order. Escape or a cancelled pointer gesture restores the original layout and leaves the saved order intact. Neighbour transitions respect reduced motion. A focused handle also supports Up/Down and Home/End, preserves focus after moves and announces the new position. Suggestions and search results retain follow controls without reorder handles. Order uses the existing favourite-player storage and backup format, updates the card rail immediately and survives reload. The stats request key depends on the set of player IDs, so moving a player does not refetch stats.

## Optional portraits

For players without an ESPN headshot, the server also searches TheSportsDB for a portrait. It accepts an image only when exactly one result matches the full player name, current team and soccer sport, and the image URL is on TheSportsDB's image host. Cutouts are preferred over thumbnails. Existing selected and official portraits continue to take precedence. The lookup has a short timeout and does not mark ESPN statistics as failed if photos are unavailable. The player details link to TheSportsDB when its image is used. A missing match or an unavailable image still leaves the player card usable without a photo.

Yamal retains the verified FC Barcelona portrait. The user's five supplied PNG originals are stored in `public/football/players` and mapped in the confirmed upload order: Michael Olise, Erling Haaland, Vinícius Júnior, Jude Bellingham, Kylian Mbappé. Existing catalog portraits take precedence for now; other players use ESPN photos when available, then a matched TheSportsDB image. Olise's portrait is available when he is followed; existing saved favourites are preserved. No statistics or team identity are inferred from photos. Broken images hide completely, without a silhouette or initials placeholder.

Portraits use the same transparent 36px circle at every width, beside the name on wider cards and above it on narrow cards. Per-asset CSS crops frame the head without modifying uploaded originals. This does not change card height, calculations, the provider request queue or the saved favourites. The player modal provides a source link for external official portraits, without attributing uploads to a third party.

Player card summaries and modal match history use explicit Malaysia calendar dates (for example, 4 Oct), including the year for matches outside the current year. Match hover details retain the full date. Other sections keep their existing date labels.

## Extended list statistics
The player list shows league-season appearances (Apps), minutes played (Min), goals per 90 minutes (G/90), and yellow cards (YC) alongside goals and assists. Roster totals use the same existing season/team checks. G/90 is goals * 90 / reported minutes, shown to two decimals and sorted without intermediate rounding; unavailable or zero minutes produces an em dash. Optional fields preserve older cache compatibility. ESPN's inspected roster currently provides appearances and yellowCards but not minutesPlayed, so Min and G/90 remain unavailable unless the provider supplies minutes. Never infer minutes from appearances or season totals from the five recent matches.


### Shots replace unavailable minute-based columns
Live checks of Mbappe, Yamal, Haaland, Bellingham, Kane, Palmer and Olise confirmed no minutesPlayed field in their current ESPN rosters; all seven supply totalShots and shotsOnTarget. The list now displays Shots and SOT instead of Min and G/90. Both are reported league-season counts, use the existing season/team validation, preserve zero, and show an em dash if unavailable. Optional minutesPlayed remains compatible with old caches.


## Responsive list and yellow-card game history
The Football list removes the star action column. Row context menus support right-click and Shift+F10, Escape dismissal, and removal; Edit my players remains the touch alternative. Secondary statistics collapse in order as the actual content container narrows: SOT, Shots, Apps, YC, then Assists. Goals remain visible and player details expose every season statistic.
Yellow-card tooltips use the season/team/league-scoped ESPN game log, independent of the last-five form preview. Records show dates, opponents and card counts. Completeness requires reported match counts to reconcile with the season total; missing or partial history is labeled. Tooltips show up to five games, with full history in player details. Older caches remain compatible.

