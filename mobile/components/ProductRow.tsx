import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { money, productName, unitPrice } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { ProductSummary } from '@/lib/types';

import { Muted, Row, SalePill, styles } from './ui';

export function ProductRow({ product, subtitle }: { product: ProductSummary; subtitle?: string }) {
  const { lang, t } = useLang();
  const best = product.best;
  return (
    <Pressable
      onPress={() => router.push(`/product/${product.id}`)}
      style={({ pressed }) => [
        styles.card,
        { flexDirection: 'row', alignItems: 'center', gap: space(3), opacity: pressed ? 0.7 : 1 },
      ]}>
      <Text style={{ fontSize: 30 }}>{product.emoji}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '700', color: colors.text }} numberOfLines={1}>
          {productName(product, lang)}
        </Text>
        <Muted numberOfLines={1}>
          {[product.brand, !subtitle && best ? t('storesCount', { n: product.store_count }) : '']
            .filter(Boolean)
            .join(' · ')}
        </Muted>
        {subtitle ? (
          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.accent }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {best ? (
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          {best.kind === 'sale' ? <SalePill /> : null}
          <Row style={{ gap: space(1.5) }}>
            {best.kind === 'sale' && best.regular_cents ? (
              <Text style={styles.strike}>{money(best.regular_cents, lang)}</Text>
            ) : null}
            <Text style={styles.price}>{money(best.price_cents, lang)}</Text>
          </Row>
          <Muted>
            {best.store_name} · {unitPrice(best.unit_price_cents, best.unit_label, lang)}
          </Muted>
        </View>
      ) : (
        <Muted>—</Muted>
      )}
    </Pressable>
  );
}
