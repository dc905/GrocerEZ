import { useEffect, useState } from 'react';
import { ScrollView, TextInput } from 'react-native';

import { ProductRow } from '@/components/ProductRow';
import { Chip, ErrorState, H1, Loading, Muted, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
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
    <Screen>
      <H1>{t('tabCompare')}</H1>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('searchPlaceholder')}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        clearButtonMode="while-editing"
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
      {data?.map((p) => <ProductRow key={p.id} product={p} />)}
    </Screen>
  );
}
