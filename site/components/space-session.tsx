'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { installSpaceFetch } from '@/lib/space-session-client.mjs';

type Session = { id: string; owner: boolean };
const Context = createContext<Session>({ id: 'owner', owner: true });
export const useSpaceSession = () => useContext(Context);

// Capture the rendered account in each tab. A tab left open during an account
// switch must not upload its old drafts into the newly signed-in account.
export default function SpaceSession({ id, owner, children }: Session & { children: ReactNode }) {
 useState(() => {
  if (typeof window === 'undefined') return;
  installSpaceFetch(window, id);
 });
 return <Context.Provider value={{ id, owner }}>{children}</Context.Provider>;
}
