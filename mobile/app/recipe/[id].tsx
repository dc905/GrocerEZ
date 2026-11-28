import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/Text';

import { AllergenInfo, BlockedBanner, DietPills, NutritionCard } from '@/components/Health';
import {
  Appear,
  Banner,
  Button,
  Card,
  ErrorState,
  H1,
  H2,
  Icon,
  type IconName,
  Loading,
  Muted,
  Row,
  SalePill,
  Screen,
} from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useProfile } from '@/lib/profile';
import { api } from '@/lib/api';
import { money, quantity, recipeTitle, tagLabel } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipeId = Number(id);
  const { t, lang } = useLang();
  const { data, error, loading, reload } = useApi(() => api.recipe(recipeId), [recipeId]);
  const [added, setAdded] = useState(false);
  const { profile } = useProfile();

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const steps = lang === 'fr' ? data.steps_fr : data.steps_en;

  return (
    <Screen>
      <Stack.Screen options={{ title: recipeTitle(data, lang) }} />
      <Appear>
        <LinearGradient
          colors={['#E6F4EB', '#CFE9D9']}
          style={{ alignItems: 'center', borderRadius: radius.lg, paddingVertical: space(8) }}>
          <Text style={{ fontSize: 96 }}>{data.emoji}</Text>
        </LinearGradient>
      </Appear>
      <BlockedBanner reasons={data.blocked_reasons} neverNames={profile?.never_names ?? {}} />
      <H1>{recipeTitle(data, lang)}</H1>
      <Row style={{ gap: space(3), flexWrap: 'wrap' }}>
        <Meta icon="time-outline" label={`${data.minutes} min`} />
        <Meta icon="people-outline" label={`${data.cook_servings} ${t('servings')}`} />
        <Meta icon="flame-outline" label={`${data.nutrition_per_serving.kcal} kcal`} />
        {data.tags
          .filter((x) => x.startsWith('cuisine:') || (x.startsWith('protein:') && x !== 'protein:none'))
          .map((x) => (
            <Meta key={x} label={tagLabel(x, lang)} />
          ))}
      </Row>
      <DietPills diets={data.diets} />

      {/* The two prices, side by side */}
      {!data.price_complete ? (
        <Banner tone="info" icon="help-circle">
          {t('pricesIncomplete')}
        </Banner>
      ) : null}
      <Row style={{ gap: space(3) }}>
        <Card style={{ flex: 1, backgroundColor: colors.primarySoft }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.primary }}>
            {money(data.cost_per_serving_cents, lang)}
          </Text>
          <Muted>{t('perServing')}</Muted>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>
            {money(data.cost_to_buy_cents, lang)}
          </Text>
          <Muted>{t('toBuy')}</Muted>
        </Card>
      </Row>
      <Muted>{t('twoPrices')}</Muted>

      <Row style={{ gap: space(2) }}>
        <Button
          title={added ? t('addedToList') : t('addToList')}
          icon={added ? 'checkmark' : 'cart-outline'}
          disabled={added}
          style={{ flex: 1 }}
          onPress={async () => {
            await api.swipe(recipeId, true); // adding it means you want it this week
            await api.recipeToList(recipeId);
            haptic.success();
            setAdded(true);
          }}
        />
      </Row>

      <H2>{t('ingredients')}</H2>
      <Card style={{ gap: space(3) }}>
        {data.lines.map((line) => (
          <Pressable
            key={line.group_slug}
            disabled={!line.product_id}
            onPress={() => line.product_id && router.push(`/product/${line.product_id}`)}>
            <Row style={{ gap: space(3), opacity: line.pantry ? 0.6 : 1 }}>
              <Text style={{ fontSize: 22 }}>{line.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>
                  {lang === 'fr' ? line.name_fr : line.name_en} · {quantity(line.quantity, line.unit)}
                </Text>
                <Muted>
                  {line.pantry
                    ? t('pantry')
                    : line.store_name
                      ? `${line.packs} × ${[line.product_brand, lang === 'fr' ? line.product_name_fr : line.product_name_en].filter(Boolean).join(' ')} ${t('at')} ${line.store_name}`
                      : '—'}
                </Muted>
              </View>
              {!line.pantry && line.cost_to_buy_cents ? (
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  {line.on_sale ? <SalePill /> : null}
                  <Text style={{ fontWeight: '700', color: colors.text }}>{money(line.cost_to_buy_cents, lang)}</Text>
                </View>
              ) : null}
            </Row>
          </Pressable>
        ))}
      </Card>

      <AllergenInfo allergens={data.allergens} traces={data.traces} userAllergies={profile?.allergies ?? []} />
      <NutritionCard title={t('nutritionPerServing')} n={data.nutrition_per_serving} footnote />

      {data.store_totals.length ? (
        <Card>
          <H2>{t('whereToBuy')}</H2>
          {data.store_totals.map((s, i) => (
            <Row key={s.store_id} style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontWeight: i === 0 ? '800' : '400' }}>
                {i === 0 ? '🏆 ' : ''}
                {s.store_name}
              </Text>
              <Text style={{ color: colors.text, fontWeight: i === 0 ? '800' : '400' }}>
                {money(s.total_cents, lang)}
              </Text>
            </Row>
          ))}
        </Card>
      ) : null}

      <H2>{t('steps')}</H2>
      {steps.map((s, i) => (
        <Row key={i} style={{ gap: space(3), alignItems: 'flex-start' }}>
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{i + 1}</Text>
          </View>
          <Text style={{ flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 }}>{s}</Text>
        </Row>
      ))}
    </Screen>
  );
}

function Meta({ icon, label }: { icon?: IconName; label: string }) {
  return (
    <Row style={{ gap: 4 }}>
      {icon ? <Icon name={icon} size={14} color={colors.muted} /> : null}
      <Muted style={{ fontSize: 14 }}>{label}</Muted>
    </Row>
  );
}
