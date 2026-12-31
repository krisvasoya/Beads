export interface ShayonaPalette {
  mode: 'light' | 'dark';
  bg: string;
  chrome: string;
  surface: string;
  surfaceSubtle: string;
  input: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  accentSoft: string;
  accentText: string;
  jama: string;
  jamaBg: string;
  jamaBorder: string;
  baki: string;
  bakiBg: string;
  bakiBorder: string;
  expense: string;
  expenseBg: string;
  expenseBorder: string;
  warning: string;
  warningBg: string;
}

export const LIGHT_PALETTE: ShayonaPalette = {
  mode: 'light',
  bg: '#f3f5f5',
  chrome: '#ffffff',
  surface: '#ffffff',
  surfaceSubtle: '#f7faf9',
  input: '#eff4f2',
  border: '#dfe6e2',
  text: '#17231f',
  textSecondary: '#52645e',
  textMuted: '#758781',
  primary: '#0f8f78',
  accentSoft: '#e4f4ef',
  accentText: '#087d69',
  jama: '#059669',
  jamaBg: '#e4f4ef',
  jamaBorder: '#a7dfd0',
  baki: '#dc4657',
  bakiBg: '#fdf0f2',
  bakiBorder: '#f5c2c8',
  expense: '#d9642a',
  expenseBg: '#fff3ec',
  expenseBorder: '#fad2be',
  warning: '#c58a27',
  warningBg: '#fef9e6',
};

export const DARK_PALETTE: ShayonaPalette = {
  mode: 'dark',
  bg: '#000000',
  chrome: '#080808',
  surface: '#111111',
  surfaceSubtle: '#171717',
  input: '#191919',
  border: '#292929',
  text: '#ffffff',
  textSecondary: '#c4c4c4',
  textMuted: '#929292',
  primary: '#0f9d83',
  accentSoft: '#12372f',
  accentText: '#32d6a0',
  jama: '#32d6a0',
  jamaBg: '#0f2b23',
  jamaBorder: '#1e5445',
  baki: '#ff647c',
  bakiBg: '#2d1218',
  bakiBorder: '#59212c',
  expense: '#ff8652',
  expenseBg: '#2d1b12',
  expenseBorder: '#5a3421',
  warning: '#f5d547',
  warningBg: '#2a240e',
};
