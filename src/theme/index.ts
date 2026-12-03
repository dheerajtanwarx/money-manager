import { useColorScheme } from 'react-native';
import { light, dark, type Palette } from './colors';
import { useSettings } from '../features/settings/store';

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 8, lg: 16, pill: 999 } as const;
/** Compact, consistent type scale (like Khatabook); minimum touch target stays 48dp. */
export const font = { sm: 13, md: 15, lg: 17, xl: 20, xxl: 24, huge: 30 } as const;
export const touch = 48;

/** Soft card shadow instead of borders. */
export const shadow = {
  elevation: 2, shadowColor: '#0B1F44', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
} as const;

export type StatusKind = 'paid' | 'due' | 'overdue' | 'upcoming' | 'partial';

export function statusColors(c: Palette, s: StatusKind): { fg: string; bg: string } {
  switch (s) {
    case 'paid': return { fg: c.green, bg: c.greenBg };
    case 'due':
    case 'partial': return { fg: c.orange, bg: c.orangeBg };
    case 'overdue': return { fg: c.red, bg: c.redBg };
    default: return { fg: c.grey, bg: c.greyBg };
  }
}

export function useTheme(): { c: Palette; isDark: boolean } {
  const system = useColorScheme();
  const pref = useSettings((s) => s.values.theme);
  const isDark = pref === 'dark' || (pref !== 'light' && system === 'dark');
  return { c: isDark ? dark : light, isDark };
}
