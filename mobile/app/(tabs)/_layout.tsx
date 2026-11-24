import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';

import { useLang } from '@/lib/i18n';
import { colors } from '@/lib/theme';

function Icon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>;
}

/** The raised centre button for Scan. */
function ScanIcon({ focused }: { focused: boolean }) {
  return (
    <View
      style={{
        width: 56,
        height: 56,
        borderRadius: 28,
        marginTop: -22,
        backgroundColor: focused ? colors.primary : colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 4,
        borderColor: colors.bg,
      }}>
      <Text style={{ fontSize: 24 }}>📷</Text>
    </View>
  );
}

export default function TabLayout() {
  const { t } = useLang();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarLabelStyle: { fontWeight: '600' },
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: t('tabHome'), tabBarIcon: ({ focused }) => <Icon emoji="🏠" focused={focused} /> }}
      />
      <Tabs.Screen
        name="chef"
        options={{ title: t('tabChef'), tabBarIcon: ({ focused }) => <Icon emoji="👨‍🍳" focused={focused} /> }}
      />
      <Tabs.Screen
        name="scan"
        options={{ title: t('tabScan'), tabBarIcon: ({ focused }) => <ScanIcon focused={focused} /> }}
      />
      <Tabs.Screen
        name="compare"
        options={{ title: t('tabCompare'), tabBarIcon: ({ focused }) => <Icon emoji="🔍" focused={focused} /> }}
      />
      <Tabs.Screen
        name="list"
        options={{ title: t('tabList'), tabBarIcon: ({ focused }) => <Icon emoji="📝" focused={focused} /> }}
      />
    </Tabs>
  );
}
