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
  /** Action text on the dark snackbar */
  toastAction: string;
}

export const light: Palette = {
  bg: '#F4F6F8', surface: '#FFFFFF', surfaceAlt: '#EEF2F6', border: '#DCE2E8',
  text: '#1B2430', textMuted: '#5E6B7A', primary: '#1F5FAD', onPrimary: '#FFFFFF',
  green: '#1E8E4E', greenBg: '#E4F5EB', red: '#C93A31', redBg: '#FBE7E5',
  orange: '#D9780F', orangeBg: '#FDF0DF', grey: '#7A8694', greyBg: '#ECEFF2', toastAction: '#8FC1FF',
};

export const dark: Palette = {
  bg: '#0F1419', surface: '#1A2129', surfaceAlt: '#232C36', border: '#2F3A46',
  text: '#E9EEF3', textMuted: '#9AA7B5', primary: '#5B9BE6', onPrimary: '#0F1419',
  green: '#4CC383', greenBg: '#16301F', red: '#F0736A', redBg: '#3A1C1A',
  orange: '#F2A54A', orangeBg: '#3A2A14', grey: '#9AA7B5', greyBg: '#262F39', toastAction: '#1F5FAD',
};
