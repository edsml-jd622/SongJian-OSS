import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { SpaceThemeProvider } from '@/components/space-theme';
import { readSpaceTheme, spaceThemeCookie } from '@/lib/space-theme';
import './space-themes.css';
import './hyrule-theme.css';
import './dialog-actions.css';
import './space-theme-icons.css';
import './adventure-themes.css';
import './control-roles.css';
import PrivateAssistant from '@/components/private-assistant';
import SpacePreferences from '@/components/space-preferences';
import SpaceSession from '@/components/space-session';
import { currentSpace } from '@/lib/space-context.mjs';
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function SpaceLayout({ children }: { children: React.ReactNode }) {
 const space = currentSpace();
 const id = space?.id ?? 'owner';
 const theme = space ? readSpaceTheme((await cookies()).get(spaceThemeCookie(id))?.value) : 'songjian';
 return <SpaceSession key={id} id={id} owner={space?.owner ?? true}>
  <SpaceThemeProvider spaceId={id} initial={theme}>{space?<SpacePreferences scope={id}>{children}<PrivateAssistant key={id} scope={id}/></SpacePreferences>:children}</SpaceThemeProvider>
 </SpaceSession>;
}
