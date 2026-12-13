# Google Maps for Travel

Travel now opens an embedded OpenStreetMap street map with destinations pinned
automatically. **No account, API key or billing setup is needed for that map.**
The Route overview remains available when offline. This guide applies only to the
optional Google Maps/Places integration; its control is shown only when a Google
key has already been configured. No Google SDK is loaded by the default map.

## Connect a project

1. Create/select a [Google Cloud project](https://console.cloud.google.com/) and
   enable billing for Google Maps Platform.
2. Enable **Maps JavaScript API** and **Places API (New)**. This phase does not
   call Routes API or automatically price journeys.
3. Create a browser API key. Set its application restriction to **Websites**,
   allowing only the exact development/production origins you use, such as
   `http://127.0.0.1:3000/*`, `http://localhost:3000/*`, and your deployed HTTPS
   domain. Restrict the key to the two APIs above. This browser key is visible in
   requests by design; an environment variable does not make it a server secret.
4. Copy `.env.example` to `.env.local`, then set `VITE_GOOGLE_MAPS_API_KEY` there.
   Optionally set `VITE_GOOGLE_MAPS_MAP_ID` to your JavaScript map ID. Development
   uses Google's `DEMO_MAP_ID` if no map ID is supplied. Use your own map ID for
   production. Local environment files are ignored by Git.
5. Restart `npm run dev`. Open Travel → Japan itinerary → **Google Maps**.
   For a production build, configure the same Vite variables in the build
   environment and rebuild. Nothing in this task creates billing resources or
   deploys a version automatically.

Configure appropriate API quotas and billing alerts in Google Cloud. Map loads
and requested Places fields can have separate charges; see
[Google's billing documentation](https://developers.google.com/maps/documentation/javascript/usage-and-billing).
Expanding/collapsing the map reuses its map instance. Map gestures and itinerary
editing do not repeatedly fetch place details. Place details are held only in the
current map session's memory.

## What is available

- Numbered destination markers, airports, clickable schematic connections,
  city exploration, stop focus and the existing day filter.
- Japan-only Places Autocomplete for hotels, stations, sights and other places.
  Search results do not modify a trip until **Save place to itinerary** is used.
- Save to an existing destination and optionally a day within that destination.
  Reordering destinations preserves associations; days follow their destination.
- Edit personal labels and remove saved references in **Edit destination**.
  Destination edits remain drafts until Save changes.
- Expanded desktop maps place collapsible details beside the map. Phones use
  a single scrolling layout with a reachable Close map control. Unsaved labels
  and day choices survive expanding/collapsing the workspace.
- Existing budget calculations, manually entered journey estimates and route
  overview are independent of Google Maps. Lines remain schematic; there are no
  API-derived timetables, fares or verified routing in this phase.

Only the place ID, a local record ID, the user's label and optional day offset
are saved/exported. Google names, addresses, coordinates, photos and reviews are
not copied into trip storage or backups. Saved place details are fetched again
when the Google map is opened. A place ID link remains usable from the destination
editor without the embedded map. Days outside an edited stay are shown as
unscheduled rather than deleted. Missing place details never delete saved IDs.

Google's map attribution and search branding stay visible. Integration-specific
privacy and terms pages are served at `/google-maps-privacy.html` and
`/google-maps-terms.html` and linked from the Google map view.

References: [API key restrictions](https://developers.google.com/maps/api-security-best-practices),
[Autocomplete](https://developers.google.com/maps/documentation/javascript/place-autocomplete-new),
[Places storage and attribution](https://developers.google.com/maps/documentation/places/web-service/policies).

## Verification limits

A real Google Cloud project/key is required to verify Google's own tiles,
autocomplete predictions, authorization, billing and place coverage. Automated
SDK contract tests use a labelled mock and never make billed Google requests.

Verified on 1 Nov 2026: 36 focused unit tests, 26 existing itinerary/map browser
checks, and 14 Google adapter browser checks passed. Browser layout checks cover
360, 390, 768, 1024 and 1440 CSS pixels, plus both app themes. Build and scoped
ESLint passed. The existing production bundle-size warning remains. Screenshots
of the adapter use the clearly labelled SDK test double; they do not verify
Google's production map tiles or autocomplete service.
