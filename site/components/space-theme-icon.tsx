'use client';

import type { ComponentProps } from 'react';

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

const iconSets: Partial<Record<SpaceTheme, Record<string, LucideIcon>>> = {
 'animal-island': { brand: Leaf, game: Gamepad2, overview: Shell, fitness: Flame, meal: Soup, journal: NotebookPen, library: BookOpen, travel: Sailboat, possessions: Backpack, subscriptions: Bell, finance: Coins, photo: Camera, share: Wind, menu: Compass, calendar: CalendarDays, foods: ShoppingBasket, recall: Telescope },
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
 const Icon = iconSets[theme]?.[slot];
 if (!Icon) return <Fallback size={size} strokeWidth={strokeWidth} aria-hidden="true"/>;
 return <i className="space-theme-icon" data-icon-slot={slot} aria-hidden="true">
  <Icon size={size} strokeWidth={theme === 'animal-island' ? 2 : strokeWidth}/>
 </i>;
}


export const SpaceAddIcon = Plus;
