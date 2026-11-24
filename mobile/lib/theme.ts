export const colors = {
  bg: '#F5F3EE',
  card: '#FFFFFF',
  text: '#16201B',
  muted: '#6A736E',
  faint: '#9AA29D',
  border: '#E8E4DA',
  primary: '#17784F', // GrocerEZ green
  primaryDark: '#0F5838',
  primarySoft: '#E2F2E8',
  accent: '#F2661B', // deals / sale
  accentSoft: '#FFEBDD',
  good: '#178A4C',
  warn: '#B67D00',
  warnSoft: '#FFF4D8',
  bad: '#C8372D',
  badSoft: '#FCE6E3',
  like: '#178A4C',
  nope: '#C8372D',
  skeleton: '#E9E6DE',
};

export const confidenceColors: Record<string, { fg: string; bg: string }> = {
  high: { fg: '#17784F', bg: '#E2F2E8' },
  medium: { fg: '#8A6100', bg: '#FFF3D6' },
  low: { fg: '#6A736E', bg: '#EEEDE8' },
};

export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
export const space = (n: number) => n * 4;

/** Inter, loaded in app/_layout.tsx. Text (components/Text.tsx) picks the face from fontWeight. */
export const fonts: Record<string, string> = {
  '400': 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
  '800': 'Inter_800ExtraBold',
  '900': 'Inter_800ExtraBold',
};

export const shadow = {
  shadowColor: '#1D2B22',
  shadowOpacity: 0.07,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
};
