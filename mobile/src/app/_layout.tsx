import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from '@/components/Toaster';
import { Loading } from '@/components/ui/State';
import { loadLanguage } from '@/i18n/store';
import { loadToken, onUnauthorized, warmUpServer } from '@/lib/api';
import { getItem, removeItem } from '@/lib/storage';
import {
  CACHE_KEEP_MS,
  clearQueryCache,
  clearSavedUser,
  persistQueryCache,
  readSavedUser,
  restoreQueryCache,
  writeSavedUser,
} from '@/lib/queryCache';
import { usePalette } from '@/lib/theme';
import type { UserDto } from '@/lib/types';
import { forgetSession, meKey, useMe } from '@/features/auth/api';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, gcTime: CACHE_KEEP_MS, refetchOnWindowFocus: false } },
});

// The last answers of the server are kept for the next start; they belong to the signed-in user only.
persistQueryCache(queryClient, () => queryClient.getQueryData<UserDto | null>(meKey)?.id ?? null);

/** Where builds before the plain-file copy kept the user (secure store); still read once, then removed. */
const ME_STORE_KEY = 'basaltium.me';

// The signed-in user is kept on the phone, so the app opens at once and /auth/me only confirms it in the background
// (the server is far away: waiting for it on every start cost seconds, more when its instance had gone to sleep).
queryClient.getQueryCache().subscribe((event) => {
  if (event.type !== 'updated' || event.action.type !== 'success') return;
  if (event.query.queryKey.join('/') !== meKey.join('/')) return;
  const user = event.query.state.data as UserDto | null | undefined;
  if (user) writeSavedUser(JSON.stringify(user));
  else {
    clearSavedUser();
    void removeItem(ME_STORE_KEY);
    void clearQueryCache();
  }
});

/** Reads the saved session and the user it belongs to; a returning user goes straight into the app. */
async function restoreSession(): Promise<void> {
  const [token, saved, legacy] = await Promise.all([loadToken(), readSavedUser(), getItem(ME_STORE_KEY)]);
  const copy = saved ?? legacy;
  if (saved && legacy) void removeItem(ME_STORE_KEY); // moved to the plain file already
  if (!token) {
    // No session on the phone: sign-in is certain, so it opens at once instead of waiting for the server to say 401.
    queryClient.setQueryData(meKey, null);
    return;
  }
  if (!copy) return;
  try {
    // updatedAt 0: shown at once, but still counted as stale, so it is checked with the server right away.
    const user = JSON.parse(copy) as UserDto;
    queryClient.setQueryData(meKey, user, { updatedAt: 0 });
    // The saved screens are put back without holding the first screen: a large copy took seconds to read and parse
    // on the phone, and the app stayed on its spinner meanwhile. Newer answers that arrive first are not overwritten.
    const stillSignedIn = () => queryClient.getQueryData<UserDto | null>(meKey)?.id === user.id;
    void restoreQueryCache(queryClient, user.id, stillSignedIn);
  } catch {
    // An unreadable copy is ignored: the app then waits for the server as before.
  }
}

/** Shows the sign-in screen until a session exists, and the app once it does; a 401 anywhere drops back to sign-in. */
function Gate() {
  const qc = useQueryClient();
  const { data: me, isPending } = useMe();

  useEffect(
    () =>
      onUnauthorized(() => {
        forgetSession(qc);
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
    // The server is woken and the connection opened while the phone reads its saved data.
    warmUpServer();
    const start = Promise.all([restoreSession(), loadLanguage()]);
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
