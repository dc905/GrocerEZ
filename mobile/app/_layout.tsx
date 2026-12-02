import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { LangProvider } from '@/lib/i18n';
import { ProfileProvider } from '@/lib/profile';
import { setupWebApp } from '@/lib/pwa';
import { SessionProvider } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

setupWebApp(); // web version only: manifest + home-screen icon tags

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.primary, card: colors.bg },
};

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <LangProvider>
          <ProfileProvider>
            <ThemeProvider value={theme}>
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  headerTintColor: colors.primary,
                  headerBackButtonDisplayMode: 'minimal',
                  headerShadowVisible: false,
                  headerStyle: { backgroundColor: colors.bg },
                  headerTitleStyle: { fontFamily: fonts['700'], color: colors.text },
                  animation: 'slide_from_right',
                }}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
                <Stack.Screen
                  name="add-product"
                  options={{ presentation: 'modal', title: '', animation: 'slide_from_bottom' }}
                />
                <Stack.Screen name="product/[id]" options={{ title: '' }} />
                <Stack.Screen name="recipe/[id]" options={{ title: '' }} />
                <Stack.Screen
                  name="profile"
                  options={{ presentation: 'modal', title: '', animation: 'slide_from_bottom' }}
                />
              </Stack>
            </ThemeProvider>
          </ProfileProvider>
        </LangProvider>
      </SessionProvider>
    </GestureHandlerRootView>
  );
}
