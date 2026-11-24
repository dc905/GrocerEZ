import { useEffect, useState } from 'react';
import { ScrollView, TextInput } from 'react-native';

import { ProductRow } from '@/components/ProductRow';
import { Appear, Chip, ErrorState, H1, Icon, Loading, Muted, Row, Screen, styles } from '@/components/ui';
import { api } from '@/lib/api';
import { useLang } from '@/lib/i18n';
import { colors, fonts, space } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const CATEGORIES: { key: string; fr: string; en: string }[] = [
  { key: 'dairy', fr: 'Produits laitiers', en: 'Dairy' },
  { key: 'produce', fr: 'Fruits et légumes', en: 'Produce' },
  { key: 'meat', fr: 'Viandes', en: 'Meat' },
  { key: 'bakery', fr: 'Boulangerie', en: 'Bakery' },
  { key: 'pantry', fr: 'Garde-manger', en: 'Pantry' },
  { key: 'meat-alternatives', fr: 'Substituts', en: 'Meat alternatives' },
];

export default function CompareScreen() {
  const { t, lang } = useLang();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState<string | undefined>();

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(id);
  }, [query]);

  const { data, error, loading, reload } = useApi(() => api.products(debounced, category), [debounced, category]);

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <H1>{t('tabCompare')}</H1>
      <Row style={[styles.card, { paddingVertical: 0, gap: space(2) }]}>
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('searchPlaceholder')}
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={{ flex: 1, paddingVertical: space(3.5), fontSize: 16, color: colors.text, fontFamily: fonts['500'] }}
        />
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
        <Chip label={t('all')} active={!category} onPress={() => setCategory(undefined)} />
        {CATEGORIES.map((c) => (
          <Chip
            key={c.key}
            label={lang === 'fr' ? c.fr : c.en}
            active={category === c.key}
            onPress={() => setCategory(c.key)}
          />
        ))}
      </ScrollView>
      {error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
      {loading && !data ? <Loading /> : null}
      {data && !data.length ? <Muted>{t('noResults')}</Muted> : null}
      {data?.map((p, i) => (
        <Appear key={p.id} index={i}>
          <ProductRow product={p} />
        </Appear>
      ))}
    </Screen>
  );
}
