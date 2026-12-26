import { ThemeName } from '../types/erp';

export interface ThemePalette {
  id: ThemeName;
  label: string;
  subtitle: string;
  swatchHex: string;
  vars: Record<string, string>;
  surfaceLight: Record<string, string>;
  surfaceDark: Record<string, string>;
  chart: {
    primary: string;
    secondary: string;
    tertiary: string;
    passed: string;
    pending: string;
    failed: string;
  };
}

const CLEAN_LIGHT_SURFACE: Record<string, string> = {
  '--surface-canvas': '244 246 250',
  '--surface-panel': '255 255 255',
  '--surface-subtle': '248 250 252',
  '--surface-elevated': '255 255 255',
  '--surface-sidebar': '15 23 42',
  '--surface-border': '226 232 240',
};

const CLEAN_DARK_SURFACE: Record<string, string> = {
  '--surface-canvas': '10 15 26',
  '--surface-panel': '17 24 39',
  '--surface-subtle': '26 35 53',
  '--surface-elevated': '22 31 48',
  '--surface-sidebar': '9 13 24',
  '--surface-border': '42 53 74',
};

export const THEME_PALETTES: Record<ThemeName, ThemePalette> = {
  Teal: {
    id: 'Teal',
    label: 'Teal',
    subtitle: 'Industrial Ocean',
    swatchHex: '#0d9488',
    vars: {
      '--accent-50': '240 253 250',
      '--accent-100': '204 251 241',
      '--accent-200': '153 246 228',
      '--accent-300': '94 234 212',
      '--accent-400': '45 212 191',
      '--accent-500': '20 184 166',
      '--accent-600': '13 148 136',
      '--accent-700': '15 118 110',
      '--accent-800': '17 94 89',
      '--accent-900': '19 78 74',
      '--accent-950': '8 47 45',
    },
    surfaceLight: CLEAN_LIGHT_SURFACE,
    surfaceDark: CLEAN_DARK_SURFACE,
    chart: {
      primary: '#0d9488',
      secondary: '#0284c7',
      tertiary: '#14b8a6',
      passed: '#10b981',
      pending: '#f59e0b',
      failed: '#f43f5e',
    },
  },
  Indigo: {
    id: 'Indigo',
    label: 'Indigo',
    subtitle: 'Sapphire Corporate',
    swatchHex: '#2563eb',
    vars: {
      '--accent-50': '239 246 255',
      '--accent-100': '219 234 254',
      '--accent-200': '191 219 254',
      '--accent-300': '147 197 253',
      '--accent-400': '96 165 250',
      '--accent-500': '59 130 246',
      '--accent-600': '37 99 235',
      '--accent-700': '29 78 216',
      '--accent-800': '30 64 175',
      '--accent-900': '30 58 138',
      '--accent-950': '23 37 84',
    },
    surfaceLight: CLEAN_LIGHT_SURFACE,
    surfaceDark: CLEAN_DARK_SURFACE,
    chart: {
      primary: '#2563eb',
      secondary: '#0ea5e9',
      tertiary: '#60a5fa',
      passed: '#10b981',
      pending: '#f59e0b',
      failed: '#f43f5e',
    },
  },
  Plum: {
    id: 'Plum',
    label: 'Plum',
    subtitle: 'Deep Mulberry',
    swatchHex: '#7c3aed',
    vars: {
      '--accent-50': '245 243 255',
      '--accent-100': '237 233 254',
      '--accent-200': '221 214 254',
      '--accent-300': '196 181 253',
      '--accent-400': '167 139 250',
      '--accent-500': '139 92 246',
      '--accent-600': '124 58 237',
      '--accent-700': '109 40 217',
      '--accent-800': '91 33 182',
      '--accent-900': '76 29 149',
      '--accent-950': '46 16 101',
    },
    surfaceLight: CLEAN_LIGHT_SURFACE,
    surfaceDark: CLEAN_DARK_SURFACE,
    chart: {
      primary: '#7c3aed',
      secondary: '#db2777',
      tertiary: '#a78bfa',
      passed: '#10b981',
      pending: '#f59e0b',
      failed: '#f43f5e',
    },
  },
  Forest: {
    id: 'Forest',
    label: 'Forest',
    subtitle: 'Spruce Emerald',
    swatchHex: '#059669',
    vars: {
      '--accent-50': '236 253 245',
      '--accent-100': '209 250 229',
      '--accent-200': '167 243 208',
      '--accent-300': '110 231 183',
      '--accent-400': '52 211 153',
      '--accent-500': '16 185 129',
      '--accent-600': '5 150 105',
      '--accent-700': '4 120 87',
      '--accent-800': '6 95 70',
      '--accent-900': '6 78 59',
      '--accent-950': '2 44 34',
    },
    surfaceLight: CLEAN_LIGHT_SURFACE,
    surfaceDark: CLEAN_DARK_SURFACE,
    chart: {
      primary: '#059669',
      secondary: '#0d9488',
      tertiary: '#34d399',
      passed: '#10b981',
      pending: '#f59e0b',
      failed: '#f43f5e',
    },
  },
  Graphite: {
    id: 'Graphite',
    label: 'Graphite',
    subtitle: 'Carbon Steel',
    swatchHex: '#334155',
    vars: {
      '--accent-50': '248 250 252',
      '--accent-100': '241 245 249',
      '--accent-200': '226 232 240',
      '--accent-300': '203 213 225',
      '--accent-400': '148 163 184',
      '--accent-500': '100 116 139',
      '--accent-600': '51 65 85',
      '--accent-700': '30 41 59',
      '--accent-800': '23 32 48',
      '--accent-900': '15 23 42',
      '--accent-950': '15 23 42',
    },
    surfaceLight: CLEAN_LIGHT_SURFACE,
    surfaceDark: {
      '--surface-canvas': '9 11 16',
      '--surface-panel': '17 20 28',
      '--surface-subtle': '25 29 40',
      '--surface-elevated': '22 26 36',
      '--surface-sidebar': '10 12 18',
      '--surface-border': '42 48 64',
    },
    chart: {
      primary: '#475569',
      secondary: '#3b82f6',
      tertiary: '#64748b',
      passed: '#10b981',
      pending: '#f59e0b',
      failed: '#f43f5e',
    },
  },
};

export function applyThemeToDocument(theme: ThemeName, colorMode: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const palette = THEME_PALETTES[theme] ?? THEME_PALETTES.Teal;

  Object.entries(palette.vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  const surfaceVars = colorMode === 'dark' ? palette.surfaceDark : palette.surfaceLight;
  Object.entries(surfaceVars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  root.style.colorScheme = colorMode;

  if (colorMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}
