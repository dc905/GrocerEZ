import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { ProductRow } from '@/components/ProductRow';
import { Card, ErrorState, H1, H2, Loading, MascotSpot, Muted, Row, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { money, weekday } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import type { Deal, ListPlan } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function HomeScreen() {
  const { t, lang } = useLang();
  const { data, error, loading, reload } = useApi(api.home);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const yours = data.deals.filter((d) => d.yours);
  const popular = data.deals.filter((d) => !d.yours).slice(0, 4);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <H1>
            {t('hello')} {data.user.display_name} 👋
          </H1>
          <Muted>{t('homeSubtitle')}</Muted>
        </View>
        {/* Profile lives in the corner of Home, not in its own tab. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile')}
          onPress={() => router.push('/profile')}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>
            {data.user.display_name.slice(0, 1).toUpperCase()}
          </Text>
        </Pressable>
      </Row>

      <BasketCard plan={data.basket} count={data.list_count} />

      <Pressable onPress={() => router.navigate('/chef')}>
        <MascotSpot message={t('openChef')} />
      </Pressable>

      <H2>{t('dealsForYou')}</H2>
      {yours.length ? yours.map((d) => <DealRow key={`${d.product.id}-${d.deal.store_id}`} deal={d} />) : <Muted>{t('dealsNone')}</Muted>}

      {popular.length ? (
        <>
          <H2>{t('dealsPopular')}</H2>
          {popular.map((d) => (
            <DealRow key={`${d.product.id}-${d.deal.store_id}`} deal={d} />
          ))}
        </>
      ) : null}

      <Muted style={{ textAlign: 'center' }}>
        {t('statsLine', { n: data.stats.price_reports_30d.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA') })}
      </Muted>
    </Screen>
  );
}

function BasketCard({ plan, count }: { plan: ListPlan; count: number }) {
  const { t, lang } = useLang();
  return (
    <Pressable onPress={() => router.navigate('/list')}>
      <Card style={{ backgroundColor: colors.primary, borderColor: colors.primary }}>
        <Text style={{ color: '#D7EBDF', fontWeight: '600' }}>
          {t('basketTitle')} · {count} {t('items')}
        </Text>
        {plan.best_store ? (
          <>
            <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>
              {plan.best_store.store_name} · {money(plan.best_store.total_cents, lang)}
            </Text>
            {plan.best_pair ? (
              <Text style={{ color: '#D7EBDF' }}>
                {t('orSplit')}: {plan.best_pair.stores.join(' + ')} · {money(plan.best_pair.total_cents, lang)} (
                {plan.recommend_pair ? t('worthIt') : t('notWorthIt')})
              </Text>
            ) : null}
          </>
        ) : (
          <Text style={{ color: '#fff' }}>{t('basketEmpty')}</Text>
        )}
      </Card>
    </Pressable>
  );
}

function DealRow({ deal }: { deal: Deal }) {
  const { t, lang } = useLang();
  const until = deal.deal.valid_until ? ` · ${t('until')} ${weekday(deal.deal.valid_until, lang)}` : '';
  return <ProductRow product={{ ...deal.product, best: deal.deal }} subtitle={`-${deal.savings_pct}%${until}`} />;
}
