type Point = { x: number; y: number };
const width = 150, height = 100;

function cellFor(seed: Point, seeds: Point[]) {
 let polygon: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
 for (const other of seeds) {
  if (other === seed) continue;
  const dx = other.x - seed.x, dy = other.y - seed.y;
  const limit = (other.x ** 2 + other.y ** 2 - seed.x ** 2 - seed.y ** 2) / 2;
  const distance = (point: Point) => point.x * dx + point.y * dy - limit;
  const clipped: Point[] = [];
  polygon.forEach((point, index) => {
   const next = polygon[(index + 1) % polygon.length], a = distance(point), b = distance(next);
   if (a <= 0) clipped.push(point);
   if ((a <= 0) !== (b <= 0)) {
    const t = a / (a - b);
    clipped.push({ x: point.x + (next.x - point.x) * t, y: point.y + (next.y - point.y) * t });
   }
  });
  polygon = clipped;
 }
 return polygon;
}

function centroid(polygon: Point[]) {
 let area = 0, x = 0, y = 0;
 polygon.forEach((point, index) => {
  const next = polygon[(index + 1) % polygon.length], cross = point.x * next.y - next.x * point.y;
  area += cross; x += (point.x + next.x) * cross; y += (point.y + next.y) * cross;
 });
 return { x: x / (3 * area), y: y / (3 * area) };
}

/** Stable, edge-to-edge bubble cells; each image fills its own polygon bounds. */
export function presetPhotoCells(count: number) {
 if (count < 1) return [];
 let seeds = Array.from({ length: count }, (_, index) => {
  const angle = index * Math.PI * (3 - Math.sqrt(5)) + .4, radius = .49 * Math.sqrt((index + .5) / count);
  return { x: (.5 + Math.cos(angle) * radius) * width, y: (.5 + Math.sin(angle) * radius) * height };
 });
 // Relax the cell centers to avoid narrow slivers while keeping irregular seams.
 for (let pass = 0; pass < 2; pass++) {
  seeds = seeds.map(seed => centroid(cellFor(seed, seeds)));
 }
 return seeds.map(seed => {
  const polygon = cellFor(seed, seeds);
  const left = Math.min(...polygon.map(point => point.x)), top = Math.min(...polygon.map(point => point.y));
  const cellWidth = Math.max(...polygon.map(point => point.x)) - left, cellHeight = Math.max(...polygon.map(point => point.y)) - top;
  return {
   left: left / width * 100 + '%', top: top / height * 100 + '%', width: cellWidth / width * 100 + '%', height: cellHeight / height * 100 + '%',
   clipPath: 'polygon(' + polygon.map(point => `${(point.x - left) / cellWidth * 100}% ${(point.y - top) / cellHeight * 100}%`).join(',') + ')',
  };
 });
}
