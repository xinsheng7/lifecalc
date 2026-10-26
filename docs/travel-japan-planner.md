# Japan trip planning

The Travel module retains its budget calculator, currency conversion, presets,
regional transport comparison, saved trip management and financial insights.

- Flight details record the departure airport, Japan arrival airport, Japan leaving
  airport and optional return airport. Other destinations accept free-form airport
  names. Arrival and leaving airports can differ.
- Cost distribution now includes an accessible doughnut / pie chart. It uses the
  calculator's MYR totals, including the safety buffer, and updates while editing.
  The existing category legend and allocation bar remain available.
- `/travel/itinerary` provides a Japan planner with 22 supported places. Search
  English, Chinese or Japanese aliases, add repeat visits, reorder using buttons,
  enter nights and multiline notes, and undo a removed stop for eight seconds.
- The map highlights ordered city connections and eight supported Japan airports.
  Fit route, All Japan, zoom and individual stop focus work without map API keys
  or external tile requests. Airport transfers connect through their gateway city.
- Each leg offers reference transport suggestions and an external route / time
  lookup (or flight comparison). Nights are compared with the budget's nights;
  itinerary changes do not overwrite expenses or budget duration.
- The itinerary belongs to each saved trip. Duplication, reload, backup export and
  backup import preserve its fields. Older data opens with an empty itinerary.

## Data and limits

Reference connections cover the main Shinkansen corridors, Kansai local trains,
selected regional connections, and flight suggestions for Sapporo and Okinawa.
The network follows the user's stop order and chooses among reference corridors
by geographic length; it is not a live timetable, fare comparison, or exhaustive
route optimizer. Lines on the map are schematic connections, not exact tracks.
Transport suggestions do not automatically add costs to the budget. Airport
transfer mapping requires one of the supported Japan airport codes.

Reference guides reviewed on 18 Oct 2026:

- [JNTO Shinkansen](https://www.japan.travel/en/plan/getting-around/shinkansen/)
- [JNTO Osaka and Kansai access](https://www.japan.travel/en/destinations/kansai/osaka/)
- [Official Nara access](https://www.visitnara.jp/travel-to-nara/)
- [JNTO airport access](https://www.japan.travel/en/plan/airport-access/)
- [JNTO domestic flights](https://www.japan.travel/en/plan/getting-around/domestic-air-travel/)

`src/data/japanOutline.json` contains Japan's exterior polygon rings extracted
from Natural Earth's 1:50m admin-0 countries GeoJSON, rounded to four decimal
places. Downloaded on 18 Oct 2026 from the
[Natural Earth source repository](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson).
Natural Earth data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/).

## Verification

Travel browser tests isolate all writes from the user's SQLite database. They
exercise legacy actions, currencies, new airport and itinerary persistence,
duplicate-trip isolation, multilingual searches, repeat visits, island flight
suggestions and map controls. Layout checks cover 360, 390, 768, 1024, 1100 and
1440 CSS px, the app's wide and compact sidebar layouts, both themes, and 125%
page zoom. The original Travel checks additionally cover 320 and 480 CSS px.
Screenshots are emitted by `tests/e2e/travel.spec.ts`.

Unit regressions cover old-trip compatibility, itinerary backup round trips,
malformed data, all supported city pairs, route-specific transfers and chart
zero / single-category states.
