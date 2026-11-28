import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import { Text } from '@/components/Text';

import { AllergenInfo, NutritionCard } from '@/components/Health';
import { PriceHistoryChart } from '@/components/PriceHistoryChart';
import { EmojiTile, ProductRow } from '@/components/ProductRow';
import { ReportPriceSheet } from '@/components/ReportPriceSheet';
import {
  Banner,
  Button,
  Card,
  ConfidenceBadge,
  ErrorState,
  H1,
  H2,
  Loading,
  Muted,
  Pill,
  Row,
  SalePill,
  Screen,
  StoreDot,
  styles,
} from '@/components/ui';
import { api } from '@/lib/api';
import { money, productName, recipeTitle, timeAgo, unitPrice, weekday } from '@/lib/format';
import { allergenLabel, useLang, type StringKey } from '@/lib/i18n';
import { useProfile } from '@/lib/profile';
import { colors, space } from '@/lib/theme';
import type { ProductDetail, StorePrice } from '@/lib/types';
import { useApi } from '@/lib/useApi';

const SOURCE_KEYS: Record<string, StringKey> = {
  receipt: 'sourceReceipt',
  flyer: 'sourceFlyer',
  scan: 'sourceScan',
  manual: 'sourceManual',
};

const NUTRI_COLORS: Record<string, string> = { a: '#038141', b: '#85BB2F', c: '#FECB02', d: '#EE8100', e: '#E63E11' };

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);
  const { t, lang } = useLang();
  const { profile } = useProfile();
  const { data, error, loading, reload } = useApi(() => api.product(productId), [productId]);
  const [reportStore, setReportStore] = useState<number | undefined>();
  const [sheet, setSheet] = useState(false);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const p = data.product;
  const best = data.by_store[0];
  const myAllergens = (profile?.allergies ?? []).filter(
    (a) => data.group.allergens.includes(a) || data.group.traces.includes(a),
  );
  const openSheet = (storeId?: number) => {
    setReportStore(storeId);
    setSheet(true);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: p.brand || productName(p, lang) }} />

      {/* 1. What it is */}
      <Row style={{ gap: space(4) }}>
        {p.image_url ? (
          <Image
            source={{ uri: p.image_url }}
            style={{ width: 84, height: 84, borderRadius: 18, backgroundColor: colors.card }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <EmojiTile emoji={p.emoji} size={84} bg={colors.card} />
        )}
        <View style={{ flex: 1, gap: space(1) }}>
          <H1>{productName(p, lang)}</H1>
          {p.brand ? (
            <Muted>
              {p.brand}
              {p.store_brand ? ` · ${t('storeBrand')}` : ''}
            </Muted>
          ) : null}
          {p.nutriscore ? <NutriScore grade={p.nutriscore} /> : null}
        </View>
      </Row>

      {myAllergens.length ? (
        <Banner tone="bad" icon="alert-circle">
          {t('productAllergyWarning', { a: myAllergens.map((a) => allergenLabel(a, lang)).join(', ') })}
        </Banner>
      ) : null}

      {/* 2. Best price now, and is it a good price? */}
      {best ? (
        <BestNow detail={data} best={best} />
      ) : (
        <Card style={{ alignItems: 'center', gap: space(3) }}>
          <Muted style={{ textAlign: 'center' }}>{t('noPriceYet')}</Muted>
          <Button title={t('addPrice')} icon="pricetag-outline" onPress={() => openSheet()} />
        </Card>
      )}

      {/* 3. Every store, with the Glassdoor-style report count */}
      <H2>{t('pricesByStore')}</H2>
      <Muted>{t('communityLine', { n: data.reports_30d })}</Muted>
      {data.by_store.map((sp) => (
        <StoreRow key={sp.store_id} sp={sp} onConfirm={() => openSheet(sp.store_id)} />
      ))}
      {data.missing_stores.length ? (
        <Pressable onPress={() => openSheet()}>
          <Muted style={{ color: colors.primary }}>
            {t('notTracked', { stores: data.missing_stores.join(', ') })} → {t('reportTitle')}
          </Muted>
        </Pressable>
      ) : null}
      <Button title={t('reportTitle')} variant="secondary" onPress={() => openSheet()} />

      {/* 4. Allergens and nutrition */}
      {data.group.allergens_unknown ? (
        <Banner tone="warn" icon="help-circle">
          {t('allergensUnknown')}
        </Banner>
      ) : (
        <AllergenInfo
          allergens={data.group.allergens}
          traces={data.group.traces}
          userAllergies={profile?.allergies ?? []}
        />
      )}
      {data.group.nutrition ? (
        <NutritionCard
          title={
            data.group.nutrition_basis === 'unit'
              ? t('nutritionPerUnit')
              : t('nutritionPer100', { u: data.group.nutrition_basis ?? 'g' })
          }
          n={data.group.nutrition}
          caption={data.group.nutrition_source === 'product' ? t('nutritionFromProduct') : t('nutritionSource')}
        />
      ) : null}

      {/* 5. History */}
      <Card>
        <H2>{t('history')}</H2>
        <PriceHistoryChart points={data.history} />
      </Card>

      {/* 6. Cheaper alternatives (store brands, other sizes) */}
      {data.alternatives.length ? (
        <>
          <H2>{t('alternatives')}</H2>
          {data.alternatives.map((a) => (
            <ProductRow key={a.id} product={a} />
          ))}
        </>
      ) : null}

      {/* 7. Recipes that use it (links to Chef) */}
      {data.used_in.length ? (
        <>
          <H2>{t('usedIn')}</H2>
          <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
            {data.used_in.map((r) => (
              <Pressable key={r.id} onPress={() => router.push(`/recipe/${r.id}`)}>
                <Pill label={`${r.emoji} ${recipeTitle(r, lang)}`} fg={colors.primary} bg={colors.primarySoft} />
              </Pressable>
            ))}
          </Row>
        </>
      ) : null}

      <ReportPriceSheet
        visible={sheet}
        productId={productId}
        productLabel={[p.brand, productName(p, lang)].filter(Boolean).join(' ')}
        initialStoreId={reportStore}
        onClose={() => setSheet(false)}
        onSent={reload}
      />
    </Screen>
  );
}

