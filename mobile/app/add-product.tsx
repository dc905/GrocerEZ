import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, View } from 'react-native';

import { Text } from '@/components/Text';

import { ReportPriceSheet } from '@/components/ReportPriceSheet';
import { Button, Card, Chip, Field, H1, H2, Muted, Row, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { normalizeText } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { Group, OffSuggestion, ProductSummary } from '@/lib/types';

type Unit = 'g' | 'ml' | 'unit';

/**
 * A product nobody has added yet. Name and size are pre-filled from Open Food
 * Facts when it knows the barcode; the person picks what kind of product it is
 * (so it can be compared and used in recipes), then enters the shelf price.
 * Allergens and nutrition are fetched by the server, never typed here.
 */
export default function AddProductScreen() {
  const { t, lang } = useLang();
  const params = useLocalSearchParams<{ barcode?: string; suggestion?: string }>();
  const suggestion = useMemo<OffSuggestion | null>(() => {
    try {
      return params.suggestion ? (JSON.parse(params.suggestion) as OffSuggestion) : null;
    } catch {
      return null;
    }
  }, [params.suggestion]);

  const [name, setName] = useState(suggestion ? (lang === 'fr' ? suggestion.name_fr : suggestion.name_en) : '');
  const [brand, setBrand] = useState(suggestion?.brand ?? '');
  const [size, setSize] = useState(suggestion?.size_value ? String(suggestion.size_value) : '');
  const [unit, setUnit] = useState<Unit>(suggestion?.size_unit ?? 'g');
  const [group, setGroup] = useState<string | null>(suggestion?.group_slug ?? null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<ProductSummary | null>(null);

  useEffect(() => {
    api
      .groups()
      .then(setGroups)
      .catch(() => {});
  }, []);

  const groupLabel = (g: Group) => `${g.emoji} ${lang === 'fr' ? g.name_fr : g.name_en}`;
  const shown = useMemo(() => {
    const needle = normalizeText(filter.trim());
    const list = needle
      ? groups.filter((g) => normalizeText(`${g.name_fr} ${g.name_en}`).includes(needle))
      : [...groups.filter((g) => g.group_slug === group), ...groups.filter((g) => g.group_slug !== group)];
    return list.slice(0, needle ? 12 : 9);
  }, [filter, groups, group]);

  async function create() {
    const value = Number(size.replace(',', '.'));
    if (name.trim().length < 2 || !(value > 0)) return setError(t('fillRequired'));
    setBusy(true);
    setError(null);
    try {
      const product = await api.createProduct({
        barcode: params.barcode || null,
        name_fr: name.trim(),
        name_en: lang === 'en' ? name.trim() : suggestion?.name_en || null,
        brand: brand.trim(),
        size_value: value,
        size_unit: unit,
        group_slug: group,
      });
      setCreated(product);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: t('newProduct') }} />
      <Row style={{ gap: space(3) }}>
        {suggestion?.image_url ? (
          <Image
            source={{ uri: suggestion.image_url }}
            style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: colors.card }}
            resizeMode="contain"
          />
        ) : null}
        <View style={{ flex: 1 }}>
          <H1>{suggestion ? t('newProduct') : t('notFoundTitle')}</H1>
          <Muted>{suggestion ? t('offFoundText') : t('notFoundText')}</Muted>
        </View>
      </Row>
      {params.barcode ? <Muted style={{ fontSize: 12 }}># {params.barcode}</Muted> : null}

      <Field label={t('productNameFr')} value={name} onChangeText={setName} maxLength={120} />
      <Field label={t('brand')} value={brand} onChangeText={setBrand} maxLength={60} />
      <Row style={{ gap: space(2), alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label={t('size')} value={size} onChangeText={setSize} keyboardType="decimal-pad" placeholder="500" />
        </View>
        {(['g', 'ml', 'unit'] as Unit[]).map((u) => (
          <Chip key={u} label={u === 'unit' ? t('unitUnits') : u} active={unit === u} onPress={() => setUnit(u)} />
        ))}
      </Row>

      <Card>
        <H2>{t('whatIsIt')}</H2>
        <Muted>{t('whatIsItHint')}</Muted>
        <Field value={filter} onChangeText={setFilter} placeholder={t('searchPlaceholder')} />
        <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
          {shown.map((g) => (
            <Chip
              key={g.group_slug}
              label={groupLabel(g)}
              active={group === g.group_slug}
              onPress={() => setGroup(group === g.group_slug ? null : g.group_slug)}
            />
          ))}
          <Chip label={t('noneOfThese')} active={group === null} onPress={() => setGroup(null)} />
        </Row>
      </Card>

      {suggestion ? <Muted style={{ fontSize: 12 }}>{t('fromOff')}</Muted> : null}
      {error ? <Text style={{ color: colors.bad }}>{error}</Text> : null}
      <Button title={t('createAndPrice')} icon="pricetag-outline" onPress={create} disabled={busy || !!created} />

      {created ? (
        <ReportPriceSheet
          visible
          productId={created.id}
          productLabel={[created.brand, name].filter(Boolean).join(' ')}
          source="scan"
          onClose={() => router.replace(`/product/${created.id}`)}
          onSent={() => {}}
        />
      ) : null}
    </Screen>
  );
}
