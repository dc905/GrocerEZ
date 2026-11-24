import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';

import { EmojiTile } from '@/components/ProductRow';
import {
  Appear,
  Button,
  Card,
  ErrorState,
  H1,
  H2,
  Icon,
  Loading,
  MascotSpot,
  Muted,
  Row,
  Screen,
  StoreDot,
} from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { api } from '@/lib/api';
import { money, productName } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import type { Group, ListItem, ShoppingList } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ListScreen() {
  const { t, lang } = useLang();
  const { data, error, loading, reload, setData } = useApi(api.list);
  const [picker, setPicker] = useState(false);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const update = async (p: Promise<ShoppingList>) => setData(await p);
  const open = data.items.filter((i) => !i.checked);
  const done = data.items.filter((i) => i.checked);

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <H1>{t('listTitle')}</H1>
      {open.length ? <PlanCard list={data} /> : null}

      {!data.items.length ? <MascotSpot message={t('listEmpty')} /> : null}
      {open.map((item, i) => (
        <Appear key={item.id} index={i}>
          <ItemRow
            item={item}
            onToggle={() => {
              haptic.success();
              update(api.updateListItem(item.id, { checked: true }));
            }}
            onQty={(q) => update(api.updateListItem(item.id, { quantity: q }))}
            onDelete={async () => {
              await api.deleteListItem(item.id);
              reload();
            }}
          />
        </Appear>
      ))}
      <Button title={t('addItem').replace('+ ', '')} icon="add" variant="secondary" onPress={() => setPicker(true)} />

      {done.length ? (
        <>
          <H2>{t('checked')}</H2>
          {done.map((item) => (
            <Pressable key={item.id} onPress={() => update(api.updateListItem(item.id, { checked: false }))}>
              <Row style={{ gap: space(3), opacity: 0.5, paddingHorizontal: space(2) }}>
                <Icon name="checkbox" size={20} color={colors.primary} />
                <Text style={{ textDecorationLine: 'line-through', color: colors.text }}>
                  {item.emoji} {productName(item, lang)}
                </Text>
              </Row>
            </Pressable>
          ))}
        </>
      ) : null}

      <GroupPicker
        visible={picker}
        onClose={() => setPicker(false)}
        onPick={async (g) => {
          setPicker(false);
          await update(api.addToList(g.group_slug));
        }}
      />
    </Screen>
  );
}

function PlanCard({ list }: { list: ShoppingList }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const { plan } = list;
  if (!plan.best_store) return null;
  const pair = plan.best_pair;
  const usePair = plan.recommend_pair && pair;
  return (
    <Card style={{ gap: space(3) }}>
      <Row style={{ gap: space(3), alignItems: 'stretch' }}>
        <Option
          title={t('oneStop')}
          stores={plan.best_store.store_name}
          total={money(plan.best_store.total_cents, lang)}
          active={!usePair}
        />
        {pair ? (
          <Option
            title={t('twoStops')}
            stores={pair.stores.join(' + ')}
            total={money(pair.total_cents, lang)}
            note={plan.pair_savings_cents ? `-${money(plan.pair_savings_cents, lang)}` : undefined}
            active={!!usePair}
          />
        ) : null}
      </Row>
      <Row style={{ gap: space(2) }}>
        <Icon
          name={usePair ? 'checkmark-circle' : 'information-circle-outline'}
          size={16}
          color={usePair ? colors.good : colors.muted}
        />
        <Muted style={{ flex: 1 }}>
          {usePair ? t('worthIt') : t('notWorthIt')} ({money(plan.min_savings_for_second_stop_cents, lang)} min)
        </Muted>
      </Row>
      {plan.single_store_totals.length > 1 ? (
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={6}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>{t('allStores')}</Text>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primary} />
          </Row>
        </Pressable>
      ) : null}
      {open
        ? plan.single_store_totals.map((s) => (
            <Row key={s.store_id} style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text }}>{s.store_name}</Text>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{money(s.total_cents, lang)}</Text>
            </Row>
          ))
        : null}
      {plan.missing_everywhere.length ? (
        <Muted>{t('missingEverywhere', { items: plan.missing_everywhere.join(', ') })}</Muted>
      ) : null}
    </Card>
  );
}

