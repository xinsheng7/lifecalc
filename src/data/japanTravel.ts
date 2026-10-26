import type { JapanItinerary } from '@/src/types/travel';

export interface JapanPlace {
  id: string;
  name: string;
  localName: string;
  region: string;
  lon: number;
  lat: number;
}

export const JAPAN_CITIES: JapanPlace[] = [
  { id: 'tokyo', name: 'Tokyo', localName: '东京 東京', region: 'Kanto', lon: 139.767, lat: 35.681 },
  { id: 'osaka', name: 'Osaka', localName: '大阪 大版', region: 'Kansai', lon: 135.498, lat: 34.702 },
  { id: 'kyoto', name: 'Kyoto', localName: '京都', region: 'Kansai', lon: 135.759, lat: 34.985 },
  { id: 'nara', name: 'Nara', localName: '奈良', region: 'Kansai', lon: 135.819, lat: 34.683 },
  { id: 'kobe', name: 'Kobe', localName: '神户 神戸', region: 'Kansai', lon: 135.195, lat: 34.691 },
  { id: 'nagoya', name: 'Nagoya', localName: '名古屋', region: 'Chubu', lon: 136.881, lat: 35.171 },
  { id: 'hakone', name: 'Hakone', localName: '箱根', region: 'Kanto', lon: 139.103, lat: 35.233 },
  { id: 'kawaguchiko', name: 'Kawaguchiko', localName: '河口湖 富士山 Mount Fuji', region: 'Chubu', lon: 138.769, lat: 35.498 },
  { id: 'yokohama', name: 'Yokohama', localName: '横滨 横浜', region: 'Kanto', lon: 139.622, lat: 35.466 },
  { id: 'nikko', name: 'Nikko', localName: '日光', region: 'Kanto', lon: 139.621, lat: 36.748 },
  { id: 'nagano', name: 'Nagano', localName: '长野 長野', region: 'Chubu', lon: 138.188, lat: 36.644 },
  { id: 'kanazawa', name: 'Kanazawa', localName: '金泽 金沢', region: 'Chubu', lon: 136.648, lat: 36.579 },
  { id: 'takayama', name: 'Takayama', localName: '高山', region: 'Chubu', lon: 137.251, lat: 36.141 },
  { id: 'okayama', name: 'Okayama', localName: '冈山 岡山', region: 'Chugoku', lon: 133.918, lat: 34.666 },
  { id: 'hiroshima', name: 'Hiroshima', localName: '广岛 広島', region: 'Chugoku', lon: 132.476, lat: 34.398 },
  { id: 'fukuoka', name: 'Fukuoka', localName: '福冈 福岡 博多 Hakata', region: 'Kyushu', lon: 130.421, lat: 33.590 },
  { id: 'nagasaki', name: 'Nagasaki', localName: '长崎 長崎', region: 'Kyushu', lon: 129.870, lat: 32.752 },
  { id: 'kumamoto', name: 'Kumamoto', localName: '熊本', region: 'Kyushu', lon: 130.688, lat: 32.790 },
  { id: 'kagoshima', name: 'Kagoshima', localName: '鹿儿岛 鹿児島', region: 'Kyushu', lon: 130.543, lat: 31.584 },
  { id: 'sendai', name: 'Sendai', localName: '仙台', region: 'Tohoku', lon: 140.882, lat: 38.261 },
  { id: 'sapporo', name: 'Sapporo', localName: '札幌 北海道 Hokkaido', region: 'Hokkaido', lon: 141.350, lat: 43.069 },
  { id: 'naha', name: 'Naha / Okinawa', localName: '那霸 那覇 冲绳 沖縄', region: 'Okinawa', lon: 127.680, lat: 26.212 },
];

export const CITY_BY_ID = Object.fromEntries(JAPAN_CITIES.map(city => [city.id, city]));

export interface JapanAirport {
  code: string;
  name: string;
  cityId: string;
  lon: number;
  lat: number;
  transfer: string;
}

export const JAPAN_AIRPORTS: JapanAirport[] = [
  { code: 'NRT', name: 'Tokyo Narita', cityId: 'tokyo', lon: 140.393, lat: 35.772, transfer: 'Narita Express to Tokyo, or Keisei Skyliner to Nippori / Ueno; choose for your hotel location.' },
  { code: 'HND', name: 'Tokyo Haneda', cityId: 'tokyo', lon: 139.780, lat: 35.550, transfer: 'Keikyu trains or Tokyo Monorail, with onward city rail connections.' },
  { code: 'KIX', name: 'Osaka Kansai', cityId: 'osaka', lon: 135.244, lat: 34.435, transfer: 'Nankai trains for Namba or JR airport services for Tennoji / Osaka; Haruka also serves Kyoto.' },
  { code: 'ITM', name: 'Osaka Itami · domestic', cityId: 'osaka', lon: 135.438, lat: 34.785, transfer: 'Airport limousine bus, or Osaka Monorail with a connecting train.' },
  { code: 'NGO', name: 'Nagoya Chubu Centrair', cityId: 'nagoya', lon: 136.805, lat: 34.858, transfer: 'Meitetsu airport trains to Meitetsu Nagoya.' },
  { code: 'FUK', name: 'Fukuoka', cityId: 'fukuoka', lon: 130.451, lat: 33.586, transfer: 'Subway from the domestic terminal to Hakata; international arrivals need the terminal shuttle first.' },
  { code: 'CTS', name: 'Sapporo New Chitose', cityId: 'sapporo', lon: 141.692, lat: 42.775, transfer: 'JR airport train to Sapporo; allow time to reach the airport station.' },
  { code: 'OKA', name: 'Naha Okinawa', cityId: 'naha', lon: 127.646, lat: 26.196, transfer: 'Yui Rail monorail for central Naha; buses or rental car for destinations beyond the city.' },
];

export const EMPTY_JAPAN_ITINERARY: JapanItinerary = {
  departureAirport: '', arrivalAirport: '', exitAirport: '', returnAirport: '', stops: [],
};

// Reference connections, not live services or an exhaustive routing network.
export const JAPAN_TRAVEL_SOURCES = {
  rail: 'https://www.japan.travel/en/plan/getting-around/shinkansen/',
  local: 'https://www.japan.travel/en/destinations/kansai/osaka/',
  nara: 'https://www.visitnara.jp/travel-to-nara/',
  airports: 'https://www.japan.travel/en/plan/airport-access/',
  flights: 'https://www.japan.travel/en/plan/getting-around/domestic-air-travel/',
};
