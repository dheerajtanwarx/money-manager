import { useColorScheme } from 'react-native';
import { light, dark, type Palette } from './colors';
import { useSettings } from '../features/settings/store';

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
/** Large, readable sizes; minimum touch target 48dp. */
export const font = { sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, huge: 34 } as const;
export const touch = 48;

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