function Option({
  title,
  stores,
  total,
  note,
  active,
}: {
  title: string;
  stores: string;
  total: string;
  note?: string;
  active: boolean;
}) {
  return (
    <View
      style={{
        flex: 1,
        padding: space(3),
        borderRadius: radius.md,
        backgroundColor: active ? colors.primarySoft : colors.bg,
        borderWidth: 1.5,
        borderColor: active ? colors.primary : 'transparent',
        gap: 2,
      }}>
      <Muted>{title}</Muted>
      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }} numberOfLines={2}>
        {stores}
      </Text>
      <Row style={{ gap: space(2) }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: active ? colors.primary : colors.text }}>{total}</Text>
        {note ? <Text style={{ color: colors.good, fontWeight: '700', fontSize: 13 }}>{note}</Text> : null}
      </Row>
    </View>
  );
}

function ItemRow({
  item,
  onToggle,
  onQty,
  onDelete,
}: {
  item: ListItem;
  onToggle: () => void;
  onQty: (q: number) => void;
  onDelete: () => void;
}) {
  const { t, lang } = useLang();
  const recipe = lang === 'fr' ? item.recipe_title_fr : item.recipe_title_en;
  // Show the price at the store the plan sends you to; mention a cheaper deal elsewhere if there is one.
  const where = item.plan_store ?? item.best;
  const cheaperElsewhere = item.best && where && item.best.price_cents < where.price_cents ? item.best : null;
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) }}>
      <Pressable accessibilityRole="checkbox" onPress={onToggle} hitSlop={10}>
        <Icon name="square-outline" size={26} color={colors.primary} />
      </Pressable>
      <EmojiTile emoji={item.emoji} size={38} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: colors.text }}>{productName(item, lang)}</Text>
        {where ? (
          <Row style={{ gap: space(1.5) }}>
            <StoreDot color={where.on_sale ? colors.accent : colors.primary} />
            <Muted numberOfLines={1} style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{where.store_name}</Text> ·{' '}
              {money(where.price_cents, lang)}
              {where.on_sale ? ` · ${t('sale')}` : ''}
            </Muted>
          </Row>
        ) : null}
        {cheaperElsewhere ? (
          <Muted style={{ color: colors.accent }}>
            {t('cheaperAt', { price: money(cheaperElsewhere.price_cents, lang), store: cheaperElsewhere.store_name })}
          </Muted>
        ) : null}
        {recipe ? <Muted>{t('fromRecipe', { r: recipe })}</Muted> : null}
      </View>
      <Row style={{ gap: space(2) }}>
        <QtyButton label="−" onPress={() => (item.quantity > 1 ? onQty(item.quantity - 1) : onDelete())} />
        <Text style={{ fontWeight: '700', minWidth: 16, textAlign: 'center', color: colors.text }}>
          {item.quantity}
        </Text>
        <QtyButton label="+" onPress={() => onQty(item.quantity + 1)} />
      </Row>
    </Card>
  );
}

function QtyButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

function GroupPicker({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (g: Group) => void;
}) {
  const { t, lang } = useLang();
  const { data } = useApi(api.groups);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <Row style={{ justifyContent: 'space-between', padding: space(4) }}>
          <H2>{t('addItem').replace('+ ', '')}</H2>
          <Button title={t('done')} variant="ghost" onPress={onClose} />
        </Row>
        <ScrollView contentContainerStyle={{ padding: space(4), gap: space(2) }}>
          {data?.map((g) => (
            <Pressable
              key={g.group_slug}
              onPress={() => onPick(g)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space(3),
                padding: space(3),
                borderRadius: radius.sm,
                backgroundColor: pressed ? colors.primarySoft : colors.card,
              })}>
              <Text style={{ fontSize: 22 }}>{g.emoji}</Text>
              <Text style={{ color: colors.text, fontSize: 16 }}>{productName(g, lang)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
