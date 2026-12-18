import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useNotifications } from '@/features/notifications/api';
import { useT } from '@/i18n/store';
import { registerForPush } from '@/lib/push';
import { TOUCH, usePalette } from '@/lib/theme';

const MAX_BADGE = 99;

/** The administrator's bell in the tab header: the number of unread changes; a tap opens the list. Hidden for the other roles. */
export function NotificationBell() {
  const t = useT();
  const palette = usePalette();
  const { can } = useAuth();
  const isAdmin = can('notifications', 'read');
  const unread = useNotifications(isAdmin).data?.unread ?? 0;
  useEffect(() => {
    if (isAdmin) void registerForPush();
  }, [isAdmin]);
  if (!isAdmin) return null;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.title')} onPress={() => router.push('/notifications' as Href)} style={styles.button}>
      <Ionicons name={unread > 0 ? 'notifications' : 'notifications-outline'} size={24} color={palette.text} />
      {unread > 0 ? (
        <View style={[styles.badge, { backgroundColor: palette.danger }]}>
          <AppText variant="caption" style={styles.badgeText}>
            {unread > MAX_BADGE ? `${MAX_BADGE}+` : String(unread)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#ffffff', fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
