import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { money, recipeTitle, tagLabel } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { dietLabel, useLang } from '@/lib/i18n';
import { colors, radius, shadow, space } from '@/lib/theme';
import type { DeckItem, IngredientCard, IngredientVerdict, RecipeCard } from '@/lib/types';

import { Text } from './Text';
import { Icon, Muted, PressableScale, Row, type IconName } from './ui';

const SWIPE_THRESHOLD = 110;

export type SwipeResult = { item: DeckItem; verdict: IngredientVerdict };

export function deckKey(item: DeckItem): string {
  return item.kind === 'meal' ? `m${item.recipe.id}` : `i${item.ingredient.group_slug}`;
}

/**
 * Tinder-style deck. The drag runs on the UI thread (Gesture Handler +
 * Reanimated), so the card follows the finger at full frame rate.
 * Meals: right = like, left = nope. Ingredients also get a "Never" button.
 */
export function SwipeDeck({
  items,
  onSwipe,
  onOpen,
}: {
  items: DeckItem[];
  onSwipe: (r: SwipeResult) => void;
  onOpen: (recipe: RecipeCard) => void;
}) {
  const { width } = useWindowDimensions();
  const { t } = useLang();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const top = items[0];
  const next = items[1];
  const topKey = top ? deckKey(top) : '';

  // New top card: start from the centre.
  useEffect(() => {
    x.value = 0;
    y.value = 0;
  }, [topKey, x, y]);

  const finish = (verdict: IngredientVerdict) => {
    if (!top) return;
    if (verdict === 'never') haptic.warning();
    else haptic.success();
    onSwipe({ item: top, verdict });
  };

  const flyOut = (verdict: IngredientVerdict) => {
    if (verdict === 'never') {
      y.value = withTiming(900, { duration: 260 }, () => scheduleOnRN(finish, verdict));
      return;
    }
    const dir = verdict === 'like' ? 1 : -1;
    x.value = withTiming(dir * width * 1.4, { duration: 230 }, () => scheduleOnRN(finish, verdict));
  };

  const crossed = () => haptic.light();

  const pan = usePanGesture({
    minDistance: 6,
    onUpdate: (e) => {
      'worklet';
      const before = Math.abs(x.value) > SWIPE_THRESHOLD;
      x.value = e.translationX;
      y.value = e.translationY * 0.25;
      if (!before && Math.abs(x.value) > SWIPE_THRESHOLD) scheduleOnRN(crossed);
    },
    onDeactivate: (e) => {
      'worklet';
      const fling = Math.abs(e.velocityX) > 900;
      if (e.translationX > SWIPE_THRESHOLD || (fling && e.velocityX > 0)) {
        x.value = withTiming(width * 1.4, { duration: 200 }, () => scheduleOnRN(finish, 'like'));
      } else if (e.translationX < -SWIPE_THRESHOLD || (fling && e.velocityX < 0)) {
        x.value = withTiming(-width * 1.4, { duration: 200 }, () => scheduleOnRN(finish, 'dislike'));
      } else {
        x.value = withSpring(0, { damping: 16, stiffness: 180 });
        y.value = withSpring(0, { damping: 16, stiffness: 180 });
      }
    },
  });

  const topStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { rotate: `${interpolate(x.value, [-width, 0, width], [-14, 0, 14])}deg` },
    ],
  }));
  const nextStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.abs(x.value) / SWIPE_THRESHOLD);
    return { transform: [{ scale: 0.94 + 0.06 * progress }], opacity: 0.6 + 0.4 * progress };
  });
  const likeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [20, SWIPE_THRESHOLD], [0, 1], Extrapolation.CLAMP),
  }));
  const nopeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-SWIPE_THRESHOLD, -20], [1, 0], Extrapolation.CLAMP),
  }));

  if (!top) return null;

  return (
    <View style={{ flex: 1, gap: space(4) }}>
      <View style={{ flex: 1, minHeight: 420 }}>
        {next ? (
          <Animated.View key={deckKey(next)} style={[cardStyle, nextStyle]}>
            <CardBody item={next} />
          </Animated.View>
        ) : null}
        <GestureDetector gesture={pan}>
          <Animated.View key={topKey} style={[cardStyle, topStyle]}>
            <Pressable
              style={{ flex: 1 }}
              disabled={top.kind !== 'meal'}
              onPress={() => top.kind === 'meal' && onOpen(top.recipe)}>
              <CardBody item={top} />
            </Pressable>
            <Animated.View style={[stamp, { left: 22, borderColor: colors.like }, likeStyle]}>
              <Text style={[stampText, { color: colors.like }]}>{top.kind === 'meal' ? 'MIAM' : t('like')}</Text>
            </Animated.View>
            <Animated.View style={[stamp, { right: 22, borderColor: colors.nope }, nopeStyle]}>
              <Text style={[stampText, { color: colors.nope }]}>{t('nope').toUpperCase()}</Text>
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>

      <Row style={{ justifyContent: 'center', gap: space(6) }}>
        <RoundButton icon="close" color={colors.nope} label={t('nope')} onPress={() => flyOut('dislike')} />
        {top.kind === 'ingredient' ? (
          <RoundButton icon="ban" color={colors.muted} label={t('never')} small onPress={() => flyOut('never')} />
        ) : null}
        <RoundButton icon="heart" color={colors.like} label={t('like')} onPress={() => flyOut('like')} />
      </Row>
      {top.kind === 'ingredient' ? <Muted style={{ textAlign: 'center' }}>{t('neverHint')}</Muted> : null}
    </View>
  );
}

