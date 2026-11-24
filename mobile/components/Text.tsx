import { Text as RNText, StyleSheet, type TextProps } from 'react-native';

import { fonts } from '@/lib/theme';

/**
 * Drop-in replacement for React Native's Text that uses Inter.
 * Custom fonts don't support fontWeight on Android, so we map the weight
 * to the matching font file instead. (React 19: `ref` is passed as a normal prop.)
 */
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const weight = String(flat.fontWeight ?? '400');
  const fontFamily = flat.fontFamily ?? fonts[weight] ?? fonts['400'];
  return <RNText {...rest} style={[style, { fontFamily, fontWeight: undefined }]} />;
}
