import { Stack } from 'expo-router';
import { Switch, Text, View } from 'react-native';

import { Button, Card, Chip, ErrorState, H1, H2, Loading, Muted, Pill, Row, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { tagLabel } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { Profile, Store } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ProfileScreen() {
  const { t, lang, setLang } = useLang();
  const { data, error, loading, reload, setData } = useApi(() =>
    Promise.all([api.profile(), api.stores()]).then(([profile, stores]) => ({ profile, stores })),
  );

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  const { profile, stores } = data;

  const save = async (patch: Parameters<typeof api.updateProfile>[0]) => {
    const updated: Profile = await api.updateProfile(patch);
    setData({ profile: updated, stores });
  };
  const toggleDiet = (d: string) =>
    save({
      diet_tags: profile.diet_tags.includes(d) ? profile.diet_tags.filter((x) => x !== d) : [...profile.diet_tags, d],
    });
  const toggleStore = (s: Store) =>
    save({
      favourite_store_ids: profile.favourite_store_ids.includes(s.id)
        ? profile.favourite_store_ids.filter((x) => x !== s.id)
        : [...profile.favourite_store_ids, s.id],
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: t('profile') }} />
      <H1>{profile.display_name}</H1>
      <Row style={{ gap: space(3) }}>
        <Stat value={profile.contributions} label={t('contributions')} />
        <Stat value={profile.swipes.liked} label={t('mealsLiked')} />
      </Row>

      <Card>
        <H2>{t('language')}</H2>
        <Row style={{ gap: space(2) }}>
          <Chip label="Français" active={lang === 'fr'} onPress={() => setLang('fr')} />
          <Chip label="English" active={lang === 'en'} onPress={() => setLang('en')} />
        </Row>
      </Card>

      <Card>
        <H2>{t('diet')}</H2>
        {(['vegetarian', 'vegan'] as const).map((d) => (
          <Row key={d} style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text }}>{t(d)}</Text>
            <Switch value={profile.diet_tags.includes(d)} onValueChange={() => toggleDiet(d)} />
          </Row>
        ))}
      </Card>

      <Card>
        <H2>{t('favouriteStores')}</H2>
        <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
          {stores.map((s) => (
            <Chip key={s.id} label={s.name} active={profile.favourite_store_ids.includes(s.id)} onPress={() => toggleStore(s)} />
          ))}
        </Row>
      </Card>

      <Card>
        <H2>{t('yourTaste')}</H2>
        {profile.taste.likes.length || profile.taste.dislikes.length ? (
          <>
            <Muted>{t('likes')}</Muted>
            <Row style={{ flexWrap: 'wrap', gap: space(1.5) }}>
              {profile.taste.likes.map((x) => (
                <Pill key={x} label={tagLabel(x, lang)} fg={colors.good} bg={colors.primarySoft} />
              ))}
            </Row>
            <Muted>{t('dislikes')}</Muted>
            <Row style={{ flexWrap: 'wrap', gap: space(1.5) }}>
              {profile.taste.dislikes.map((x) => (
                <Pill key={x} label={tagLabel(x, lang)} fg={colors.bad} bg="#FBE3E0" />
              ))}
            </Row>
            <Button
              title={t('resetTaste')}
              variant="ghost"
              onPress={async () => {
                await api.resetTaste();
                reload();
              }}
            />
          </>
        ) : (
          <Muted>{t('tasteEmpty')}</Muted>
        )}
      </Card>

      <Muted style={{ textAlign: 'center' }}>{t('receiptsSoon')}</Muted>
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ fontSize: 24, fontWeight: '800', color: colors.primary }}>{value}</Text>
      <View>
        <Muted style={{ textAlign: 'center' }}>{label}</Muted>
      </View>
    </Card>
  );
}
