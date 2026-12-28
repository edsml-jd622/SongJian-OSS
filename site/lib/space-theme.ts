export const spaceThemes = {
 songjian: { label: '松间经典', frameStylesheet: null },
 'animal-island': { label: '动物岛', frameStylesheet: '/space-themes/open-gym-island.css' },
 hyrule: { label: '海拉鲁', frameStylesheet: '/space-themes/open-gym-hyrule.css' },
 shinobi: { label: '忍者卷轴', frameStylesheet: '/space-themes/open-gym-adventure.css' },
 'grand-line': { label: '大航海', frameStylesheet: '/space-themes/open-gym-adventure.css' },
} as const;

export type SpaceTheme = keyof typeof spaceThemes;
export const spaceThemeOptions: SpaceTheme[] = Object.keys(spaceThemes) as SpaceTheme[];

export function readSpaceTheme(value?: string | null): SpaceTheme {
 return spaceThemeOptions.find(theme => theme === value) ?? 'songjian';
}

export const spaceThemeCookie = (spaceId: string) => 'sj-theme-' + encodeURIComponent(spaceId);
