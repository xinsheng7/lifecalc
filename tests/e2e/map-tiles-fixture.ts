import type { Page } from '@playwright/test';

/** Exercise real Leaflet rendering without automated requests to community tile servers. */
export async function mockMapTiles(page: Page) {
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/svg+xml', body:
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8eddf"/><path d="M0 40 256 210M30 0 180 256M0 150 256 70" stroke="#fff" stroke-width="12"/><path d="M0 40 256 210M30 0 180 256M0 150 256 70" stroke="#d8ca9f" stroke-width="2"/><text x="12" y="24" font-size="12" fill="#53654f">Map tile fixture</text></svg>' }));
}
