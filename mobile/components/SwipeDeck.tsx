import { useRef } from 'react';
import { Animated, PanResponder, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { money, recipeTitle, tagLabel } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import type { RecipeCard } from '@/lib/types';

import { Muted } from './ui';

const SWIPE_THRESHOLD = 110;

/**
 * Tinder-style deck built on React Native's own PanResponder + Animated,
 * so there is no extra gesture library to learn or explain.
 */
export function SwipeDeck({
  cards,
  onSwipe,
  onOpen,
}: {
  cards: RecipeCard[];
  onSwipe: (card: RecipeCard, liked: boolean) => void;
  onOpen: (card: RecipeCard) => void;
}) {
  const { width } = useWindowDimensions();
  const position = useRef(new Animated.ValueXY()).current;
  const top = cards[0];
  const next = cards[1];

  // Keep the latest props reachable from the (created once) responder.
  const latest = useRef({ top, onSwipe });
  // On web a click still fires after a drag; this lets the tap handler ignore it.
  const dragging = useRef(false);
  latest.current = { top, onSwipe };

  const flyOut = (liked: boolean) => {
    const card = latest.current.top;
    if (!card) return;
    Animated.timing(position, {
      toValue: { x: (liked ? 1 : -1) * width * 1.5, y: 0 },
      duration: 220,
      useNativeDriver: false,
    }).start(() => {
      position.setValue({ x: 0, y: 0 });
      latest.current.onSwipe(card, liked);
    });
  };

  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8,
      onPanResponderGrant: () => {
        dragging.current = true;
      },
      onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], { useNativeDriver: false }),
      onPanResponderRelease: (_, g) => {
        setTimeout(() => (dragging.current = false), 100);
        if (g.dx > SWIPE_THRESHOLD) flyOut(true);
        else if (g.dx < -SWIPE_THRESHOLD) flyOut(false);
        else Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
      },
    }),
  ).current;

  if (!top) return null;

  const rotate = position.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-12deg', '0deg', '12deg'] });
  const likeOpacity = position.x.interpolate({ inputRange: [0, SWIPE_THRESHOLD], outputRange: [0, 1], extrapolate: 'clamp' });
  const nopeOpacity = position.x.interpolate({ inputRange: [-SWIPE_THRESHOLD, 0], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View style={{ flex: 1, gap: space(4) }}>
      <View style={{ flex: 1, minHeight: 380 }}>
        {next ? (
          <View style={[cardStyle, { transform: [{ scale: 0.95 }], opacity: 0.7 }]}>
            <CardBody card={next} />
          </View>
        ) : null}
        <Animated.View
          {...responder.panHandlers}
          style={[cardStyle, { transform: [{ translateX: position.x }, { translateY: position.y }, { rotate }] }]}>
          <Pressable style={{ flex: 1 }} onPress={() => !dragging.current && onOpen(top)}>
            <CardBody card={top} />
          </Pressable>
          <Animated.View style={[stamp, { left: 20, borderColor: colors.like, opacity: likeOpacity }]}>
            <Text style={[stampText, { color: colors.like }]}>MIAM</Text>
          </Animated.View>
          <Animated.View style={[stamp, { right: 20, borderColor: colors.nope, opacity: nopeOpacity }]}>
            <Text style={[stampText, { color: colors.nope }]}>BOF</Text>
          </Animated.View>
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space(10) }}>
        <RoundButton label="✕" color={colors.nope} onPress={() => flyOut(false)} a11y="Nope" />
        <RoundButton label="♥" color={colors.like} onPress={() => flyOut(true)} a11y="Like" />
      </View>
    </View>
  );
}

function CardBody({ card }: { card: RecipeCard }) {
  const { lang, t } = useLang();
  const tags = card.tags.filter((tag) => !tag.startsWith('time:'));
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flex: 1,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
        }}>
        <Text style={{ fontSize: 110 }}>{card.emoji}</Text>
      </View>
      <View style={{ padding: space(4), gap: space(2) }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{recipeTitle(card, lang)}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
          <Tag label={`⏱ ${card.minutes} min`} />
          <Tag label={`🍽 ${card.servings} ${t('servings')}`} />
          {tags.slice(0, 3).map((tag) => (
            <Tag key={tag} label={tagLabel(tag, lang)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(2), marginTop: space(1) }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.primary }}>
            {money(card.cost_per_serving_cents, lang)}
          </Text>
          <Muted>{t('perServing')}</Muted>
          <Muted style={{ marginLeft: 'auto' }}>
            {money(card.cost_to_buy_cents, lang)} {t('toBuy')}
          </Muted>
        </View>
        {card.best_store ? (
          <Muted>
            {t('cheapestAt')} {card.best_store.store_name} ({money(card.best_store.total_cents, lang)})
          </Muted>
        ) : null}
      </View>
    </View>
  );
}

function Tag({ label }: { label: string }) {
  return (
    <View style={{ backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text style={{ fontSize: 12, color: colors.text }}>{label}</Text>
    </View>
  );
}

function RoundButton({ label, color, onPress, a11y }: { label: string; color: string; onPress: () => void; a11y: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: colors.card,
        borderWidth: 2,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}>
      <Text style={{ fontSize: 28, color, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

const cardStyle = {
  position: 'absolute' as const,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: colors.card,
  borderRadius: radius.lg,
  borderWidth: 1,
  borderColor: colors.border,
  shadowColor: '#000',
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
  userSelect: 'none' as const, // web: dragging shouldn't select the card's text
};

const stamp = {
  position: 'absolute' as const,
  top: 24,
  borderWidth: 3,
  borderRadius: 8,
  paddingHorizontal: 10,
  paddingVertical: 4,
  transform: [{ rotate: '-8deg' }],
};

const stampText = { fontSize: 26, fontWeight: '900' as const, letterSpacing: 2 };
