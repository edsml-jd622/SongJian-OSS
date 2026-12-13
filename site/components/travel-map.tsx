/// <reference types="vite/client" />
'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import { AttributionControl, Map as LibreMap, NavigationControl, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import type { TravelPlace } from '@/lib/travel';
import { footprintZoom, levelAtZoom, type FootprintLevel, type FootprintMode, type FootprintGroups, type PlaceGroup } from '@/lib/travel-geography';
import { useSpaceTheme } from './space-theme';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export type PickLocation = { latitude: number; longitude: number; country: string };
type Props = {
 itinerary?: boolean;
 places: TravelPlace[];
 selected: TravelPlace | null;
 picking: boolean;
 onSelect: (id: string) => void;
 onPick: (location: PickLocation) => void;
 footprints?: { mode: FootprintMode; groups: FootprintGroups; onLevel: (level: FootprintLevel) => void;
  onGroup: (id: string) => void; focus?: { group: PlaceGroup; next: 'city' | 'place' } | null };
};

function overview(container: HTMLElement) {
 const size = Math.max(150, Math.min(container.clientWidth, container.clientHeight * 1.55));
 return { center: [0, 16] as [number, number], zoom: Math.min(1.25, Math.log2(size / 530)) };
}
const countries = '/travel/countries.geojson';
const fallback: StyleSpecification = {
 version: 8,
 sources: {},
 layers: [{ id: 'water', type: 'background', paint: { 'background-color': '#dfedf0' } }],
};
const islandFills: Record<string, string> = {
 park: '#d9e9bb', water: '#9bd6d4', landuse_residential: '#efe3cb',
 landcover_wood: '#bad7a7', building: '#e8d6b8', road_area_pier: '#f9efdb',
};

function islandMapStyle(style: StyleSpecification): StyleSpecification {
 return {
  ...style,
  layers: style.layers.map(layer => {
   if (layer.type === 'background') {
    return { ...layer, paint: { ...layer.paint, 'background-color': layer.id === 'water' ? '#9bd6d4' : '#fbf1d9' } };
   }
   if (layer.type === 'fill' && Object.hasOwn(islandFills, layer.id)) {
    return { ...layer, paint: { ...layer.paint, 'fill-color': islandFills[layer.id] } };
   }
   if (layer.type === 'line' && (layer.id === 'waterway' || layer.id.startsWith('boundary_'))) {
    return { ...layer, paint: { ...layer.paint, 'line-color': layer.id === 'waterway' ? '#75b6bb' : '#8c9a75' } };
   }
   if (layer.type === 'raster' && layer.source === 'ne2_shaded') {
    return { ...layer, paint: { ...layer.paint, 'raster-opacity': 0.22 } };
   }
   return layer;
  }),
 };
}

const pointData = (places: TravelPlace[]): FeatureCollection<Point> => ({
 type: 'FeatureCollection',
 features: places.map(place => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
  properties: { id: place.id },
 })),
});

function addLayers(map: LibreMap, itinerary: boolean, island: boolean) {
 map.addSource('travel-countries', { type: 'geojson', data: countries });
 const before = map.getStyle().layers.find(layer => layer.type === 'symbol')?.id;
 map.addLayer({
  id: 'travel-land', type: 'fill', source: 'travel-countries',
  paint: { 'fill-color': island ? '#f8eaca' : '#f9f8ed', 'fill-opacity': before ? 0.12 : 1 },
 }, before);
 if (!before) map.addLayer({
  id: 'travel-borders', type: 'line', source: 'travel-countries',
  paint: { 'line-color': island ? '#9caa80' : '#bac8bd', 'line-width': 0.7 },
 });
 map.addLayer({
  id: 'travel-visited', type: 'fill', source: 'travel-countries',
  filter: ['==', ['get', 'code'], ''],
  paint: {
   'fill-color': island ? '#76ad70' : '#68ad93',
   'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.48, 6, 0.16, 9, 0],
  },
 }, before);
 if (itinerary) {
  map.addSource('travel-order', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'travel-order', type: 'line', source: 'travel-order',
   paint: { 'line-color': island ? '#26726a' : '#486c7b', 'line-width': 2.5, 'line-dasharray': [2, 2] } });
 }
 map.addSource('travel-pins', { type: 'geojson', data: pointData([]), cluster: !itinerary, clusterRadius: 30, clusterMaxZoom: 11 });
 map.addLayer({
  id: 'travel-clusters', type: 'circle', source: 'travel-pins',
  filter: ['has', 'point_count'],
  paint: { 'circle-color': island ? '#37785e' : '#14534e', 'circle-radius': 12, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
 });
 if (map.getStyle().glyphs) map.addLayer({
  id: 'travel-counts', type: 'symbol', source: 'travel-pins', filter: ['has', 'point_count'],
  layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 11, 'text-font': ['Noto Sans Regular'], 'text-allow-overlap': true },
  paint: { 'text-color': '#fff' },
 });
 map.addLayer({
  id: 'travel-places', type: 'circle', source: 'travel-pins',
  filter: ['!', ['has', 'point_count']],
  paint: { 'circle-color': island ? '#a65329' : '#9d3d25', 'circle-radius': 8, 'circle-stroke-color': '#fffaf2', 'circle-stroke-width': 2.5 },
 });
 map.addSource('travel-selected', { type: 'geojson', data: pointData([]) });
 map.addLayer({
  id: 'travel-selected-pin', type: 'circle', source: 'travel-selected',
  paint: { 'circle-color': island ? '#c16826' : '#af4c2c', 'circle-radius': 10, 'circle-stroke-color': island ? '#fff2bd' : '#fff', 'circle-stroke-width': 3 },
 });
 if (!itinerary) {
  map.addSource('travel-aggregation', { type: 'geojson', data: pointData([]) });
  map.addLayer({ id: 'travel-group-dot', source: 'travel-aggregation', type: 'circle',
   paint: { 'circle-color': island ? '#376f59' : '#145c55', 'circle-radius': ['step', ['get', 'count'], 12, 5, 16, 15, 21],
    'circle-stroke-color': '#fff7e6', 'circle-stroke-width': 2 } });
  if (map.getStyle().glyphs) map.addLayer({ id: 'travel-group-label', source: 'travel-aggregation', type: 'symbol',
   layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-font': ['Noto Sans Regular'],
    'text-anchor': 'top', 'text-offset': [0, 1.35], 'text-optional': true },
   paint: { 'text-color': island ? '#503e29' : '#134036', 'text-halo-color': '#fff9ed', 'text-halo-width': 1.5 } });
 }
}

