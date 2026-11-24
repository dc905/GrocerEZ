import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { SwipeDeck } from '@/components/SwipeDeck';
import { Button, Card, Chip, ErrorState, H1, H2, Loading, MascotSpot, Muted, Row, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { money, recipeTitle, tagLabel } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { RecipeCard } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ChefScreen() {
  const { t } = useLang();
  const [mode, setMode] = useState<'discover' | 'week'>('discover');
  return (
    <Screen scroll={mode === 'week'}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H1>{t('tabChef')}</H1>
        <Row style={{ gap: space(2) }}>
          <Chip label={t('chefDiscover')} active={mode === 'discover'} onPress={() => setMode('discover')} />
          <Chip label={t('chefWeek')} active={mode === 'week'} onPress={() => setMode('week')} />
        </Row>
      </Row>
      {mode === 'discover' ? <Discover /> : <Week />}
    </Screen>
  );
}

function Discover() {
  const { t, lang } = useLang();
  const { data, error, loading, reload, setData } = useApi(() => api.deck(10));
  const [lastTaste, setLastTaste] = useState<string | null>(null);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  async function onSwipe(card: RecipeCard, liked: boolean) {
    const remaining = (data ?? []).filter((c) => c.id !== card.id);
    setData(remaining); // optimistic: the card is gone immediately
    try {
      const taste = await api.swipe(card.id, liked);
      if (taste.likes.length) setLastTaste(taste.likes.slice(0, 3).map((x) => tagLabel(x, lang)).join(', '));
    } catch {
      // keep going; the swipe will be retried next time the deck loads
    }
    if (remaining.length < 3) reload(); // refill, ranked with the new taste
  }

  if (!data.length) {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <MascotSpot message={t('deckEmpty')} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, gap: space(3) }}>
      <Muted>{lastTaste ? `${t('likes')} : ${lastTaste}` : t('swipeHint')}</Muted>
      <SwipeDeck cards={data} onSwipe={onSwipe} onOpen={(c) => router.push(`/recipe/${c.id}`)} />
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

  if (!data.meals.length) return <MascotSpot message={t('weekEmpty')} />;

  async function addAll(recipeId: number) {
    await api.recipeToList(recipeId);
    setAdded((s) => new Set(s).add(recipeId));
  }

  return (
    <>
      <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
        <Muted>{t('weekTotal')}</Muted>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.primary }}>
          {money(data.total_to_buy_cents, lang)}
        </Text>
        <Muted>{t('twoPrices')}</Muted>
      </Card>
      {data.meals.map((m) => (
        <Card key={m.id}>
          <Pressable onPress={() => router.push(`/recipe/${m.id}`)}>
            <Row style={{ gap: space(3) }}>
              <Text style={{ fontSize: 36 }}>{m.emoji}</Text>
              <View style={{ flex: 1 }}>
                <H2>{recipeTitle(m, lang)}</H2>
                <Muted>
                  {money(m.cost_per_serving_cents, lang)} {t('perServing')} · {money(m.cost_to_buy_cents, lang)}{' '}
                  {t('toBuy')}
                </Muted>
              </View>
            </Row>
          </Pressable>
          <Row style={{ gap: space(2) }}>
            <Button
              title={added.has(m.id) ? t('addedToList') : t('addToList')}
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
      ))}
    </>
  );
}