function CardBody({ item }: { item: DeckItem }) {
  return item.kind === 'meal' ? <MealBody card={item.recipe} /> : <IngredientBody ing={item.ingredient} />;
}

function MealBody({ card }: { card: RecipeCard }) {
  const { lang, t } = useLang();
  const tags = card.tags.filter((tag) => tag.startsWith('cuisine:') || tag.startsWith('protein:'));
  const diets = card.diets.filter((d) => d === 'vegetarian' || d === 'vegan' || d === 'gluten-free');
  return (
    <View style={{ flex: 1 }}>
      <LinearGradient
        colors={['#E6F4EB', '#CFE9D9']}
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
        }}>
        <Text style={{ fontSize: 120 }}>{card.emoji}</Text>
        <View style={{ position: 'absolute', top: space(4), left: space(4) }}>
          <Row style={{ gap: space(1.5) }}>
            {diets.map((d) => (
              <Tag key={d} label={dietLabel(d, lang)} icon="leaf" />
            ))}
          </Row>
        </View>
      </LinearGradient>
      <View style={{ padding: space(5), gap: space(2.5) }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, letterSpacing: -0.5 }}>
          {recipeTitle(card, lang)}
        </Text>
        <Row style={{ flexWrap: 'wrap', gap: space(1.5) }}>
          <Tag label={`${card.minutes} min`} icon="time-outline" />
          <Tag label={`${card.cook_servings} ${t('servings')}`} icon="people-outline" />
          <Tag label={`${card.nutrition_per_serving.kcal} kcal`} icon="flame-outline" />
          {tags.map((tag) => (
            <Tag key={tag} label={tagLabel(tag, lang)} />
          ))}
        </Row>
        {card.price_complete ? (
          <Row style={{ alignItems: 'baseline', gap: space(1.5), marginTop: space(1) }}>
            <Text style={{ fontSize: 30, fontWeight: '800', color: colors.primary, letterSpacing: -0.8 }}>
              {money(card.cost_per_serving_cents, lang)}
            </Text>
            <Muted>{t('perServing')}</Muted>
            <View style={{ flex: 1 }} />
            <Muted>
              {money(card.cost_to_buy_cents, lang)} {t('toBuy')}
            </Muted>
          </Row>
        ) : (
          <Row style={{ gap: space(1.5), marginTop: space(1) }}>
            <Icon name="help-circle-outline" size={18} color={colors.muted} />
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.muted }}>{t('pricesIncomplete')}</Text>
          </Row>
        )}
        {card.best_store && card.price_complete ? (
          <Row style={{ gap: space(1.5) }}>
            <Icon name="storefront-outline" size={14} color={colors.muted} />
            <Muted>
              {t('cheapestAt')} {card.best_store.store_name} · {money(card.best_store.total_cents, lang)}
            </Muted>
          </Row>
        ) : null}
      </View>
    </View>
  );
}

function IngredientBody({ ing }: { ing: IngredientCard }) {
  const { lang, t } = useLang();
  return (
    <LinearGradient
      colors={['#FFF6EC', '#FFE6CF']}
      style={{
        flex: 1,
        borderRadius: radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: space(3),
        padding: space(6),
      }}>
      <Muted style={{ textTransform: 'uppercase', letterSpacing: 1, fontWeight: '700' }}>
        {t('ingredientQuestion')}
      </Muted>
      <Text style={{ fontSize: 120 }}>{ing.emoji}</Text>
      <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text, textAlign: 'center' }}>
        {lang === 'fr' ? ing.name_fr : ing.name_en}
      </Text>
      <Muted>{t('ingredientUsedIn', { n: ing.recipe_count })}</Muted>
    </LinearGradient>
  );
}

function Tag({ label, icon }: { label: string; icon?: IconName }) {
  return (
    <Row style={{ backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, gap: 4 }}>
      {icon ? <Icon name={icon} size={12} color={colors.muted} /> : null}
      <Text style={{ fontSize: 12, color: colors.text, fontWeight: '500' }}>{label}</Text>
    </Row>
  );
}

function RoundButton({
  icon,
  color,
  label,
  onPress,
  small,
}: {
  icon: IconName;
  color: string;
  label: string;
  onPress: () => void;
  small?: boolean;
}) {
  const size = small ? 52 : 66;
  return (
    <PressableScale
      accessibilityLabel={label}
      onPress={onPress}
      scaleTo={0.88}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.card,
        alignItems: 'center',
        justifyContent: 'center',
        ...shadow,
      }}>
      <Icon name={icon} size={small ? 22 : 30} color={color} />
    </PressableScale>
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
  ...shadow,
  shadowOpacity: 0.12,
  userSelect: 'none' as const, // web: dragging shouldn't select the card's text
};

const stamp = {
  position: 'absolute' as const,
  top: 28,
  borderWidth: 3,
  borderRadius: 10,
  paddingHorizontal: 12,
  paddingVertical: 4,
  backgroundColor: 'rgba(255,255,255,0.85)',
  transform: [{ rotate: '-10deg' }],
};

const stampText = { fontSize: 26, fontWeight: '800' as const, letterSpacing: 2 };
