import { useSyncExternalStore } from 'react';

export type UiTheme = 'night' | 'day';
const KEY = 'serpent.theme';
const listeners = new Set<() => void>();
let current: UiTheme = 'night';
try { if (localStorage.getItem(KEY) === 'day') current = 'day'; } catch { /* storage blocked */ }

const apply = () => { document.documentElement.dataset.theme = current; document.querySelector('meta[name=theme-color]')?.setAttribute('content', current === 'night' ? '#0b1220' : '#ffffff'); };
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
