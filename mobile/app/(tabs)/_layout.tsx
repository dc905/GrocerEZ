import { Redirect, Tabs } from 'expo-router';
import { View } from 'react-native';

import { ErrorState, Icon, Loading, type IconName } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useLang } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, fonts, shadow } from '@/lib/theme';

function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  const outline = `${name}-outline` as IconName;
  return <Icon name={focused ? name : outline} size={23} color={focused ? colors.primary : colors.faint} />;
}

/** The raised centre button for Scan. */
function ScanIcon({ focused }: { focused: boolean }) {
  return (
    <View
      style={{
        width: 58,
        height: 58,
        borderRadius: 29,
        marginTop: -26,
        backgroundColor: focused ? colors.primaryDark : colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 4,
        borderColor: colors.card,
        ...shadow,
        shadowOpacity: 0.18,
      }}>
      <Icon name="scan" size={26} color="#fff" />
    </View>
  );
}

export default function TabLayout() {
  const { t } = useLang();
  const { status, refresh } = useSession();
  if (status === 'loading') return <Loading />;
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  if (status === 'offline') return <ErrorState error={new Error(t('errorTitle'))} onRetry={refresh} />;
  return (
    <Tabs
      screenListeners={{ tabPress: () => haptic.tap() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopWidth: 0,
          height: 84,
          paddingTop: 6,
          ...shadow,
          shadowOffset: { width: 0, height: -4 },
        },
        tabBarLabelStyle: { fontFamily: fonts['600'], fontSize: 11 },
        animation: 'shift',
      }}>
      {/* Order: Home · Compare · Scan · Chef · List */}
      <Tabs.Screen
        name="index"
        options={{ title: t('tabHome'), tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} /> }}
      />
      <Tabs.Screen
        name="compare"
        options={{ title: t('tabCompare'), tabBarIcon: ({ focused }) => <TabIcon name="search" focused={focused} /> }}
      />
      <Tabs.Screen
        name="scan"
        options={{ title: t('tabScan'), tabBarIcon: ({ focused }) => <ScanIcon focused={focused} /> }}
      />
      <Tabs.Screen
        name="chef"
        options={{ title: t('tabChef'), tabBarIcon: ({ focused }) => <TabIcon name="restaurant" focused={focused} /> }}
      />
      <Tabs.Screen
        name="list"
        options={{ title: t('tabList'), tabBarIcon: ({ focused }) => <TabIcon name="list" focused={focused} /> }}
      />
    </Tabs>
  );
}
