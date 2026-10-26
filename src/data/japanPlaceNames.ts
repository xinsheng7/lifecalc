import { CITY_BY_ID, JAPAN_CITIES } from '@/src/data/japanTravel';

// Display names are separate from multilingual search aliases and saved city IDs.
export const JAPANESE_CITY_NAMES: Record<string, string> = {
  tokyo: '東京', osaka: '大阪', kyoto: '京都', nara: '奈良', kobe: '神戸',
  nagoya: '名古屋', hakone: '箱根', kawaguchiko: '河口湖', yokohama: '横浜',
  nikko: '日光', nagano: '長野', kanazawa: '金沢', takayama: '高山',
  okayama: '岡山', hiroshima: '広島', fukuoka: '福岡', nagasaki: '長崎',
  kumamoto: '熊本', kagoshima: '鹿児島', sendai: '仙台', sapporo: '札幌', naha: '那覇・沖縄',
};

export function japanPlaceName(id: string) {
  return `${CITY_BY_ID[id]?.name ?? id}${JAPANESE_CITY_NAMES[id] ? ` · ${JAPANESE_CITY_NAMES[id]}` : ''}`;
}

export function isJapanDestination(destination: string) {
  if (/japan|日本/i.test(destination)) return true;
  if (Object.values(JAPANESE_CITY_NAMES).some(name => destination.includes(name))) return true;
  return JAPAN_CITIES.some(city => new RegExp(`\\b${city.id}\\b`, 'i').test(destination)
    || city.name.split(' / ').some(name => new RegExp(`\\b${name}\\b`, 'i').test(destination))
    || city.localName.split(' ').filter(alias => /[\u3000-\u9fff]/.test(alias)).some(alias => destination.includes(alias)))
    || /\b(kansai|kanto|hokkaido|okinawa|kyushu|tohoku|chubu|chugoku)\b/i.test(destination);
}
