import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from '@/components/Toaster';
import { Loading } from '@/components/ui/State';
import { loadLanguage } from '@/i18n/store';
import { loadToken, onUnauthorized } from '@/lib/api';
import { usePalette } from '@/lib/theme';
import { meKey, useMe } from '@/features/auth/api';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false } },
});

/** Shows the sign-in screen until a session exists, and the app once it does; a 401 anywhere drops back to sign-in. */
function Gate() {
  const qc = useQueryClient();
  const { data: me, isPending } = useMe();

  useEffect(
    () =>
      onUnauthorized(() => {
        qc.clear();
        qc.setQueryData(meKey, null);
      }),
    [qc],
  );

  if (isPending) return <Loading />;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={Boolean(me)}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!me}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const palette = usePalette();
  const [ready, setReady] = useState(false);

  // The saved session and language are read once before the first request, so a returning user never sees sign-in flash.
  useEffect(() => {
    // Never longer than a few seconds: without the saved session the app simply opens on sign-in.
    const start = Promise.all([loadToken(), loadLanguage()]);
    const cap = new Promise((resolve) => setTimeout(resolve, 6000));
    void Promise.race([start, cap]).finally(() => setReady(true));
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="auto" />
        <View style={[styles.fill, { backgroundColor: palette.background }]}>{ready ? <Gate /> : <Loading />}</View>
        <Toaster />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
