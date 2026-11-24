import { Link, Stack } from 'expo-router';
import { View } from 'react-native';

import { Text } from '@/components/Text';

import { colors } from '@/lib/theme';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Oups !' }} />
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: colors.bg }}>
        <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>Page introuvable / Page not found</Text>
        <Link href="/" style={{ marginTop: 15, paddingVertical: 15 }}>
          <Text style={{ color: colors.primary }}>← Accueil / Home</Text>
        </Link>
      </View>
    </>
  );
}