function itineraryCoordinates(places: TravelPlace[]): [number, number][] {
 const first = places[0]?.longitude ?? 0;
 return places.map(({ latitude, longitude }) => [longitude + 360 * Math.round((first - longitude) / 360), latitude]);
}

function fitItinerary(map: LibreMap, places: TravelPlace[]) {
 const coords = itineraryCoordinates(places).map(([lng, lat]) => [lng, lat] as [number, number]);
 if (!coords.length) return;
 if (coords.length === 1) { map.jumpTo({ center: coords[0], zoom: 12 }); return; }
 const lng = coords.map(value => value[0]), lat = coords.map(value => value[1]);
 map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding: 34, maxZoom: 13, duration: 0 });
}

function updateLayers(map: LibreMap, { places, selected, itinerary, footprints }: Props) {
 if (itinerary) {
  const source = map.getSource('travel-order') as GeoJSONSource | undefined;
  source?.setData({ type: 'FeatureCollection', features: places.length < 2 ? [] : [
   { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: itineraryCoordinates(places) } },
  ] });
 }
 const level = footprints ? footprints.mode === 'auto' ? levelAtZoom(map.getZoom()) : footprints.mode : 'place';
 const grouped = level === 'place' ? [] : footprints?.groups[level] ?? [];
 const points = level === 'country' ? places.filter(place => !place.country) : level === 'city' ? places.filter(place => !place.city) : places;
 (map.getSource('travel-aggregation') as GeoJSONSource | undefined)?.setData({
  type: 'FeatureCollection', features: grouped.map(group => ({ type: 'Feature', geometry: { type: 'Point', coordinates: group.center },
   properties: { group: group.id, count: group.places.length, label: group.name + ' · ' + (level === 'country' && group.cityCount ?
    group.cityCount + ' 城市' : group.places.length + ' 地点') } })),
 });
 (map.getSource('travel-pins') as GeoJSONSource | undefined)?.setData(pointData(points));
 (map.getSource('travel-selected') as GeoJSONSource | undefined)?.setData(pointData(selected && points.some(place => place.id === selected.id) ? [selected] : []));
 footprints?.onLevel(level);
 const codes = itinerary ? [] : [...new Set(places.map(place => place.country).filter(Boolean))];
 if (map.getLayer('travel-visited')) map.setFilter('travel-visited', ['in', ['get', 'code'], ['literal', codes]]);
}

