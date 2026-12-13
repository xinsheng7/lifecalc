# Embedded Travel map

Travel → Japan itinerary opens a Leaflet map using OpenStreetMap tiles. There is
no setup screen, billing account, API key or sign-in step. Saved cities and airports
are pinned automatically. Destination search uses the existing bilingual city
catalogue, so searching and focusing a city does not call a paid search service.

Pins open the existing destination preview/editor. Search can focus a saved stop
or preview a supported city before Add to route. Planned connections, day filters,
Explore cities, keyboard/touch controls and expanded mode remain available. Map
view survives expanding/collapsing. Budget values and stored trip records are
unchanged. Route overview is available as a manual/offline fallback, and is shown
automatically if map tiles cannot load.

Street tiles require internet access. Browser HTTP caching is used normally;
there is no tile scraping, prefetching, offline download or service-worker tile
cache. Attribution stays visible. Automated browser tests use local tile fixtures
instead of sending pan/zoom traffic to the community tile servers. Live map
imagery is verified separately in the visible browser.

For larger deployments, a different tile provider can be selected with
`VITE_TRAVEL_TILE_URL`; update the map attribution for that provider as needed.
Google Maps/Places is optional and remains available when separately configured.
Google-sourced place coordinates are never plotted on the OpenStreetMap map.

Verification on 1 Nov 2026: live OpenStreetMap tiles and destination pins were
inspected in the visible browser, including at 390px. Automated checks cover
360/390/768/1024/1440px, both themes, key-free loading, search/add, destination
editing, keyboard activation, day filtering, camera preservation, offline
fallback and saved-data preservation. The 36 street/overview checks and 14
optional Google adapter checks passed (automated map requests use fixtures).
Production build and scoped ESLint passed; Leaflet loads in its own lazy chunk.

References: [Leaflet](https://leafletjs.com/examples/quick-start/),
[OpenStreetMap tile usage](https://operations.osmfoundation.org/policies/tiles/).
