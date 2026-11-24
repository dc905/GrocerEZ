import { View } from 'react-native';

import { Text } from '@/components/Text';

import { money } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import type { HistoryPoint } from '@/lib/types';

const HEIGHT = 110;

/** Simple bar chart of the best price each week, drawn with plain Views (no chart library). */
export function PriceHistoryChart({ points }: { points: HistoryPoint[] }) {
  const { lang } = useLang();
  const values = points.map((p) => p.best_cents).filter((v): v is number => v !== null);
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const floor = Math.max(0, min - (max - min) * 0.6 - 1);
  const lastIndex = points.length - 1;

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: HEIGHT, gap: 4 }}>
        {points.map((p, i) => {
          const v = p.best_cents;
          const h = v === null ? 0 : 8 + ((v - floor) / (max - floor || 1)) * (HEIGHT - 8);
          const isMin = v === min;
          return (
            <View key={p.week_end} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
              <View
                accessibilityLabel={v === null ? undefined : `${p.week_end}: ${money(v, lang)}`}
                style={{
                  width: '100%',
                  height: h,
                  borderTopLeftRadius: 4,
                  borderTopRightRadius: 4,
                  backgroundColor: isMin ? colors.good : i === lastIndex ? colors.primary : '#B9D6C4',
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space(1) }}>
        <Text style={{ fontSize: 11, color: colors.muted }}>{points[0].week_end.slice(5)}</Text>
        <Text style={{ fontSize: 11, color: colors.good, fontWeight: '700' }}>min {money(min, lang)}</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>max {money(max, lang)}</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>{points[lastIndex].week_end.slice(5)}</Text>
      </View>
    </View>
  );
}
