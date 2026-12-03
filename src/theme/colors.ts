export interface Palette {
  bg: string; surface: string; surfaceAlt: string; border: string;
  text: string; textMuted: string; primary: string; onPrimary: string;
  /** Money coming in / paid / you'll get */
  green: string; greenBg: string;
  /** Money going out / overdue / you'll give */
  red: string; redBg: string;
  /** Due soon */
  orange: string; orangeBg: string;
  /** Upcoming */
  grey: string; greyBg: string;
  /** Top app bar (blue) and text on it */
  brand: string; onBrand: string; brandMuted: string; tabIndicator: string;
  /** Floating "Add" button */
  accent: string;
  /** Pale tint behind party balances */
  balanceBg: string;
  /** Action text on the dark snackbar */
  toastAction: string;
  /** Chart series (validated for colour-blind separation on this mode's surface): 1 = income/primary, 2 = expense */
  chart1: string; chart2: string; chartGrid: string;
}

export const light: Palette = {
  bg: '#F1F3F6', surface: '#FFFFFF', surfaceAlt: '#F4F6FA', border: '#E5E8EE',
  text: '#1F2328', textMuted: '#6B7280', primary: '#1C4FB4', onPrimary: '#FFFFFF',
  brand: '#1C4FB4', onBrand: '#FFFFFF', brandMuted: '#C7D5F4', tabIndicator: '#FFC107', accent: '#D81B60', balanceBg: '#FFF6F6',
  green: '#13803D', greenBg: '#E7F5EC', red: '#D12D2D', redBg: '#FDEDED',
  orange: '#D9780F', orangeBg: '#FDF0DF', grey: '#7A8694', greyBg: '#EEF0F3', toastAction: '#8FC1FF',
  chart1: '#257DE0', chart2: '#F47230', chartGrid: '#E6E9EE',
};

export const dark: Palette = {
  bg: '#0F1419', surface: '#1A2129', surfaceAlt: '#222A33', border: '#2C3641',
  text: '#E9EEF3', textMuted: '#9AA7B5', primary: '#7AAAF0', onPrimary: '#0F1419',
  brand: '#173E86', onBrand: '#FFFFFF', brandMuted: '#A9C0E8', tabIndicator: '#FFC107', accent: '#E0457E', balanceBg: '#271C20',
  green: '#4CC383', greenBg: '#16301F', red: '#F0736A', redBg: '#3A1C1A',
  orange: '#F2A54A', orangeBg: '#3A2A14', grey: '#9AA7B5', greyBg: '#262F39', toastAction: '#1F5FAD',
  chart1: '#338CED', chart2: '#E76624', chartGrid: '#2A333D',
};
