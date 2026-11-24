import { Stack } from 'expo-router';
import { Switch, View } from 'react-native';

import { Text } from '@/components/Text';
import {
  Appear,
  Banner,
  Button,
  Card,
  Chip,
  ErrorState,
  H1,
  H2,
  Icon,
  Loading,
  Muted,
  Pill,
  Row,
  Screen,
} from '@/components/ui';
import { api } from '@/lib/api';
import { tagLabel } from '@/lib/format';
import { allergenLabel, dietLabel, useLang } from '@/lib/i18n';
import { useProfile } from '@/lib/profile';
import { colors, space } from '@/lib/theme';
import type { Lang, Taste } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ProfileScreen() {
  const { t, lang, setLang } = useLang();
  const { update, reload: reloadProfile } = useProfile();
  const { data, error, loading, reload, setData } = useApi(() =>
    Promise.all([api.profile(), api.stores()]).then(([profile, stores]) => ({ profile, stores })),
  );

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  const { profile, stores } = data;

  const save = async (patch: Parameters<typeof api.updateProfile>[0]) => {
    const updated = await api.updateProfile(patch);
    setData({ profile: updated, stores });
    reloadProfile(); // other screens (product, recipe) read allergies from the shared profile
  };
  const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);

  const tasteDiets = profile.options.diets.filter((d) => !d.startsWith('low-'));
  const nutritionDiets = profile.options.diets.filter((d) => d.startsWith('low-'));
  const threshold = (d: string) =>
    d === 'low-carb' ? profile.thresholds.low_carb_max_g : profile.thresholds.low_sugar_max_g;

  return (
    <Screen>
      <Stack.Screen options={{ title: t('profile') }} />
      <Appear>
        <H1>{profile.display_name}</H1>
      </Appear>
      <Appear index={1}>
        <Row style={{ gap: space(3) }}>
          <Stat icon="pricetags-outline" value={profile.contributions} label={t('contributions')} />
          <Stat icon="heart-outline" value={profile.swipes.liked} label={t('mealsLiked')} />
        </Row>
      </Appear>

      <Appear index={2}>
        <Card>
          <H2>{t('allergies')}</H2>
          <Muted>{t('allergiesHint')}</Muted>
          <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
            {profile.options.allergies.map((a) => (
              <Chip
                key={a}
                tone="bad"
                label={allergenLabel(a, lang)}
                icon={profile.allergies.includes(a) ? 'alert-circle' : undefined}
                active={profile.allergies.includes(a)}
                onPress={() => save({ allergies: toggle(profile.allergies, a) })}
              />
            ))}
          </Row>
          <Muted>{t('checkLabel')}</Muted>
        </Card>
      </Appear>

      <Appear index={3}>
        <Card>
          <H2>{t('diet')}</H2>
          {tasteDiets.map((d) => (
            <Row key={d} style={{ justifyContent: 'space-between', paddingVertical: 2 }}>
              <Text style={{ color: colors.text, fontSize: 15 }}>{dietLabel(d, lang)}</Text>
              <Switch
                value={profile.diets.includes(d)}
                onValueChange={() => save({ diets: toggle(profile.diets, d) })}
                trackColor={{ true: colors.primary, false: colors.border }}
              />
            </Row>
          ))}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space(1) }} />
          <H2 style={{ fontSize: 16 }}>{t('nutritionGoals')}</H2>
          {nutritionDiets.map((d) => (
            <Row key={d} style={{ justifyContent: 'space-between', paddingVertical: 2 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 15 }}>{dietLabel(d, lang)}</Text>
                <Muted>
                  ≤ {threshold(d)} g / {lang === 'fr' ? 'portion' : 'serving'}
                </Muted>
              </View>
              <Switch
                value={profile.diets.includes(d)}
                onValueChange={() => save({ diets: toggle(profile.diets, d) })}
                trackColor={{ true: colors.primary, false: colors.border }}
              />
            </Row>
          ))}
          <Banner tone="info" icon="information-circle">
            {t('notMedical')}
          </Banner>
        </Card>
      </Appear>

      <Appear index={4}>
        <Card>
          <H2>{t('neverIngredients')}</H2>
          {profile.never_groups.length ? (
            <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
              {profile.never_groups.map((g) => {
                const n = profile.never_names[g];
                return (
                  <Chip
                    key={g}
                    icon="close"
                    label={`${n?.emoji ?? ''} ${n ? (lang === 'fr' ? n.name_fr : n.name_en) : g}`}
                    onPress={() => save({ never_groups: profile.never_groups.filter((x) => x !== g) })}
                  />
                );
              })}
            </Row>
          ) : (
            <Muted>{t('neverEmpty')}</Muted>
          )}
        </Card>
      </Appear>

      <Appear index={5}>
        <Card>
          <H2>{t('yourTaste')}</H2>
          <TasteView taste={profile.taste} lang={lang} />
          {profile.taste.likes.length || profile.taste.dislikes.length ? (
            <Button
              title={t('resetTaste')}
              icon="refresh"
              variant="ghost"
              onPress={async () => {
                await api.resetTaste();
                reload();
              }}
            />
          ) : null}
        </Card>
      </Appear>

      <Appear index={6}>
        <Card>
          <H2>{t('language')}</H2>
          <Row style={{ gap: space(2) }}>
            <Chip label="Français" active={lang === 'fr'} onPress={() => setLang('fr')} />
            <Chip label="English" active={lang === 'en'} onPress={() => setLang('en')} />
          </Row>
          <H2 style={{ marginTop: space(2) }}>{t('favouriteStores')}</H2>
          <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
            {stores.map((s) => (
              <Chip
                key={s.id}
                label={s.name}
                active={profile.favourite_store_ids.includes(s.id)}
                onPress={() =>
                  update({
                    favourite_store_ids: profile.favourite_store_ids.includes(s.id)
                      ? profile.favourite_store_ids.filter((x) => x !== s.id)
                      : [...profile.favourite_store_ids, s.id],
                  }).then(reload)
                }
              />
            ))}
          </Row>
        </Card>
      </Appear>

      <Muted style={{ textAlign: 'center' }}>{t('receiptsSoon')}</Muted>
    </Screen>
  );
}

function TasteView({ taste, lang }: { taste: Taste; lang: Lang }) {
  const { t } = useLang();
  const label = (tag: string) => {
    if (tag.startsWith('ing:')) {
      const n = taste.names[tag.slice(4)];
      return n ? `${n.emoji} ${lang === 'fr' ? n.name_fr : n.name_en}` : tag.slice(4);
    }
    return tagLabel(tag, lang);
  };
  if (!taste.likes.length && !taste.dislikes.length) return <Muted>{t('tasteEmpty')}</Muted>;
  return (
    <>
      <Muted>{t('likes')}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space(1.5) }}>
        {taste.likes.map((x) => (
          <Pill key={x} label={label(x)} fg={colors.good} bg={colors.primarySoft} />
        ))}
      </Row>
      <Muted>{t('dislikes')}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space(1.5) }}>
        {taste.dislikes.map((x) => (
          <Pill key={x} label={label(x)} fg={colors.bad} bg={colors.badSoft} />
        ))}
      </Row>
    </>
  );
}

function Stat({ value, label, icon }: { value: number; label: string; icon: 'pricetags-outline' | 'heart-outline' }) {
  return (
    <View style={{ flex: 1 }}>
      <Card style={{ alignItems: 'center' }}>
        <Icon name={icon} size={18} color={colors.primary} />
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>{value}</Text>
        <Muted style={{ textAlign: 'center' }}>{label}</Muted>
      </Card>
    </View>
  );
}
