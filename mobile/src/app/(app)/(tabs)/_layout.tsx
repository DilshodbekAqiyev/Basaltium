import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { NotificationBell } from '@/components/NotificationBell';
import { useT } from '@/i18n/store';
import { usePalette } from '@/lib/theme';

/** Three bottom tabs: the home figures, every section the role may open, and the account. */
export default function TabsLayout() {
  const t = useT();
  const palette = usePalette();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        tabBarStyle: { backgroundColor: palette.card, borderTopColor: palette.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        headerStyle: { backgroundColor: palette.card },
        headerTintColor: palette.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '600' },
        headerRight: () => <NotificationBell />,
        sceneStyle: { backgroundColor: palette.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t('nav.home'), tabBarIcon: ({ color }) => <Ionicons name="home-outline" size={24} color={color as string} /> }}
      />
      <Tabs.Screen
        name="menu"
        options={{ title: t('layout.menu'), tabBarIcon: ({ color }) => <Ionicons name="grid-outline" size={24} color={color as string} /> }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t('nav.profile'), tabBarIcon: ({ color }) => <Ionicons name="person-outline" size={24} color={color as string} /> }}
      />
    </Tabs>
  );
}
