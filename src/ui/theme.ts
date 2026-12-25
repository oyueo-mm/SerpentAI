import { useSyncExternalStore } from 'react';

export type UiTheme = 'night' | 'day';
const KEY = 'serpent.theme';
const listeners = new Set<() => void>();
let saved: string | null = null;
try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
/** The visitor's own choice, else the device setting. */
let current: UiTheme = saved === 'day' || saved === 'night' ? saved : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'night' : 'day';

const apply = () => { document.documentElement.dataset.theme = current; };
apply();

export function setTheme(t: UiTheme): void {
  current = t;
  try { localStorage.setItem(KEY, t); } catch { /* storage blocked */ }
  apply();
  listeners.forEach((f) => f());
}

export function useTheme(): UiTheme {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => current);
}
