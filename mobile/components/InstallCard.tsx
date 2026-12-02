import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';

import { Text } from '@/components/Text';
import { Button, Card, H2, Icon, Muted, Row, type IconName } from '@/components/ui';
import { useLang } from '@/lib/i18n';
import { installMode, isSnoozed, snooze, type InstallMode } from '@/lib/pwa';
import { colors, radius, space } from '@/lib/theme';

// Chrome's install event; not in TypeScript's DOM types.
type InstallEvent = { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function currentMode(hasPrompt: boolean): InstallMode {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return { kind: 'none' };
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return installMode({
    platform: Platform.OS,
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone: !!nav.standalone || window.matchMedia?.('(display-mode: standalone)').matches,
    hasPrompt,
  });
}

/**
 * Web version only: invites people to put the app on their home screen.
 * iPhone: a 3-step guide (Apple has no install button for websites).
 * Android Chrome: the browser's own "Install" prompt.
 * Hidden once installed, in the native app, and for a week after "Plus tard".
 */
export function InstallCard() {
  const { t } = useLang();
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [hidden, setHidden] = useState(() => isSnoozed());
  const [guide, setGuide] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep it for our own button
      setDeferred(e as unknown as InstallEvent);
    };
    const onInstalled = () => setHidden(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const mode = currentMode(!!deferred);
  if (hidden || mode.kind === 'none') return null;

  const later = () => {
    snooze();
    setHidden(true);
  };
  const install = async () => {
    if (mode.kind === 'ios') return setGuide(true);
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    if (outcome === 'accepted') setHidden(true);
    setDeferred(null);
  };

  return (
    <Card style={{ gap: space(3) }}>
      <Row style={{ gap: space(3) }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Icon name="phone-portrait-outline" size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <H2>{t('installTitle')}</H2>
          <Muted>{t('installText')}</Muted>
        </View>
      </Row>
      <Row style={{ gap: space(2) }}>
        <Button title={t('later')} variant="ghost" onPress={later} style={{ flex: 1 }} />
        <Button
          title={mode.kind === 'ios' ? t('installHow') : t('installNow')}
          icon={mode.kind === 'ios' ? 'help-circle-outline' : 'download-outline'}
          onPress={install}
          style={{ flex: 2 }}
        />
      </Row>
      {mode.kind === 'ios' ? <IosGuide visible={guide} safari={mode.safari} onClose={() => setGuide(false)} /> : null}
    </Card>
  );
}

function Step({ n, icon, title, text }: { n: number; icon: IconName; title: string; text: string }) {
  return (
    <Row style={{ gap: space(3), alignItems: 'flex-start' }}>
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 15,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>{n}</Text>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Row style={{ gap: space(2) }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flexShrink: 1 }}>{title}</Text>
          <View
            style={{
              borderWidth: 1.5,
              borderColor: colors.primary,
              borderRadius: 8,
              padding: 3,
            }}>
            <Icon name={icon} size={18} color={colors.primary} />
          </View>
        </Row>
        <Muted>{text}</Muted>
      </View>
    </Row>
  );
}

/** The visual guide: 3 steps with the same icons people will see in Safari. */
function IosGuide({ visible, safari, onClose }: { visible: boolean; safari: boolean; onClose: () => void }) {
  const { t } = useLang();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityLabel={t('cancel')}
        onPress={onClose}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => {}}
          style={{
            backgroundColor: colors.bg,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            padding: space(6),
            gap: space(5),
            maxWidth: 560,
            width: '100%',
            alignSelf: 'center',
          }}>
          <H2>{t('installGuideTitle')}</H2>
          {!safari ? (
            <Text
              style={{ color: colors.text, backgroundColor: colors.accentSoft, padding: space(3), borderRadius: 12 }}>
              {t('installOpenSafari')}
            </Text>
          ) : null}
          <Step n={1} icon="share-outline" title={t('installStep1')} text={t('installStep1Text')} />
          <Step n={2} icon="add-outline" title={t('installStep2')} text={t('installStep2Text')} />
          <Step n={3} icon="checkmark" title={t('installStep3')} text={t('installStep3Text')} />
          <Button title={t('gotIt')} onPress={onClose} />
          {/* Points at Safari's bottom toolbar, where Share usually is on iPhone. */}
          <View style={{ alignItems: 'center' }}>
            <Icon name="arrow-down" size={28} color={colors.primary} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
