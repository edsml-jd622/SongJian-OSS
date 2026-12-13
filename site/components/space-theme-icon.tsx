'use client';

import type { ComponentProps, CSSProperties } from 'react';

import {
 Anchor, Aperture, Archive, Backpack, BarChart3, Bell, Binoculars, BookOpen,
 CalendarClock, CalendarDays, Camera, CircleDot, CloudLightning,
 ChartNoAxesCombined, Coins, Compass, Gamepad2, Film, Flame, Gem, Hourglass, Leaf, LibraryBig,
 Flag, Fish, Map as MapIcon, Music2, NotebookPen, PackageOpen, Plus, Sailboat, ScanLine, Scroll, ScrollText,
 Shell, ShipWheel, ShoppingBasket, Soup, Swords, Telescope, Waves, Wind,
 type LucideIcon,
} from 'lucide-react';
import type { SpaceTheme } from '@/lib/space-theme';
import { useSpaceTheme } from './space-theme';

const islandItemIcons = new Map([
 ...['overview', 'meal', 'fitness', 'journal', 'library', 'possessions', 'finance', 'subscriptions', 'travel', 'pets', 'photo',
  'share', 'menu', 'calendar', 'statistics', 'foods', 'recall', 'movie', 'music', 'tasks']
  .map(slot => [slot, slot] as const),
 ['diary', 'meal'], ['records', 'journal'], ['date', 'calendar'],
 ['pet-profiles', 'pets'], ['schedule', 'calendar'], ['agenda', 'journal'], ['map', 'travel'], ['plan', 'calendar'], ['departures', 'subscriptions'], ['book', 'library'], ['items', 'possessions'], ['stats', 'statistics'],
] as const);

const iconSets: Partial<Record<SpaceTheme, Record<string, LucideIcon>>> = {
 'animal-island': { brand: Leaf, game: Gamepad2 },
 hyrule: {
  brand: Compass, overview: MapIcon, meal: Flame, fitness: Swords, journal: ScrollText,
  library: LibraryBig, possessions: Backpack, finance: Gem, subscriptions: Hourglass,
  travel: Compass, photo: ScanLine, assistant: Telescope,
  diary: Flame, calendar: MapIcon, statistics: ChartNoAxesCombined, foods: Archive,
  records: ScrollText, date: MapIcon, book: LibraryBig, movie: ScanLine, music: Music2, game: Gamepad2,
  recall: Compass, items: Backpack, stats: ChartNoAxesCombined, tasks: Bell,
 },
 shinobi: {
  brand: Aperture, overview: Flag, meal: Soup, fitness: Swords, journal: Scroll,
  library: BookOpen, possessions: Backpack, finance: Coins, subscriptions: Hourglass,
  travel: Compass, photo: ScanLine, assistant: CloudLightning,
  diary: Soup, calendar: CalendarDays, statistics: ChartNoAxesCombined, foods: ShoppingBasket,
  records: Scroll, date: CalendarDays, book: BookOpen, movie: Film, music: Music2, game: Gamepad2,
  recall: Wind, items: Backpack, stats: ChartNoAxesCombined, tasks: Bell, add: CircleDot,
 },
 'grand-line': {
  brand: ShipWheel, overview: MapIcon, meal: Fish, fitness: Anchor, journal: ScrollText,
  library: BookOpen, possessions: PackageOpen, finance: Coins, subscriptions: CalendarClock,
  travel: Compass, photo: Camera, assistant: Binoculars,
  diary: Fish, calendar: Compass, statistics: BarChart3, foods: Shell,
  records: ScrollText, date: CalendarDays, book: BookOpen, movie: Film, music: Music2, game: Gamepad2,
  recall: Sailboat, items: PackageOpen, stats: BarChart3, tasks: Flag, add: Waves,
 },
};

export default function SpaceThemeIcon({ slot, fallback: Fallback, size, strokeWidth = 1.8 }: {
 slot: string; fallback: LucideIcon; size: number; strokeWidth?: number;
}) {
 const { theme } = useSpaceTheme();
 if (theme === 'animal-island') {
  if (slot === 'add') return <IslandAdd size={size}/>;
  const item = islandItemIcons.get(slot);
  if (item) {
   return <i className="space-theme-icon island-item-icon" data-icon-slot={slot} aria-hidden="true">
    <img src={`/space-themes/island-nav/${item}.webp`} width={96} height={96} alt="" draggable={false}/>
   </i>;
  }
  if (slot === 'assistant') {
   return <i className="space-theme-icon island-character-icon" data-icon-slot={slot} aria-hidden="true">
     <span className="island-cat-face">
      <span className="island-cat-gaze">
       <span className="island-cat-eye" data-side="left"><span className="island-cat-pupil"/></span>
       <span className="island-cat-eye" data-side="right"><span className="island-cat-pupil"/></span>
      </span>
      <span className="island-cat-eyelids"/>
     </span>
   </i>;
  }
 }
 const Icon = iconSets[theme]?.[slot];
 if (!Icon) return <Fallback size={size} strokeWidth={strokeWidth} aria-hidden="true"/>;
 return <i className="space-theme-icon" data-icon-slot={slot} aria-hidden="true">
  <Icon size={size} strokeWidth={theme === 'animal-island' ? 2 : strokeWidth}/>
 </i>;
}


function IslandAdd({ size }: { size: ComponentProps<typeof Plus>['size'] }) {
 const iconSize = typeof size === 'number' ? size + 'px' : size;
 return <i className="island-add-icon" aria-hidden="true" style={{ '--island-add-size': iconSize } as CSSProperties}>
  <span className="island-art island-art--sheep"/>
  <span className="island-sign">+</span>
 </i>;
}

export function SpaceAddIcon(props: ComponentProps<typeof Plus>) {
 const { theme } = useSpaceTheme();
 return theme === 'animal-island' ? <IslandAdd size={props.size ?? 24}/> : <Plus {...props}/>;
}
