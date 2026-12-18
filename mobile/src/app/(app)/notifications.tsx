import { Stack } from 'expo-router';
import { View } from 'react-native';
import { AppText, Button, Card, EmptyState, ErrorState, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useMarkNotificationsRead, useNotifications } from '@/features/notifications/api';
import { useT } from '@/i18n/store';
import { formatDateTime } from '@/lib/dates';
import { usePalette } from '@/lib/theme';

/** What other people changed in the system, newest first (superadmin). Unread ones are marked with the accent colour. */
export default function NotificationsScreen() {
  const t = useT();
  const palette = usePalette();
  const { can } = useAuth();
  const notifications = useNotifications(can('notifications', 'read'));
  const markRead = useMarkNotificationsRead();
  const items = notifications.data?.items ?? [];
  const unread = notifications.data?.unread ?? 0;

  return (
    <Screen onRefresh={() => notifications.refetch()}>
      <Stack.Screen options={{ title: t('notifications.title') }} />
      <AppText variant="caption" tone="muted">
        {unread > 0 ? t('notifications.unread', { count: unread }) : t('notifications.description')}
      </AppText>
      {notifications.isPending ? <Loading /> : null}
      {notifications.isError && !notifications.data ? <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} /> : null}
      {notifications.data && items.length === 0 ? <EmptyState icon="notifications-outline" title={t('notifications.empty')} /> : null}
      {unread > 0 ? <Button kind="secondary" label={t('notifications.markAll')} onPress={() => markRead.mutate(undefined)} loading={markRead.isPending} block /> : null}
      {items.map((item) => (
        <Card key={item.id} style={{ gap: 4, borderLeftWidth: 3, borderLeftColor: item.read ? 'transparent' : palette.primary }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <AppText style={{ fontWeight: '600', flexShrink: 1 }}>{item.title}</AppText>
            <AppText variant="caption" tone="muted">
              {formatDateTime(item.createdAt)}
            </AppText>
          </View>
          {item.body ? (
            <AppText variant="caption" tone="muted">
              {item.body}
            </AppText>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