function BestNow({ detail, best }: { detail: ProductDetail; best: StorePrice }) {
  const { t, lang } = useLang();
  const label = {
    good: { text: t('labelGood'), fg: colors.good, bg: colors.primarySoft },
    normal: { text: t('labelNormal'), fg: colors.muted, bg: '#EEEDE8' },
    high: { text: t('labelHigh'), fg: colors.bad, bg: '#FBE3E0' },
  }[detail.label];
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>{t('bestNow')}</Muted>
        <Pill label={label.text} fg={label.fg} bg={label.bg} />
      </Row>
      <Row style={{ gap: space(2), alignItems: 'baseline' }}>
        <Text style={{ fontSize: 34, fontWeight: '800', color: best.kind === 'sale' ? colors.accent : colors.text }}>
          {money(best.price_cents, lang)}
        </Text>
        {best.kind === 'sale' && best.regular_cents ? (
          <Text style={styles.strike}>{money(best.regular_cents, lang)}</Text>
        ) : null}
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
          {t('at')} {best.store_name}
        </Text>
      </Row>
      {/* Unit price is what makes different sizes comparable. */}
      <Text style={{ fontSize: 15, fontWeight: '600', color: colors.primary }}>
        {unitPrice(best.unit_price_cents, best.unit_label, lang)}
      </Text>
      {best.kind === 'sale' && best.valid_until ? (
        <Muted>
          {t('save')} {money(best.savings_cents, lang)} · {t('until')} {weekday(best.valid_until, lang)}
        </Muted>
      ) : null}
      {detail.range_90d ? (
        <Muted>
          {t('range90', { lo: money(detail.range_90d.low_cents, lang), hi: money(detail.range_90d.high_cents, lang) })}
        </Muted>
      ) : null}
    </Card>
  );
}

function StoreRow({ sp, onConfirm }: { sp: StorePrice; onConfirm: () => void }) {
  const { t, lang } = useLang();
  return (
    <Card style={{ gap: space(1.5) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: space(2) }}>
          <StoreDot color={sp.store_color} />
          <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>{sp.store_name}</Text>
          {sp.kind === 'sale' ? <SalePill /> : null}
        </Row>
        <Row style={{ gap: space(1.5) }}>
          {sp.kind === 'sale' && sp.regular_cents ? (
            <Text style={styles.strike}>{money(sp.regular_cents, lang)}</Text>
          ) : null}
          <Text style={styles.price}>{money(sp.price_cents, lang)}</Text>
        </Row>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <ConfidenceBadge level={sp.confidence} count={sp.report_count} />
        <Muted>{unitPrice(sp.unit_price_cents, sp.unit_label, lang)}</Muted>
      </Row>
      <Muted>
        {sp.sources.map((src) => t(SOURCE_KEYS[src] ?? 'sourceManual')).join(' · ')} · {timeAgo(sp.last_seen, lang)}
        {sp.stale ? ` (${t('stale')})` : ''}
      </Muted>
      {sp.confidence === 'low' ? (
        <Pressable onPress={onConfirm}>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('confirmPrice')} →</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

function NutriScore({ grade }: { grade: string }) {
  const { t } = useLang();
  return (
    <Row style={{ gap: space(1.5) }}>
      <Muted>{t('nutrition')}</Muted>
      <Row style={{ gap: 2 }}>
        {['a', 'b', 'c', 'd', 'e'].map((g) => (
          <View
            key={g}
            style={{
              width: g === grade ? 22 : 16,
              height: g === grade ? 22 : 16,
              borderRadius: 4,
              backgroundColor: NUTRI_COLORS[g],
              opacity: g === grade ? 1 : 0.35,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: g === grade ? 13 : 10 }}>{g.toUpperCase()}</Text>
          </View>
        ))}
      </Row>
    </Row>
  );
}
