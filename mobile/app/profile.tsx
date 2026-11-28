import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';

import { Text } from '@/components/Text';
import {
  Appear,
  Banner,
  Button,
  Card,
  Chip,
  ErrorState,
  Field,
  H1,
  H2,
  Icon,
  Loading,
  Muted,
  Pill,
  Row,
  Screen,
} from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { tagLabel } from '@/lib/format';
import { allergenLabel, dietLabel, useLang } from '@/lib/i18n';
import { useProfile } from '@/lib/profile';
import { useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import type { HouseholdMember, Lang, MemberKind, Profile, Taste } from '@/lib/types';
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
        <HouseholdCard
          members={profile.household}
          cookServings={profile.cook_servings}
          mealsPerWeek={profile.meals_per_week}
          allergyOptions={profile.options.allergies}
          dietOptions={profile.options.diets.filter((d) => !d.startsWith('low-'))}
          onChange={(updated) => {
            setData({ profile: updated, stores });
            reloadProfile();
          }}
          onMealsPerWeek={(n) => save({ meals_per_week: n })}
        />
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

      <Appear index={7}>
        <AccountCard />
      </Appear>
    </Screen>
  );
}

function HouseholdCard({
  members,
  cookServings,
  mealsPerWeek,
  allergyOptions,
  dietOptions,
  onChange,
  onMealsPerWeek,
}: {
  members: HouseholdMember[];
  cookServings: number;
  mealsPerWeek: number;
  allergyOptions: string[];
  dietOptions: string[];
  onChange: (p: Profile) => void;
  onMealsPerWeek: (n: number) => void;
}) {
  const { t } = useLang();
  const [editing, setEditing] = useState<HouseholdMember | 'new' | null>(null);
  const kindLabel = (k: MemberKind) => t(k === 'adult' ? 'kindAdult' : k === 'teen' ? 'kindTeen' : 'kindChild');

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>{t('household')}</H2>
        <Pill label={t('cookingFor', { n: cookServings })} fg={colors.primary} bg={colors.primarySoft} />
      </Row>
      <Muted>{t('householdHint')}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
        <Chip label={`${t('you')}`} icon="person" active />
        {members.map((m) => (
          <Chip
            key={m.id}
            icon={m.kind === 'child' ? 'happy-outline' : 'person-outline'}
            label={`${m.name} · ${kindLabel(m.kind)}${m.allergies.length ? ' ⚠︎' : ''}`}
            onPress={() => setEditing(m)}
          />
        ))}
        <Chip icon="add" label={t('addMember')} onPress={() => setEditing('new')} />
      </Row>

      {editing ? (
        <MemberForm
          key={editing === 'new' ? 'new' : editing.id}
          member={editing === 'new' ? null : editing}
          allergyOptions={allergyOptions}
          dietOptions={dietOptions}
          onDone={(p) => {
            if (p) onChange(p);
            setEditing(null);
          }}
        />
      ) : null}

      <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space(1) }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.text, fontSize: 15, flex: 1 }}>{t('mealsPerWeek')}</Text>
        <Row style={{ gap: space(2) }}>
          <Chip label="−" onPress={() => mealsPerWeek > 1 && onMealsPerWeek(mealsPerWeek - 1)} />
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, minWidth: 24, textAlign: 'center' }}>
            {mealsPerWeek}
          </Text>
          <Chip label="+" onPress={() => mealsPerWeek < 21 && onMealsPerWeek(mealsPerWeek + 1)} />
        </Row>
      </Row>
    </Card>
  );
}

