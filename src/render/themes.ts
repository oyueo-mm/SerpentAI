import { Rng } from '../sim/rng';
import { DEFAULT_THEME, type Theme } from './renderer';

/**
 * Visual themes. 'default' is the game look; 'shift' is a held-out domain shift used for Sim-to-Visual
 * condition F (never used to generate training images); 'rand:<seed>' is domain randomisation for the
 * synthetic vision dataset.
 */
function hsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export const SHIFT_THEME: Theme = {
  ...DEFAULT_THEME,
  background: '#fdf6e3',
  grid: '#eadfc4',
  wall: '#b8b2a7',
  wallEdge: '#8a8478',
  snakes: DEFAULT_THEME.snakes.map((_, i) => hsl((i * 137.5 + 20) % 360, 0.62, 0.42)),
  thickness: 1.12,
  shadow: true,
};

const CANDY = ['#ff7a5c', '#ffc83d', '#6cc7f5', '#ff9ec7', '#8ddcae', '#ffa94d', '#c3a6ff', '#fff4d6', '#ff5d73', '#b6e05a', '#4fd1c5', '#f58ae0', '#ffdf80', '#7fa8ff', '#e0b088', '#5fe08a'];
const PAINT = ['#e8452a', '#1f7d4b', '#2f6fd0', '#d63d86', '#e07b00', '#7a4fd0', '#0f8a8a', '#a8322a', '#5d8a12', '#b8501a', '#3a4fb8', '#b03aa8', '#17332a', '#c79200', '#8a5a34', '#127a9c'];

/** Site look after dark: a deep-green garden with candy-coloured worms. */
export const NIGHT_THEME: Theme = {
  ...DEFAULT_THEME,
  background: '#17332a',
  grid: '#1f4236',
  wall: '#0c1d17',
  wallEdge: '#ffc83d',
  labelInk: 'rgba(255, 244, 214, 0.8)',
  hudTrack: '#2b5142',
  hudFill: '#ffc83d',
  hudBoostOn: '#8ddcae',
  hudBoostOff: '#456c5b',
  fancy: true,
  snakes: CANDY,
  pellets: ['#ffc83d', '#ff7a5c', '#8ddcae', '#6cc7f5', '#ff9ec7', '#fff4d6', '#ffa94d', '#c3a6ff'],
};

/** Site look by day: painted worms on cream paper. */
export const DAY_THEME: Theme = {
  ...DEFAULT_THEME,
  background: '#fbf2d9',
  grid: '#f0e4c1',
  wall: '#24503f',
  wallEdge: '#e8452a',
  labelInk: 'rgba(23, 51, 42, 0.75)',
  hudTrack: '#e6d9b3',
  hudFill: '#e8452a',
  hudBoostOn: '#1f7d4b',
  hudBoostOff: '#cbbd93',
  snakes: PAINT,
  pellets: ['#e8452a', '#e07b00', '#1f7d4b', '#2f6fd0', '#d63d86', '#7a4fd0', '#0f8a8a', '#c79200'],
};

/** Diagnostic variant: the shifted colours with physical body thickness and no shadow. */
export const SHIFT_THIN_THEME: Theme = { ...SHIFT_THEME, thickness: 1, shadow: false };

export function randomTheme(seed: number): Theme {
  const r = new Rng(seed);
  const bgL = r.range(0.93, 0.99), bgH = r.range(0, 360), bgS = r.range(0, 0.35);
  const hueBase = r.range(0, 360);
  return {
    ...DEFAULT_THEME,
    background: hsl(bgH, bgS, bgL),
    grid: hsl(bgH, bgS, bgL - r.range(0.04, 0.09)),
    wall: hsl(r.range(0, 360), r.range(0, 0.15), r.range(0.62, 0.8)),
    wallEdge: hsl(0, 0, r.range(0.45, 0.6)),
    snakes: DEFAULT_THEME.snakes.map((_, i) => hsl((hueBase + i * 137.5) % 360, r.range(0.55, 0.85), r.range(0.35, 0.52))),
    pellets: DEFAULT_THEME.pellets.map((_, i) => hsl((hueBase + 40 + i * 45) % 360, r.range(0.6, 0.9), r.range(0.45, 0.6))),
    outlineDarken: r.range(0.2, 0.45),
    thickness: r.range(0.9, 1.1),
    shadow: r.next() < 0.4,
  };
}

export function themeFromParam(p: string | null): Theme {
  if (!p || p === 'default') return DEFAULT_THEME;
  if (p === 'shift') return SHIFT_THEME;
  if (p === 'night') return NIGHT_THEME;
  if (p === 'shift-thin') return SHIFT_THIN_THEME;
  const m = /^rand:(\d+)$/.exec(p);
  if (m) return randomTheme(Number(m[1]));
  return DEFAULT_THEME;
}
