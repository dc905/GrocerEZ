import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, type ComponentProps, type ReactNode } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { API_URL } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useLang } from '@/lib/i18n';
import { colors, confidenceColors, fonts, radius, shadow, space } from '@/lib/theme';
import type { Confidence } from '@/lib/types';

import { Text } from './Text';

export { Text };

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function Screen({
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scrollBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
            ) : undefined
          }>
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.scrollBody, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

/** Fades and slides children in; pass index to stagger a list. */
export function Appear({
  children,
  index = 0,
  style,
}: {
  children: ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(320)} style={style}>
      {children}
    </Animated.View>
  );
}

/** A Pressable that gently shrinks when pressed, with a light haptic. */
export function PressableScale({
  children,
  onPress,
  style,
  disabled,
  accessibilityLabel,
  accessibilityRole = 'button',
  scaleTo = 0.97,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'link';
  scaleTo?: number;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  // Layout keys (flex: 1, alignSelf…) must sit on the outer Pressable, or a
  // button given flex: 1 in a row won't grow.
  const { outer, inner } = splitLayout(style);
  return (
    <Pressable
      style={outer}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPressIn={() => {
        scale.value = withSpring(scaleTo, { damping: 20, stiffness: 400 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 14, stiffness: 300 });
      }}
      onPress={() => {
        haptic.tap();
        onPress?.();
      }}>
      <Animated.View style={[inner, animated, disabled && { opacity: 0.45 }]}>{children}</Animated.View>
    </Pressable>
  );
}

const OUTER_KEYS = new Set([
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'width',
  'minWidth',
  'maxWidth',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
]);

function splitLayout(style?: StyleProp<ViewStyle>): { outer: ViewStyle; inner: ViewStyle } {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) (OUTER_KEYS.has(k) ? outer : inner)[k] = v;
  // The inner view fills the outer one when the outer one stretches.
  if ('flex' in outer || 'width' in outer || 'flexGrow' in outer) inner.flexGrow = 1;
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function H1({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.h1, style]}>{children}</Text>;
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

/** Section title with an optional action on the right. */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: space(3) }}>
      <H2>{title}</H2>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={{ color: colors.primary, fontWeight: '600' }}>{action}</Text>
        </Pressable>
      ) : null}
    </Row>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.primarySoft : 'transparent';
  const fg = variant === 'primary' ? '#fff' : colors.primary;
  return (
    <PressableScale onPress={onPress} disabled={disabled} style={[styles.button, { backgroundColor: bg }, style]}>
      <Row style={{ gap: space(2), justifyContent: 'center' }}>
        {icon ? <Icon name={icon} size={18} color={fg} /> : null}
        <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
      </Row>
    </PressableScale>
  );
}

export function Chip({
  label,
  active,
  onPress,
  icon,
  tone = 'primary',
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
  tone?: 'primary' | 'bad';
}) {
  const on = tone === 'bad' ? colors.bad : colors.primary;
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.94}
      style={[styles.chip, active && { backgroundColor: on, borderColor: on }]}>
      <Row style={{ gap: 5 }}>
        {icon ? <Icon name={icon} size={14} color={active ? '#fff' : colors.text} /> : null}
        <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
      </Row>
    </PressableScale>
  );
}

export function Pill({ label, fg, bg, icon }: { label: string; fg: string; bg: string; icon?: IconName }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Row style={{ gap: 3 }}>
        {icon ? <Icon name={icon} size={11} color={fg} /> : null}
        <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
      </Row>
    </View>
  );
}

export function SalePill() {
  const { t } = useLang();
  return <Pill label={t('sale')} fg="#fff" bg={colors.accent} icon="pricetag" />;
}

