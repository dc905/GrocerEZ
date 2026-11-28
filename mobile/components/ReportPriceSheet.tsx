import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Switch, TextInput, View } from 'react-native';

import { Text } from '@/components/Text';

import { api } from '@/lib/api';
import { parsePrice } from '@/lib/price-input';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import type { Store } from '@/lib/types';

import { Button, Chip, H2, Muted } from './ui';

// People enter many prices in the same store in a row: remember the last one.
let lastStoreId: number | undefined;

/** Crowdsourcing: anyone in a store can confirm or correct a price. */
export function ReportPriceSheet({
  productId,
  productLabel,
  visible,
  initialStoreId,
  source = 'manual',
  onClose,
  onSent,
}: {
  productId: number;
  productLabel: string;
  visible: boolean;
  initialStoreId?: number;
  source?: 'manual' | 'scan';
  onClose: () => void;
  onSent: () => void;
}) {
  const { t } = useLang();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState<number | undefined>(initialStoreId);
  const [text, setText] = useState('');
  const [sale, setSale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStoreId(initialStoreId ?? lastStoreId);
    setText('');
    setSale(false);
    setError(null);
    api
      .stores()
      .then(setStores)
      .catch(() => {});
  }, [visible, initialStoreId]);

  async function send() {
    const cents = parsePrice(text);
    if (!storeId) return setError(t('pickStore'));
    if (cents === null) return setError(t('invalidPrice'));
    setSending(true);
    try {
      // A shelf sale tag in Quebec runs until the flyer ends (next Wednesday).
      const validUntil = sale ? nextWednesday() : undefined;
      await api.reportPrice(productId, {
        store_id: storeId,
        price_cents: cents,
        kind: sale ? 'sale' : 'regular',
        valid_until: validUntil,
        source,
      });
      lastStoreId = storeId;
      onSent();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' }} onPress={onClose} />
        <View
          style={{
            backgroundColor: colors.card,
            padding: space(5),
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            gap: space(3),
          }}>
          <H2>{t('reportTitle')}</H2>
          <Muted>
            {productLabel} — {t('reportHint')}
          </Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {stores.map((s) => (
              <Chip key={s.id} label={s.name} active={s.id === storeId} onPress={() => setStoreId(s.id)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="4,99"
              keyboardType="decimal-pad"
              autoFocus
              accessibilityLabel={t('price')}
              placeholderTextColor={colors.faint}
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 22,
                fontWeight: '700',
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radius.sm,
                padding: space(3),
                color: colors.text,
              }}
            />
            <Text style={{ fontSize: 22, fontWeight: '700', color: colors.muted }}>$</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>{t('isSale')}</Text>
            <Switch value={sale} onValueChange={setSale} trackColor={{ true: colors.accent, false: colors.border }} />
          </View>
          {error ? <Text style={{ color: colors.bad }}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button title={t('cancel')} variant="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Button title={t('send')} onPress={send} disabled={sending} style={{ flex: 2 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function nextWednesday(from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7)); // Wednesday = 3; today if it's Wednesday
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
