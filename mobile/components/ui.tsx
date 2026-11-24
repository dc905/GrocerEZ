import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLang } from '@/lib/i18n';
import { colors, confidenceColors, radius, space } from '@/lib/theme';
import type { Confidence } from '@/lib/types';

export function Screen({
  children,
  scroll = true,
  onRefresh,
}: {
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.scrollBody, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={styles.h1}>{children}</Text>;
}

export function H2({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.h2, style]}>{children}</Text>;
}

export function Muted({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text style={[styles.muted, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.primarySoft : 'transparent';
  const fg = variant === 'primary' ? '#fff' : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}>
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.chip, active && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label, fg, bg }: { label: string; fg: string; bg: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function SalePill() {
  const { t } = useLang();
  return <Pill label={t('sale')} fg="#fff" bg={colors.accent} />;
}

export function ConfidenceBadge({ level, count }: { level: Confidence; count: number }) {
  const { t } = useLang();
  const c = confidenceColors[level];
  const label = level === 'high' ? t('confidenceHigh') : level === 'medium' ? t('confidenceMedium') : t('confidenceLow');
  const n = count === 1 ? t('report1') : t('reports', { n: count });
  return (
    <View style={[styles.pill, { backgroundColor: c.bg, flexDirection: 'row', gap: 4 }]}>
      <ConfidenceBars level={level} color={c.fg} />
      <Text style={[styles.pillText, { color: c.fg }]}>
        {label} · {n}
      </Text>
    </View>
  );
}

/** Three little bars like a phone signal: how much to trust a price. */
function ConfidenceBars({ level, color }: { level: Confidence; color: string }) {
  const filled = level === 'high' ? 3 : level === 'medium' ? 2 : 1;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1.5, height: 10 }}>
      {[4, 7, 10].map((h, i) => (
        <View key={h} style={{ width: 3, height: h, borderRadius: 1, backgroundColor: color, opacity: i < filled ? 1 : 0.25 }} />
      ))}
    </View>
  );
}

export function StoreDot({ color }: { color: string }) {
  return <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />;
}

export function Loading() {
  const { t } = useLang();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} />
      <Muted style={{ marginTop: space(2) }}>{t('loading')}</Muted>
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useLang();
  return (
    <View style={styles.center}>
      <Text style={{ fontSize: 36 }}>🔌</Text>
      <H2 style={{ textAlign: 'center' }}>{t('errorTitle')}</H2>
      <Muted style={{ textAlign: 'center', marginBottom: space(3) }}>
        {t('errorHint')}
        {'\n'}
        {error.message}
      </Muted>
      <Button title={t('retry')} onPress={onRetry} />
    </View>
  );
}

/**
 * Where the mascot will live. Kept as one component so the final character
 * can be dropped in later without touching any screen.
 */
export function MascotSpot({ message, size = 44 }: { message?: string; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
        accessibilityLabel="mascot placeholder">
        <Text style={{ fontSize: size * 0.5 }}>👨‍🍳</Text>
      </View>
      {message ? (
        <View style={styles.bubble}>
          <Text style={{ color: colors.text, fontSize: 14 }}>{message}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollBody: { padding: space(4), paddingBottom: space(16), gap: space(4) },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space(4),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: space(2),
  },
  h1: { fontSize: 28, fontWeight: '800', color: colors.text },
  h2: { fontSize: 18, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  button: {
    paddingVertical: space(3),
    paddingHorizontal: space(4),
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  buttonText: { fontWeight: '700', fontSize: 15 },
  chip: {
    paddingVertical: space(1.5),
    paddingHorizontal: space(3),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  pill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999, alignSelf: 'flex-start', alignItems: 'center' },
  pillText: { fontSize: 11, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space(8), gap: space(2) },
  bubble: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space(3),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  price: { fontSize: 17, fontWeight: '800', color: colors.text },
  strike: { fontSize: 12, color: colors.muted, textDecorationLine: 'line-through' },
});
