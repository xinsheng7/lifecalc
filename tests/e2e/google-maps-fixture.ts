import type { Page } from '@playwright/test';

/** SDK contract fixture, not real Google map tiles or live Places results. */
export async function mockGoogleMaps(page: Page) {
  await page.route('https://maps.googleapis.com/**', route => route.fulfill({ contentType: 'text/javascript', body: `
    window.__googleMapFixture = { maps: 0, fetches: [], markers: [], options: [] };
    class LatLng { constructor(value) { this.value = value; } toJSON() { return this.value; } }
    class Bounds { extend() { return this; } }
    class FixtureMap {
      constructor(element, options) { this.element = element; this.center = options.center; this.zoom = options.zoom;
        window.__googleMapFixture.maps++; window.__googleMapFixture.options.push(options);
        const caption = document.createElement('div'); caption.textContent = 'Google Maps SDK test double';
        caption.style.cssText = 'padding:12px;font-size:12px;color:#111;background:#eee'; element.append(caption);
        element.style.background = 'repeating-linear-gradient(35deg,#dfe9e2,#dfe9e2 30px,#e9efeb 30px,#e9efeb 60px)';
      }
      fitBounds() { this.zoom = 5; }
      setCenter(value) { this.center = value.toJSON ? value.toJSON() : value; }
      panTo(value) { this.setCenter(value); }
      getCenter() { return new LatLng(this.center); }
      setZoom(value) { this.zoom = value; }
      getZoom() { return this.zoom; }
      getBounds() { return { south: 34, north: 36, west: 135, east: 140 }; }
      addListener() { return { remove() {} }; }
    }
    class Polyline { constructor(options) { this.options = options; } addListener() { return { remove() {} }; } setMap() {} }
    class Marker extends HTMLElement {
      constructor(options) { super(); this.setAttribute('role','button'); this.tabIndex = 0; this.setAttribute('aria-label',options.title); this.position = options.position; this.title = options.title;
        this.style.cssText = 'position:absolute;z-index:1;left:' + (12 + options.position.lng % 7 * 10) + '%;top:' + (22 + options.position.lat % 5 * 10) + '%;cursor:pointer';
        this.addEventListener('click', () => this.dispatchEvent(new Event('gmp-click')));
        this.addEventListener('keydown', event => { if(event.key === 'Enter') this.dispatchEvent(new Event('gmp-click')); });
        this.map = options.map; window.__googleMapFixture.markers.push(this);
      }
      set map(map) { if(map) map.element.append(this); else this.remove(); } get map() { return null; }
    }
    customElements.define('fixture-google-marker', Marker);
    class Place {
      constructor({id}) { this.id = id; this.displayName = 'Fixture Asakusa sight'; this.formattedAddress = 'Fixture address, Tokyo, Japan'; this.location = new LatLng({lat:35.7148,lng:139.7967}); this.attributions = [{provider:'Fixture provider',providerURI:'https://example.com/attribution'}]; }
      async fetchFields({fields}) { window.__googleMapFixture.fetches.push({id:this.id,fields}); if(this.id === 'unavailable') throw new Error('Fixture unavailable'); return {place:this}; }
    }
    class Autocomplete extends HTMLElement {
      constructor(options) { super(); this.options = options;
        const root = this.attachShadow({mode:'open'}), input = document.createElement('input'), button = document.createElement('button');
        input.setAttribute('aria-label','Find hotels, stations and sights in Japan'); input.placeholder = 'Search places'; input.style.cssText = 'box-sizing:border-box;width:100%;min-width:0;height:44px;font:16px system-ui';
        button.textContent = 'Choose fixture place'; button.style.cssText = 'height:44px;width:100%'; button.hidden = true;
        input.addEventListener('input', () => button.hidden = !input.value);
        button.onclick = () => { const event = new Event('gmp-select'); event.placePrediction = {toPlace:()=>new Place({id:'fixture-asakusa'})}; this.dispatchEvent(event); button.hidden = true; };
        root.append(input, button);
      }
    }
    customElements.define('gmp-place-autocomplete', Autocomplete);
    window.google = { maps: { LatLngBounds: Bounds, event: {trigger() {},clearInstanceListeners() {}}, importLibrary: async name => {
      if(name === 'maps') return {Map:FixtureMap,Polyline}; if(name === 'marker') return {AdvancedMarkerElement:Marker}; if(name === 'places') return {PlaceAutocompleteElement:Autocomplete,Place};
    } } };
    const callback = new URL(document.currentScript.src).searchParams.get('callback'); window[callback]();
  ` }));
}
