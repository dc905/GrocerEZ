import { View } from 'react-native';

import { allergenLabel, dietLabel, useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { Lang, Nutrition } from '@/lib/types';

import { Text } from './Text';
import { Banner, Card, H2, Muted, Pill, Row } from './ui';

/** Calories, carbs, sugars, fibre, protein in a compact grid. */
export function NutritionCard({
  title,
  n,
  footnote,
  caption,
}: {
  title: string;
  n: Nutrition;
  footnote?: boolean;
  caption?: string;
}) {
  const { t, lang } = useLang();
  const g = (v: number) => `${lang === 'fr' ? String(v).replace('.', ',') : v} g`;
  const cells: [string, string][] = [
    [t('kcal'), `${Math.round(n.kcal)}`],
    [t('carbs'), g(n.carbs_g)],
    [t('sugars'), g(n.sugars_g)],
    [t('fibre'), g(n.fibre_g)],
    [t('protein'), g(n.protein_g)],
  ];
  return (
    <Card>
      <H2>{title}</H2>
      <Row style={{ justifyContent: 'space-between' }}>
        {cells.map(([label, value]) => (
          <View key={label} style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{value}</Text>
            <Muted style={{ fontSize: 11 }}>{label}</Muted>
          </View>
        ))}
      </Row>
      {caption ? <Muted style={{ fontSize: 11 }}>{caption}</Muted> : null}
      {footnote ? <Muted style={{ fontSize: 11, lineHeight: 15 }}>{t('notMedical')}</Muted> : null}
    </Card>
  );
}

/** "Contains: milk, wheat · May contain: sesame", highlighting the user's own allergies. */
export function AllergenInfo({
  allergens,
  traces,
  userAllergies,
}: {
  allergens: string[];
  traces: string[];
  userAllergies: string[];
}) {
  const { t, lang } = useLang();
  if (!allergens.length && !traces.length) return null;
  const pill = (a: string) => {
    const mine = userAllergies.includes(a);
    return (
      <Pill
        key={a}
        label={allergenLabel(a, lang)}
        icon={mine ? 'alert-circle' : undefined}
        fg={mine ? '#fff' : colors.warn}
        bg={mine ? colors.bad : colors.warnSoft}
      />
    );
  };
  return (
    <View style={{ gap: space(2) }}>
      {allergens.length ? (
        <Row style={{ gap: space(2), flexWrap: 'wrap' }}>
          <Muted>{t('contains')} :</Muted>
          {allergens.map(pill)}
        </Row>
      ) : null}
      {traces.length ? (
        <Row style={{ gap: space(2), flexWrap: 'wrap' }}>
          <Muted>{t('mayContain')} :</Muted>
          {traces.map(pill)}
        </Row>
      ) : null}
      <Muted style={{ fontSize: 11 }}>{t('checkLabel')}</Muted>
    </View>
  );
}

/** Turns "allergy:milk", "diet:vegan", "never:tofu" into readable text. */
export function reasonLabel(
  reason: string,
  lang: Lang,
  neverNames: Record<string, { name_en: string; name_fr: string }>,
) {
  const [kind, key] = reason.split(':');
  if (kind === 'allergy') return allergenLabel(key, lang);
  if (kind === 'diet') return dietLabel(key, lang);
  const n = neverNames[key];
  return n ? (lang === 'fr' ? n.name_fr : n.name_en) : key;
}

export function BlockedBanner({
  reasons,
  neverNames,
}: {
  reasons: string[];
  neverNames: Record<string, { name_en: string; name_fr: string }>;
}) {
  const { t, lang } = useLang();
  if (!reasons.length) return null;
  return (
    <Banner tone="bad" icon="alert-circle">
      {t('blockedTitle')} : {reasons.map((r) => reasonLabel(r, lang, neverNames)).join(', ')}
    </Banner>
  );
}

const DIET_ORDER = ['vegan', 'vegetarian', 'gluten-free', 'lactose-free', 'low-carb', 'low-sugar'];

export function DietPills({ diets }: { diets: string[] }) {
  const { lang } = useLang();
  if (!diets.length) return null;
  return (
    <Row style={{ gap: space(1.5), flexWrap: 'wrap' }}>
      {[...diets]
        .sort((a, b) => DIET_ORDER.indexOf(a) - DIET_ORDER.indexOf(b))
        .map((d) => (
          <Pill key={d} label={dietLabel(d, lang)} icon="leaf" fg={colors.primary} bg={colors.primarySoft} />
        ))}
    </Row>
  );
}
