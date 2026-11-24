import { router } from 'expo-router';
import { View } from 'react-native';

import { money, productName, unitPrice } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { ProductSummary } from '@/lib/types';

import { Text } from './Text';
import { Muted, PressableScale, Row, SalePill, styles } from './ui';

export function EmojiTile({ emoji, size = 48, bg = colors.bg }: { emoji: string; size?: number; bg?: string }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ fontSize: size * 0.56 }}>{emoji}</Text>
    </View>
  );
}

export function ProductRow({ product, subtitle }: { product: ProductSummary; subtitle?: string }) {
  const { lang, t } = useLang();
  const best = product.best;
  return (
    <PressableScale
      onPress={() => router.push(`/product/${product.id}`)}
      style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) }]}>
      <EmojiTile emoji={product.emoji} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '700', color: colors.text, fontSize: 15 }} numberOfLines={2}>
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
        <View style={{ alignItems: 'flex-end', gap: 3 }}>
          {best.kind === 'sale' ? <SalePill /> : null}
          <Row style={{ gap: space(1.5) }}>
            {best.kind === 'sale' && best.regular_cents ? (
              <Text style={styles.strike}>{money(best.regular_cents, lang)}</Text>
            ) : null}
            <Text style={[styles.price, best.kind === 'sale' && { color: colors.accent }]}>
              {money(best.price_cents, lang)}
            </Text>
          </Row>
          <Muted style={{ fontSize: 12 }}>
            {best.store_name} · {unitPrice(best.unit_price_cents, best.unit_label, lang)}
          </Muted>
        </View>
      ) : (
        <Muted>—</Muted>
      )}
    </PressableScale>
  );
}