export default function TravelMap(props: Props) {
 const { theme } = useSpaceTheme();
 const island = theme === 'animal-island';
 const previousCamera = useRef<{ center: [number, number]; zoom: number } | null>(null);
 const container = useRef<HTMLDivElement>(null);
 const instance = useRef<LibreMap | null>(null);
 const current = useRef(props);
 const [failed, setFailed] = useState(false);
 const [ready, setReady] = useState(false);
 current.current = props;

 useEffect(() => {
  if (!container.current) return;
  const savedCamera = previousCamera.current;
  const styleForTheme = (style: StyleSpecification) => island ? islandMapStyle(style) : style;
  setReady(false);
  let map: LibreMap;
  try {
   setWorkerUrl(workerUrl);
   map = new LibreMap({
    container: container.current, style: styleForTheme(fallback), ...(savedCamera ?? overview(container.current)), minZoom: -2, maxPitch: 0, maxZoom: 18,
    attributionControl: false, renderWorldCopies: true,
   });
  } catch {
   setFailed(true);
   return;
  }
  instance.current = map;
  setFailed(false);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  let disposed = false;
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new AttributionControl({ compact: true }), 'bottom-left');
  function setupStyle() {
   if (map.getSource('travel-countries')) return;
   addLayers(map, !!current.current.itinerary, island);
   updateLayers(map, current.current);
   if (!savedCamera && current.current.itinerary && !current.current.selected) fitItinerary(map, current.current.places);
   setReady(true);
  }
  map.on('style.load', setupStyle);
  map.on('zoomend', () => {
   if (current.current.footprints?.mode === 'auto') updateLayers(map, current.current);
  });
  void fetch('https://tiles.openfreemap.org/styles/positron', {
   signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
  }).then(async response => {
   if (!response.ok) return;
   const style: StyleSpecification = await response.json();
   if (!controller.signal.aborted) map.setStyle(styleForTheme(style), { diff: false });
  }).catch(() => {}).finally(() => clearTimeout(timer));
  map.on('click', event => {
   if (!map.getLayer('travel-land')) return;
   if (current.current.picking) {
    const feature = map.queryRenderedFeatures(event.point, { layers: ['travel-land'] })[0];
    const { lat, lng } = event.lngLat.wrap();
    current.current.onPick({
     latitude: +Math.max(-85, Math.min(85, lat)).toFixed(5), longitude: +lng.toFixed(5),
     country: feature?.properties.code ?? '',
    });
    return;
   }
   const layers = ['travel-selected-pin', 'travel-places', 'travel-clusters', 'travel-group-dot', 'travel-group-label'].filter(id => map.getLayer(id));
   const hit = map.queryRenderedFeatures(event.point, { layers })[0];
   if (hit?.properties.group) current.current.footprints?.onGroup(hit.properties.group);
   else if (hit?.properties.id) current.current.onSelect(hit.properties.id);
   else if (hit?.properties.cluster_id !== undefined && hit.geometry.type === 'Point') {
    const source = map.getSource('travel-pins') as GeoJSONSource;
    const [longitude, latitude] = hit.geometry.coordinates;
    const center = longitude + 360 * Math.round((event.lngLat.lng - longitude) / 360);
    void source.getClusterExpansionZoom(hit.properties.cluster_id)
     .then(zoom => { if (!disposed) map.easeTo({ center: [center, latitude], zoom }); })
     .catch(() => {});
   }
  });
  map.on('mousemove', event => {
   const layers = ['travel-selected-pin', 'travel-places', 'travel-clusters', 'travel-group-dot', 'travel-group-label'].filter(id => map.getLayer(id));
   map.getCanvas().style.cursor = current.current.picking ? 'crosshair' :
    layers.length && map.queryRenderedFeatures(event.point, { layers }).length ? 'pointer' : '';
  });
  return () => {
   disposed = true;
   clearTimeout(timer);
   controller.abort();
   const { lng, lat } = map.getCenter();
   previousCamera.current = { center: [lng, lat], zoom: map.getZoom() };
   instance.current = null;
   map.remove();
  };
 }, [island]);

 useEffect(() => {
  if (instance.current) updateLayers(instance.current, current.current);
 }, [props.places, props.selected, props.footprints?.mode, props.footprints?.groups]);

 const focus = props.footprints?.focus;
 useEffect(() => {
  const map = instance.current;
  if (!map || !focus) return;
  const { group, next } = focus;
  const offset = 360 * Math.round((map.getCenter().lng - group.center[0]) / 360);
  const center: [number, number] = [group.center[0] + offset, group.center[1]];
  const bounds = group.bounds.map(([longitude, latitude]) => [longitude + offset, latitude]) as PlaceGroup['bounds'];
  const max = next === 'city' ? footprintZoom.place - 0.5 : 13;
  const camera = map.cameraForBounds(bounds, { padding: 42, maxZoom: max });
  map.easeTo({ center, zoom: Math.min(max, Math.max(footprintZoom[next] + 0.2, camera?.zoom ?? max)) });
 }, [focus]);

 const { selected, itinerary, places } = props;
 useEffect(() => { const map = instance.current; if (map && itinerary && !selected) fitItinerary(map, places); }, [itinerary, places, selected]);
 useEffect(() => {
  const map = instance.current;
  if (map && selected) {
   const longitude = selected.longitude + 360 * Math.round((map.getCenter().lng - selected.longitude) / 360);
   map.easeTo({ center: [longitude, selected.latitude], zoom: Math.max(map.getZoom(), itinerary ? 12 : props.footprints?.mode === 'auto' ? 10 : 5), essential: false });
  }
 }, [selected, itinerary]);

 return <div className="travel-map-frame" data-picking={props.picking}>
  <div ref={container} className="travel-map" aria-label={itinerary ? "当天行程地图" : "旅行足迹地图"} />
  {failed ? <p className="travel-map-notice" role="status"><LabelI18n text={"此浏览器无法绘制地图。你仍然可以搜索城市、输入坐标或查看地点列表。"}/></p>
   : !ready ? <p className="travel-map-notice" role="status"><LabelI18n text={"正在打开地图…"}/></p>
   : <button className="travel-map-reset" type="button" onClick={() => { if (itinerary && instance.current && places.length) fitItinerary(instance.current, places); else if (container.current) instance.current?.easeTo(overview(container.current)); }}>{itinerary ? '查看当天' : '全世界'}</button>}
 </div>;
}
