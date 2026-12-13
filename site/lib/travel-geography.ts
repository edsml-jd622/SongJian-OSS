import { normalizePlaceName, countryName, type TravelPlace } from './travel';
import type { FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';

export type City = [number, string, number, number, string, string, string];
let cities: Promise<City[]> | undefined;
export const loadTravelCities = () => cities ??= fetch('/travel/cities.json').then(response => {
 if (!response.ok) throw Error();
 return response.json() as Promise<City[]>;
}).catch(error => { cities = undefined; throw error; });

type CountryData = FeatureCollection<Polygon | MultiPolygon, { code: string }>;
let countries: Promise<CountryData> | undefined;
const loadCountries = () => countries ??= fetch('/travel/countries.geojson').then(response => {
 if (!response.ok) throw Error();
 return response.json() as Promise<CountryData>;
}).catch(error => { countries = undefined; throw error; });

export function regionOptions() {
 const names = new Intl.DisplayNames(['zh'], { type: 'region', fallback: 'none' });
 return Array.from({ length: 26 * 26 }, (_, index) => String.fromCharCode(65 + Math.floor(index / 26), 65 + index % 26)).flatMap(code => {
  const name = names.of(code);
  return name && code !== 'ZZ' && code !== 'QO' ? [{ code, name }] : [];
 }).sort((a, b) => a.name.localeCompare(b.name, 'zh'));
}

function inside(longitude: number, latitude: number, ring: Position[]) {
 let found = false;
 for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
  const [x, y] = ring[i], [lastX, lastY] = ring[j];
  if ((y > latitude) !== (lastY > latitude) && longitude < (lastX - x) * (latitude - y) / (lastY - y) + x) found = !found;
 }
 return found;
}

export async function suggestedGeography(point: Pick<TravelPlace, 'latitude' | 'longitude' | 'country' | 'city'>) {
 const { latitude, longitude } = point;
 let country = point.country;
 if (!country) {
  const data = await loadCountries().catch(() => null);
  country = data?.features.find(({ geometry }) => {
   const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
   return polygons.some(polygon => inside(longitude, latitude, polygon[0]) &&
    !polygon.slice(1).some(hole => inside(longitude, latitude, hole)));
  })?.properties.code ?? '';
 }
 if (point.city || !country) return { country, city: point.city };
 const list = await loadTravelCities().catch(() => []);
 let closest: City | undefined;
 let best = (15 / 111) ** 2;
 const scale = Math.cos(latitude * Math.PI / 180);
 for (const row of list) {
  if (row[4] !== country || Math.abs(row[2] - latitude) > 15 / 111) continue;
  const dx = ((row[3] - longitude + 540) % 360) - 180;
  const distance = (row[2] - latitude) ** 2 + (dx * scale) ** 2;
  if (distance < best) { closest = row; best = distance; }
 }
 return { country, city: closest ? closest[5] || closest[1] : '' };
}

let cityIndex: Promise<Map<string, City | null>> | undefined;
export const loadCityIndex = () => cityIndex ??= loadTravelCities().then(rows => {
 const index = new Map<string, City | null>();
 for (const row of rows) for (const label of [row[1], row[5], ...row[6].split('|')].filter(Boolean)) {
  const key = row[4] + '/' + normalizePlaceName(label);
  if (!index.has(key)) index.set(key, row);
  else if (index.get(key)?.[0] !== row[0]) index.set(key, null);
 }
 return index;
}).catch(error => { cityIndex = undefined; throw error; });

export type FootprintLevel = 'country' | 'city' | 'place';
export type FootprintMode = 'auto' | FootprintLevel;
export const footprintLabels = { country: '国家', city: '城市', place: '地点' } as const;
export const footprintZoom = { city: 4, place: 8.5 };
export const levelAtZoom = (zoom: number): FootprintLevel => zoom >= footprintZoom.place ? 'place' : zoom >= footprintZoom.city ? 'city' : 'country';
export type PlaceGroup = {
 id: string; name: string; country: string; places: TravelPlace[];
 center: [number, number]; bounds: [[number, number], [number, number]];
 cityCount: number; visits: number;
};
export type FootprintGroups = { country: PlaceGroup[]; city: PlaceGroup[] };

export function placeBounds(places: TravelPlace[]): PlaceGroup['bounds'] {
 const first = places[0]?.longitude ?? 0;
 let west = first, east = first, south = 90, north = -90;
 for (const { longitude, latitude } of places) {
  const value = longitude + 360 * Math.round((first - longitude) / 360);
  west = Math.min(west, value); east = Math.max(east, value);
  south = Math.min(south, latitude); north = Math.max(north, latitude);
 }
 return [[west, south], [east, north]];
}

export function groupFootprints(places: TravelPlace[], counts: ReadonlyMap<string, number>, aliases?: Map<string, City | null>): FootprintGroups {
 const countries = new Map<string, TravelPlace[]>();
 const cities = new Map<string, { name: string; country: string; places: TravelPlace[] }>();
 for (const place of places) {
  if (place.country) {
   const members = countries.get(place.country);
   if (members) members.push(place);
   else countries.set(place.country, [place]);
  }
  if (place.city) {
   const key = place.country + '/' + normalizePlaceName(place.city);
   const canonical = aliases?.get(key);
   const cityId = 'city:' + (canonical ? 'geo-' + canonical[0] : key);
   const city = cities.get(cityId);
   if (city) city.places.push(place);
   else cities.set(cityId, { name: canonical ? canonical[5] || canonical[1] : place.city, country: place.country, places: [place] });
  }
 }
 function make(id: string, name: string, country: string, places: TravelPlace[], cityCount: number): PlaceGroup {
  const bounds = placeBounds(places);
  return { id, name, country, places, bounds, cityCount, visits: places.reduce((sum, row) => sum + (counts.get(row.id) ?? 0), 0),
   center: [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2] };
 }
 const order = (a: PlaceGroup, b: PlaceGroup) => b.places.length - a.places.length || a.name.localeCompare(b.name, 'zh');
 const countryCityCounts = new Map<string, number>();
 for (const city of cities.values()) countryCityCounts.set(city.country, (countryCityCounts.get(city.country) ?? 0) + 1);
 return {
  country: [...countries].map(([code, members]) => make('country:' + code, countryName(code), code, members,
   countryCityCounts.get(code) ?? 0)).sort(order),
  city: [...cities].map(([id, city]) => make(id, city.name, city.country, city.places, 1)).sort(order),
 };
}
