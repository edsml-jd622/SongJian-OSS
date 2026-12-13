// Supply cities15000.txt and alternateNamesV2.txt from https://download.geonames.org/export/dump/ (CC BY).
// Save Natural Earth's 1:110m Admin 0 Countries GeoJSON as countries.raw.geojson (public domain).
import { readFile, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
const input = process.argv[2] ?? '..';
const output = 'public/travel';
const countries = JSON.parse(await readFile(input + '/countries.raw.geojson', 'utf8'));
const round = values => Array.isArray(values[0]) ? values.map(round) : values.map(n => +n.toFixed(4));
countries.features = countries.features.map(({type, properties, geometry}) => ({
 type, properties: { code: /^[A-Z]{2}$/.test(properties.ISO_A2_EH) ? properties.ISO_A2_EH : '' }, geometry: { type: geometry.type, coordinates: round(geometry.coordinates) },
}));
await writeFile(output + '/countries.geojson', JSON.stringify(countries));
const cities = new Map();
for await (const line of createInterface({ input: createReadStream(input + '/cities15000.txt', 'utf8') })) {
 const [id, name, ascii, , lat, lng, , , country, , , , , , population] = line.split('\t');
 if (!id || !country || Math.abs(+lat) > 85) continue;
 cities.set(id, { id: +id, name, ascii, latitude: +(+lat).toFixed(5), longitude: +(+lng).toFixed(5), country, population: +population, aliases: [], chinese: '' });
}
for await (const line of createInterface({ input: createReadStream(input + '/alternateNamesV2.txt', 'utf8') })) {
 const [, id, language, name, preferred, , colloquial, historic] = line.split('\t');
 const city = cities.get(id);
 if (!city || !/^zh(?:-|$)/i.test(language) || !/\p{Script=Han}/u.test(name) || colloquial === '1' || historic === '1') continue;
 if (!city.chinese || (preferred === '1' && ['zh', 'zh-Hans', 'zh-CN'].includes(language))) city.chinese = name;
 if (!city.aliases.includes(name)) city.aliases.push(name);
}
const rows = [...cities.values()].sort((a,b) => b.population - a.population).map(city =>
 [city.id, city.name, city.latitude, city.longitude, city.country, city.chinese, [...new Set([city.ascii, ...city.aliases].filter(name => name !== city.name && name !== city.chinese))].join('|')]);
await writeFile(output + '/cities.json', JSON.stringify(rows));
console.log(rows.length + ' cities, ' + countries.features.length + ' country polygons');