/** Warning / info box. Used for allergy warnings and the "not medical advice" note. */
export function Banner({
  children,
  tone = 'warn',
  icon = 'warning',
}: {
  children: ReactNode;
  tone?: 'warn' | 'bad' | 'info';
  icon?: IconName;
}) {
  const c =
    tone === 'bad'
      ? { fg: colors.bad, bg: colors.badSoft }
      : tone === 'warn'
        ? { fg: colors.warn, bg: colors.warnSoft }
        : { fg: colors.primary, bg: colors.primarySoft };
  return (
    <View
      style={{
        backgroundColor: c.bg,
        borderRadius: radius.md,
        padding: space(3),
        flexDirection: 'row',
        gap: space(2),
      }}>
      <Icon name={icon} size={18} color={c.fg} />
      <Text style={{ color: c.fg, flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500' }}>{children}</Text>
    </View>
  );
}

export function ConfidenceBadge({ level, count }: { level: Confidence; count: number }) {
  const { t } = useLang();
  const c = confidenceColors[level];
  const label =
    level === 'high' ? t('confidenceHigh') : level === 'medium' ? t('confidenceMedium') : t('confidenceLow');
  const n = count === 1 ? t('report1') : t('reports', { n: count });
  return (
    <View style={[styles.pill, { backgroundColor: c.bg, flexDirection: 'row', gap: 5, alignItems: 'center' }]}>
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
        <View
          key={h}
          style={{ width: 3, height: h, borderRadius: 1, backgroundColor: color, opacity: i < filled ? 1 : 0.25 }}
        />
      ))}
    </View>
  );
}

export function StoreDot({ color }: { color: string }) {
  return <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />;
}

/** A grey block that gently pulses while content loads. */
export function Skeleton({
  height = 16,
  width = '100%',
  style,
}: {
  height?: number;
  width?: number | `${number}%`;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useSharedValue(0.5);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
  }, [opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      style={[{ height, width, borderRadius: radius.sm, backgroundColor: colors.skeleton }, animated, style]}
    />
  );
}

/** Loading state: the shape of the page instead of a spinner. */
export function Loading() {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.scrollBody}>
        <Skeleton height={34} width="55%" />
        <Skeleton height={130} style={{ borderRadius: radius.lg }} />
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.card, { flexDirection: 'row', gap: space(3), alignItems: 'center' }]}>
            <Skeleton height={44} width={44} style={{ borderRadius: 22 }} />
            <View style={{ flex: 1, gap: space(2) }}>
              <Skeleton height={14} width="70%" />
              <Skeleton height={12} width="40%" />
            </View>
            <Skeleton height={20} width={56} />
          </View>
        ))}
      </View>
    </SafeAreaView>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useLang();
  return (
    <View style={styles.center}>
      <Icon name="cloud-offline-outline" size={44} color={colors.muted} />
      <H2 style={{ textAlign: 'center' }}>{t('errorTitle')}</H2>
      <Muted style={{ textAlign: 'center', marginBottom: space(3) }}>
        {t('errorHint')}
        {'\n'}
        {error.message}
        {'\n\n'}
        EXPO_PUBLIC_API_URL = {API_URL}
      </Muted>
      <Button title={t('retry')} icon="refresh" onPress={onRetry} />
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
        <Icon name="restaurant" size={size * 0.48} color={colors.primary} />
      </View>
      {message ? (
        <View style={styles.bubble}>
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{message}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Text input with the app's look. */
export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: space(1) }}>
      {label ? <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        accessibilityLabel={label ?? props.placeholder}
        {...props}
        style={[
          {
            backgroundColor: colors.card,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: space(3),
            paddingVertical: space(3),
            fontSize: 16,
            fontFamily: fonts['500'],
            color: colors.text,
          },
          style,
        ]}
      />
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollBody: { padding: space(5), paddingBottom: space(28), gap: space(3) },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space(4),
    gap: space(2),
    ...shadow,
  },
  h1: { fontSize: 30, fontWeight: '800', color: colors.text, letterSpacing: -0.6 },
  h2: { fontSize: 19, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  muted: { fontSize: 13, color: colors.muted },
  button: {
    paddingVertical: space(3.5),
    paddingHorizontal: space(4),
    borderRadius: radius.md,
    alignItems: 'center',
  },
  buttonText: { fontWeight: '700', fontSize: 15 },
  chip: {
    paddingVertical: space(2),
    paddingHorizontal: space(3.5),
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  pill: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space(8), gap: space(2) },
  bubble: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space(3),
    ...shadow,
  },
  price: { fontSize: 18, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  strike: { fontSize: 12, color: colors.muted, textDecorationLine: 'line-through' },
});
