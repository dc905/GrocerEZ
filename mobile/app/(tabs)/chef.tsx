import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { deckKey, SwipeDeck, type SwipeResult } from '@/components/SwipeDeck';
import { Text } from '@/components/Text';
import {
  Appear,
  Button,
  Card,
  Chip,
  ErrorState,
  Field,
  H1,
  H2,
  Icon,
  Loading,
  MascotSpot,
  Muted,
  PressableScale,
  Row,
  Screen,
} from '@/components/ui';
import { api } from '@/lib/api';
import { money, recipeTitle, tagLabel } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { Lang, PickReason, Taste } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ChefScreen() {
  const { t } = useLang();
  const [mode, setMode] = useState<'discover' | 'ideas' | 'week'>('discover');
  return (
    <Screen scroll={mode !== 'discover'}>
      <H1>{t('tabChef')}</H1>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, marginHorizontal: -space(5) }}
        contentContainerStyle={{ gap: space(2), paddingHorizontal: space(5) }}>
        <Chip
          label={t('chefDiscover')}
          icon="albums-outline"
          active={mode === 'discover'}
          onPress={() => setMode('discover')}
        />
        <Chip label={t('chefIdeas')} icon="sparkles" active={mode === 'ideas'} onPress={() => setMode('ideas')} />
        <Chip label={t('chefWeek')} icon="calendar" active={mode === 'week'} onPress={() => setMode('week')} />
      </ScrollView>
      {mode === 'discover' ? <Discover /> : mode === 'ideas' ? <Ideas /> : <Week />}
    </Screen>
  );
}

function reasonText(r: PickReason, t: ReturnType<typeof useLang>['t'], lang: Lang): string {
  switch (r.code) {
    case 'on_sale':
      return t('reasonOnSale', { item: r.item, store: r.store });
    case 'cheap':
      return t('reasonCheap', { price: money(r.cents, lang) });
    case 'taste':
      return t('reasonTaste');
    case 'quick':
      return t('reasonQuick', { minutes: r.minutes });
    case 'asked':
      return t('reasonAsked');
    default:
      return t('reasonNew');
  }
}

/** "3 ideas for you": deals + price + taste, explained. Uses the AI when the server has a key. */
function Ideas() {
  const { t, lang } = useLang();
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  const { data, error, loading, reload } = useApi(() => api.picks(asked), [asked]);
  const [planned, setPlanned] = useState<Set<number>>(new Set());

  async function plan(id: number) {
    await api.swipe(id, true);
    haptic.success();
    setPlanned((s) => new Set(s).add(id));
  }

  return (
    <>
      <Row style={{ gap: space(2), alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field
            value={q}
            onChangeText={setQ}
            placeholder={t('picksPlaceholder')}
            returnKeyType="search"
            onSubmitEditing={() => setAsked(q)}
          />
        </View>
        <Button title="" icon="sparkles" onPress={() => setAsked(q)} style={{ paddingHorizontal: space(4) }} />
      </Row>
      {error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <Row style={{ gap: space(1.5) }}>
            <Icon name={data.source === 'ai' ? 'sparkles' : 'pricetags-outline'} size={14} color={colors.muted} />
            <Muted style={{ flex: 1 }}>{data.source === 'ai' ? t('picksAi') : t('picksRules')}</Muted>
          </Row>
          {!data.picks.length ? <MascotSpot message={t('deckEmpty')} /> : null}
          {data.picks.map((p, i) => {
            const m = p.recipe;
            const lines = p.reason_text ? [p.reason_text] : p.reasons.slice(0, 2).map((r) => reasonText(r, t, lang));
            return (
              <Appear key={m.id} index={i}>
                <Card>
                  <PressableScale onPress={() => router.push(`/recipe/${m.id}`)}>
                    <Row style={{ gap: space(3) }}>
                      <EmojiBox emoji={m.emoji} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <H2>{recipeTitle(m, lang)}</H2>
                        <Muted>
                          {m.price_complete
                            ? `${money(m.cost_per_serving_cents, lang)} ${t('perServing')} · ${m.minutes} min`
                            : `${t('pricesIncomplete')} · ${m.minutes} min`}
                        </Muted>
                      </View>
                      <Icon name="chevron-forward" size={18} color={colors.faint} />
                    </Row>
                  </PressableScale>
                  {lines.map((line) => (
                    <Row key={line} style={{ gap: space(1.5) }}>
                      <Icon name="checkmark-circle" size={15} color={colors.primary} />
                      <Text style={{ color: colors.text, flex: 1 }}>{line}</Text>
                    </Row>
                  ))}
                  <Button
                    title={planned.has(m.id) ? t('addedToWeek') : t('addToWeek')}
                    icon={planned.has(m.id) ? 'checkmark' : 'calendar-outline'}
                    variant="secondary"
                    disabled={planned.has(m.id)}
                    onPress={() => plan(m.id)}
                  />
                </Card>
              </Appear>
            );
          })}
          <Button title={t('retry')} icon="refresh" variant="ghost" onPress={reload} />
        </>
      ) : null}
    </>
  );
}

function EmojiBox({ emoji }: { emoji: string }) {
  return (
    <View
      style={{
        width: 56,
        height: 56,
        borderRadius: 16,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ fontSize: 32 }}>{emoji}</Text>
    </View>
  );
}

/** "Lebanese, Lentils, Quick" from a taste summary. */
function tasteLine(taste: Taste, lang: Lang): string {
  return taste.likes
    .slice(0, 3)
    .map((tag) => {
      if (tag.startsWith('ing:')) {
        const n = taste.names[tag.slice(4)];
        return n ? (lang === 'fr' ? n.name_fr : n.name_en) : tag.slice(4);
      }
      return tagLabel(tag, lang);
    })
    .join(', ');
}

function Discover() {
  const { t, lang } = useLang();
  const { data, error, loading, reload, setData } = useApi(() => api.deck(12));
  const [lastTaste, setLastTaste] = useState<string | null>(null);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  async function onSwipe({ item, verdict }: SwipeResult) {
    const remaining = (data ?? []).filter((c) => deckKey(c) !== deckKey(item));
    setData(remaining); // optimistic: the card is gone immediately
    try {
      const taste =
        item.kind === 'meal'
          ? await api.swipe(item.recipe.id, verdict === 'like')
          : await api.swipeIngredient(item.ingredient.group_slug, verdict);
      if (taste.likes.length) setLastTaste(tasteLine(taste, lang));
    } catch {
      // keep going; the card will come back next time the deck loads
    }
    // Ingredient answers change the ranking (and "never" can hide meals already
    // in the deck), so fetch a fresh deck; otherwise only refill when running low.
    if (item.kind === 'ingredient' || remaining.length < 4) reload();
  }

  if (!data.length) {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <MascotSpot message={t('deckEmpty')} />
      </View>
    );
  }

  const onboarding = data[0].kind === 'ingredient' && !lastTaste;
  return (
    <View style={{ flex: 1, gap: space(3) }}>
      <Row style={{ gap: space(2) }}>
        <Icon name={lastTaste ? 'heart' : 'hand-left-outline'} size={16} color={colors.primary} />
        <Muted style={{ flex: 1 }} numberOfLines={1}>
          {lastTaste ? `${t('likes')} : ${lastTaste}` : onboarding ? t('onboardingTitle') : t('swipeHint')}
        </Muted>
      </Row>
      <SwipeDeck items={data} onSwipe={onSwipe} onOpen={(c) => router.push(`/recipe/${c.id}`)} />
    </View>
  );
}

