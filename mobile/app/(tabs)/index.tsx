import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { View } from 'react-native';

import { InstallCard } from '@/components/InstallCard';
import { ProductRow } from '@/components/ProductRow';
import { Text } from '@/components/Text';
import {
  Appear,
  ErrorState,
  H1,
  Icon,
  Loading,
  MascotSpot,
  Muted,
  PressableScale,
  Row,
  Screen,
  SectionHeader,
  styles,
} from '@/components/ui';
import { api } from '@/lib/api';
import { money, weekday } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, radius, shadow, space } from '@/lib/theme';
import type { Deal, Home } from '@/lib/types';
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
    <Screen onRefresh={reload} refreshing={loading}>
      <Appear>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Muted style={{ fontSize: 14 }}>{t('homeSubtitle')}</Muted>
            <H1>
              {t('hello')} {data.user.display_name}
            </H1>
          </View>
          {/* Profile lives in the corner of Home, not in its own tab. */}
          <PressableScale
            accessibilityLabel={t('profile')}
            onPress={() => router.push('/profile')}
            scaleTo={0.9}
            style={{
              width: 46,
              height: 46,
              borderRadius: 23,
              backgroundColor: colors.card,
              alignItems: 'center',
              justifyContent: 'center',
              ...shadow,
            }}>
            <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 18 }}>
              {data.user.display_name.slice(0, 1).toUpperCase()}
            </Text>
          </PressableScale>
        </Row>
      </Appear>

      <InstallCard />

      <Appear index={1}>
        <SavingsCard savings={data.savings} />
      </Appear>

      <Appear index={2}>
        <BasketCard home={data} />
      </Appear>

      <Appear index={3}>
        <PressableScale onPress={() => router.navigate('/chef')}>
          <MascotSpot message={t('openChef')} />
        </PressableScale>
      </Appear>

      <SectionHeader title={t('dealsForYou')} />
      {yours.length ? (
        yours.map((d, i) => (
          <Appear key={`${d.product.id}-${d.deal.store_id}`} index={i + 4}>
            <DealRow deal={d} />
          </Appear>
        ))
      ) : (
        <Muted>{t('dealsNone')}</Muted>
      )}

      {popular.length ? (
        <>
          <SectionHeader title={t('dealsPopular')} action={t('seeAll')} onAction={() => router.navigate('/compare')} />
          {popular.map((d, i) => (
            <Appear key={`${d.product.id}-${d.deal.store_id}`} index={i + 4}>
              <DealRow deal={d} />
            </Appear>
          ))}
        </>
      ) : null}

      <Muted style={{ textAlign: 'center', marginTop: space(2) }}>
        {t('statsLine', { n: data.stats.price_reports_30d.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA') })}
      </Muted>
    </Screen>
  );
}

/** "Saved with GrocerEZ": the number that shows the app is worth opening. */
function SavingsCard({ savings }: { savings: Home['savings'] }) {
  const { t, lang } = useLang();
  return (
    <LinearGradient
      colors={[colors.primary, colors.primaryDark]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: radius.lg, padding: space(5), gap: space(1), ...shadow }}>
      <Row style={{ gap: space(2) }}>
        <Icon name="trending-down" size={16} color="#BFE3CD" />
        <Text style={{ color: '#BFE3CD', fontWeight: '600' }}>{t('savedTitle')}</Text>
      </Row>
      {savings.purchases ? (
        <>
          <Row style={{ alignItems: 'baseline', gap: space(2) }}>
            <Text style={{ color: '#fff', fontSize: 40, fontWeight: '800', letterSpacing: -1.2 }}>
              {money(savings.month_cents, lang)}
            </Text>
            <Text style={{ color: '#BFE3CD', fontWeight: '600' }}>{t('savedThisMonth')}</Text>
          </Row>
          <Text style={{ color: '#fff', fontWeight: '600' }}>
            {money(savings.total_cents, lang)} {t('savedTotal')} · {t('savedPurchases', { n: savings.purchases })}
          </Text>
          <Text style={{ color: '#BFE3CD', fontSize: 12, marginTop: space(1), lineHeight: 17 }}>{t('savedHow')}</Text>
        </>
      ) : (
        <Text style={{ color: '#fff', marginTop: space(1) }}>{t('savedEmpty')}</Text>
      )}
    </LinearGradient>
  );
}

function BasketCard({ home }: { home: Home }) {
  const { t, lang } = useLang();
  const plan = home.basket;
  return (
    <PressableScale onPress={() => router.navigate('/list')} style={[styles.card, { gap: space(1) }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: space(2) }}>
          <Icon name="cart-outline" size={18} color={colors.primary} />
          <Text style={{ color: colors.muted, fontWeight: '600' }}>
            {t('basketTitle')} · {home.list_count} {t('items')}
          </Text>
        </Row>
        <Icon name="chevron-forward" size={18} color={colors.faint} />
      </Row>
      {plan.best_store ? (
        <>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 }}>
            {plan.best_store.store_name} · {money(plan.best_store.total_cents, lang)}
          </Text>
          {plan.best_pair ? (
            <Muted>
              {t('orSplit')}: {plan.best_pair.stores.join(' + ')} · {money(plan.best_pair.total_cents, lang)} (
              {plan.recommend_pair ? t('worthIt') : t('notWorthIt')})
            </Muted>
          ) : null}
        </>
      ) : (
        <Muted>{t('basketEmpty')}</Muted>
      )}
    </PressableScale>
  );
}

function DealRow({ deal }: { deal: Deal }) {
  const { t, lang } = useLang();
  const until = deal.deal.valid_until ? ` · ${t('until')} ${weekday(deal.deal.valid_until, lang)}` : '';
  return <ProductRow product={{ ...deal.product, best: deal.deal }} subtitle={`-${deal.savings_pct}%${until}`} />;
}
