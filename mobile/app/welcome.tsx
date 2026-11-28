import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { Appear, Button, Chip, Field, Icon, MascotSpot, Muted, Row } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useLang } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import type { Session } from '@/lib/types';

/**
 * First launch. One field (a first name) and you're in: a guest account is
 * created on the server and its token saved on the phone. People who already
 * saved their account with an email sign in below.
 */
export default function WelcomeScreen() {
  const { t, lang, setLang } = useLang();
  const { signIn } = useSession();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'new' | 'login'>('new');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(make: () => Promise<Session>) {
    setBusy(true);
    setError(null);
    try {
      await signIn(await make());
      router.replace('/');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setError(t('badCredentials'));
      else if (e instanceof ApiError) setError(e.message);
      else setError(t('errorTitle'));
    } finally {
      setBusy(false);
    }
  }

  const start = () => (name.trim() ? go(() => api.guest(name.trim(), lang)) : setError(t('nameRequired')));
  const login = () => go(() => api.login(email, password));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: space(6), gap: space(4), flexGrow: 1, justifyContent: 'center' }}
          keyboardShouldPersistTaps="handled">
          <Row style={{ justifyContent: 'flex-end', gap: space(2) }}>
            <Chip label="FR" active={lang === 'fr'} onPress={() => setLang('fr')} />
            <Chip label="EN" active={lang === 'en'} onPress={() => setLang('en')} />
          </Row>

          <Appear>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: radius.lg,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Icon name="basket" size={38} color="#fff" />
            </View>
          </Appear>
          <Appear index={1}>
            <Text style={{ fontSize: 32, fontWeight: '800', color: colors.text, letterSpacing: -0.5 }}>
              {t('welcomeTitle')}
            </Text>
            <Muted style={{ fontSize: 16, marginTop: space(2) }}>{t('welcomeTagline')}</Muted>
          </Appear>

          {mode === 'new' ? (
            <Appear index={2}>
              <View style={{ gap: space(3) }}>
                <Field
                  label={t('yourName')}
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  autoComplete="given-name"
                  returnKeyType="go"
                  onSubmitEditing={start}
                  maxLength={60}
                />
                <Button title={t('start')} icon="arrow-forward" onPress={start} disabled={busy} />
                <Pressable onPress={() => setMode('login')} hitSlop={8}>
                  <Text style={{ color: colors.primary, fontWeight: '600', textAlign: 'center' }}>
                    {t('haveAccount')}
                  </Text>
                </Pressable>
              </View>
            </Appear>
          ) : (
            <Appear index={2}>
              <View style={{ gap: space(3) }}>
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
                  autoComplete="current-password"
                  onSubmitEditing={login}
                />
                <Button title={t('signIn')} onPress={login} disabled={busy} />
                <Button title={t('cancel')} variant="ghost" onPress={() => setMode('new')} />
              </View>
            </Appear>
          )}

          {error ? <Text style={{ color: colors.bad, textAlign: 'center' }}>{error}</Text> : null}

          <MascotSpot message={t('welcomePrivacy')} size={36} />

          {__DEV__ ? (
            <Button title={t('demoLogin')} variant="ghost" icon="flask-outline" onPress={() => go(api.demo)} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