function Week() {
  const { t, lang } = useLang();
  const { data, error, loading, reload } = useApi(api.plan);
  const [added, setAdded] = useState<Set<number>>(new Set());

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const progress = (
    <Card style={{ gap: space(2) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '700', color: colors.text }}>
          {t('weekProgress', { planned: data.progress.planned, target: data.progress.target })}
        </Text>
        <Muted>{t('cookingFor', { n: data.cook_servings })}</Muted>
      </Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.primarySoft, overflow: 'hidden' }}>
        <View
          style={{
            height: 8,
            width: `${Math.min(100, (100 * data.progress.planned) / data.progress.target)}%`,
            backgroundColor: colors.primary,
          }}
        />
      </View>
    </Card>
  );

  if (!data.meals.length)
    return (
      <>
        {progress}
        <MascotSpot message={t('weekEmpty')} />
      </>
    );

  async function addAll(recipeId: number) {
    await api.recipeToList(recipeId);
    setAdded((s) => new Set(s).add(recipeId));
  }

  return (
    <>
      {progress}
      <Appear>
        <Card style={{ backgroundColor: colors.primary }}>
          <Text style={{ color: '#CDE8D7', fontWeight: '600' }}>{t('weekTotal')}</Text>
          <Text style={{ fontSize: 32, fontWeight: '800', color: '#fff', letterSpacing: -0.8 }}>
            {money(data.total_to_buy_cents, lang)}
          </Text>
          <Text style={{ color: '#CDE8D7', fontSize: 12, lineHeight: 17 }}>{t('twoPrices')}</Text>
        </Card>
      </Appear>
      {data.meals.map((m, i) => (
        <Appear key={m.id} index={i + 1}>
          <Card>
            <PressableScale onPress={() => router.push(`/recipe/${m.id}`)}>
              <Row style={{ gap: space(3) }}>
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 16,
                    backgroundColor: colors.primarySoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text style={{ fontSize: 32 }}>{m.emoji}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <H2>{recipeTitle(m, lang)}</H2>
                  <Muted>
                    {m.price_complete
                      ? `${money(m.cost_per_serving_cents, lang)} ${t('perServing')} · ${money(m.cost_to_buy_cents, lang)} ${t('toBuy')}`
                      : t('pricesIncomplete')}
                  </Muted>
                </View>
                <Icon name="chevron-forward" size={18} color={colors.faint} />
              </Row>
            </PressableScale>
            <Row style={{ gap: space(2) }}>
              <Button
                title={added.has(m.id) ? t('addedToList') : t('addToList')}
                icon={added.has(m.id) ? 'checkmark' : 'cart-outline'}
                disabled={added.has(m.id)}
                onPress={() => addAll(m.id)}
                style={{ flex: 1 }}
              />
              <Button
                title={t('remove')}
                variant="ghost"
                onPress={async () => {
                  await api.removeFromPlan(m.id);
                  reload();
                }}
              />
            </Row>
          </Card>
        </Appear>
      ))}
    </>
  );
}
