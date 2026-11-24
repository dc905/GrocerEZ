import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { Text } from '@/components/Text';

import { ProductRow } from '@/components/ProductRow';
import { ReportPriceSheet } from '@/components/ReportPriceSheet';
import { Button, Card, Chip, H1, H2, Icon, MascotSpot, Muted, Row, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { productName } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import type { ProductSummary } from '@/lib/types';

/**
 * Receipt OCR (Google Vision + LLM parsing) and barcode scanning are the next
 * milestones. Until then this tab lets people share a shelf price by hand,
 * which already feeds the same price_reports table.
 */
export default function ScanScreen() {
  const { t, lang } = useLang();
  const [mode, setMode] = useState<'receipt' | 'barcode'>('receipt');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);
  const [picked, setPicked] = useState<ProductSummary | null>(null);
  const [thanks, setThanks] = useState(false);

  async function search(q: string) {
    setQuery(q);
    setThanks(false);
    if (q.trim().length < 2) return setResults([]);
    try {
      setResults((await api.products(q)).slice(0, 5));
    } catch {
      setResults([]);
    }
  }

  return (
    <Screen>
      <H1>{t('scanTitle')}</H1>
      <Row style={{ gap: space(2) }}>
        <Chip
          icon="receipt-outline"
          label={t('scanReceipt')}
          active={mode === 'receipt'}
          onPress={() => setMode('receipt')}
        />
        <Chip
          icon="barcode-outline"
          label={t('scanBarcode')}
          active={mode === 'barcode'}
          onPress={() => setMode('barcode')}
        />
      </Row>

      <Card
        style={{
          alignItems: 'center',
          paddingVertical: space(8),
          borderStyle: 'dashed',
          borderWidth: 2,
          borderColor: colors.border,
        }}>
        <Icon name={mode === 'receipt' ? 'receipt-outline' : 'barcode-outline'} size={56} color={colors.primary} />
        <Muted style={{ textAlign: 'center' }}>
          {mode === 'receipt' ? t('scanReceiptText') : t('scanBarcodeText')}
        </Muted>
        <View
          style={{ backgroundColor: colors.accentSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>{t('comingNext')}</Text>
        </View>
      </Card>

      <H2>{t('meanwhile')}</H2>
      <TextInput
        value={query}
        onChangeText={search}
        placeholder={t('searchPlaceholder')}
        placeholderTextColor={colors.muted}
        style={{
          backgroundColor: colors.card,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          padding: space(3),
          fontSize: 16,
          color: colors.text,
        }}
      />
      {thanks ? <MascotSpot message={t('thanks')} /> : null}
      {results.map((p) => (
        <View key={p.id} style={{ gap: space(1) }}>
          <ProductRow product={p} />
          <Button
            title={`${t('reportTitle')} · ${productName(p, lang)}`}
            variant="secondary"
            onPress={() => setPicked(p)}
          />
        </View>
      ))}

      {picked ? (
        <ReportPriceSheet
          visible
          productId={picked.id}
          productLabel={[picked.brand, productName(picked, lang)].filter(Boolean).join(' ')}
          onClose={() => setPicked(null)}
          onSent={() => {
            search(query); // refresh the counts first (this also clears the old message)
            setThanks(true);
          }}
        />
      ) : null}
    </Screen>
  );
}