function MemberForm({
  member,
  allergyOptions,
  dietOptions,
  onDone,
}: {
  member: HouseholdMember | null;
  allergyOptions: string[];
  dietOptions: string[];
  onDone: (p: Profile | null) => void;
}) {
  const { t, lang } = useLang();
  const [name, setName] = useState(member?.name ?? '');
  const [kind, setKind] = useState<MemberKind>(member?.kind ?? 'adult');
  const [allergies, setAllergies] = useState<string[]>(member?.allergies ?? []);
  const [diets, setDiets] = useState<string[]>(member?.diets ?? []);
  const [error, setError] = useState<string | null>(null);
  const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);

  async function submit() {
    if (!name.trim()) return setError(t('nameRequired'));
    try {
      const body = { name: name.trim(), kind, allergies, diets };
      onDone(member ? await api.updateMember(member.id, body) : await api.addMember(body));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <View
      style={{ gap: space(3), padding: space(3), backgroundColor: colors.bg, borderRadius: 16, marginTop: space(1) }}>
      <Field label={t('memberName')} value={name} onChangeText={setName} maxLength={40} autoFocus={!member} />
      <Row style={{ gap: space(2) }}>
        {(['adult', 'teen', 'child'] as MemberKind[]).map((k) => (
          <Chip
            key={k}
            label={t(k === 'adult' ? 'kindAdult' : k === 'teen' ? 'kindTeen' : 'kindChild')}
            active={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </Row>
      <Muted>{t('allergies')}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
        {allergyOptions.map((a) => (
          <Chip
            key={a}
            tone="bad"
            label={allergenLabel(a, lang)}
            active={allergies.includes(a)}
            onPress={() => setAllergies(toggle(allergies, a))}
          />
        ))}
      </Row>
      <Muted>{t('diet')}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space(2) }}>
        {dietOptions.map((d) => (
          <Chip
            key={d}
            label={dietLabel(d, lang)}
            active={diets.includes(d)}
            onPress={() => setDiets(toggle(diets, d))}
          />
        ))}
      </Row>
      {error ? <Text style={{ color: colors.bad }}>{error}</Text> : null}
      <Row style={{ gap: space(2) }}>
        {member ? (
          <Button
            title={t('remove')}
            variant="ghost"
            onPress={async () => onDone(await api.deleteMember(member.id))}
            style={{ flex: 1 }}
          />
        ) : (
          <Button title={t('cancel')} variant="ghost" onPress={() => onDone(null)} style={{ flex: 1 }} />
        )}
        <Button title={t('saveButton')} onPress={submit} style={{ flex: 2 }} />
      </Row>
    </View>
  );
}

/** Guest → save with email/password; sign out; delete everything. */
function AccountCard() {
  const { t } = useLang();
  const { user, signOut, refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'signOut' | 'delete' | null>(null);
  if (!user) return null;

  async function saveAccount() {
    setError(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError(t('invalidEmail'));
    if (password.length < 8) return setError(t('passwordTooShort'));
    try {
      await api.register(email.trim(), password);
      setPassword('');
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? t('emailTaken') : (e as Error).message);
    }
  }

  return (
    <Card>
      <H2>{t('account')}</H2>
      {user.is_guest ? (
        <>
          <Muted>{t('guestAccount')}</Muted>
          <Field
            label={t('email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
          />
          <Field
            label={t('password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
          />
          {error ? <Text style={{ color: colors.bad }}>{error}</Text> : null}
          <Button title={t('saveAccount')} icon="shield-checkmark-outline" onPress={saveAccount} />
        </>
      ) : (
        <Muted>{t('signedInAs', { email: user.email ?? '' })}</Muted>
      )}

      {confirm ? (
        <Banner tone="bad" icon="warning">
          {confirm === 'delete' ? t('deleteConfirm') : t('signOutGuest')}
        </Banner>
      ) : null}
      {confirm ? (
        <Row style={{ gap: space(2) }}>
          <Button title={t('cancel')} variant="ghost" onPress={() => setConfirm(null)} style={{ flex: 1 }} />
          <Button
            title={t('confirm')}
            onPress={async () => {
              if (confirm === 'delete') await api.deleteAccount().catch(() => {});
              await signOut();
              router.replace('/welcome');
            }}
            style={{ flex: 1, backgroundColor: colors.bad }}
          />
        </Row>
      ) : (
        <Row style={{ gap: space(2) }}>
          <Button
            title={t('signOut')}
            variant="ghost"
            icon="log-out-outline"
            onPress={async () => {
              if (user.is_guest) return setConfirm('signOut');
              await signOut();
              router.replace('/welcome');
            }}
            style={{ flex: 1 }}
          />
          <Button title={t('deleteAccount')} variant="ghost" onPress={() => setConfirm('delete')} style={{ flex: 1 }} />
        </Row>
      )}
    </Card>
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
