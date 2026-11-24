export const colors = {
  bg: '#F6F4EE',
  card: '#FFFFFF',
  text: '#1B1F1C',
  muted: '#6B716D',
  border: '#E6E2D8',
  primary: '#1E6B47', // GrocerEZ green
  primarySoft: '#E3F1E8',
  accent: '#F26B1D', // deals / sale
  accentSoft: '#FDEBDD',
  good: '#1E8A4C',
  warn: '#C98A00',
  bad: '#C0392B',
  like: '#1E8A4C',
  nope: '#C0392B',
};

export const confidenceColors: Record<string, { fg: string; bg: string }> = {
  high: { fg: '#1E6B47', bg: '#E3F1E8' },
  medium: { fg: '#8A6100', bg: '#FFF3D6' },
  low: { fg: '#6B716D', bg: '#EEEDE8' },
};

export const radius = { sm: 8, md: 14, lg: 22 };
export const space = (n: number) => n * 4;
