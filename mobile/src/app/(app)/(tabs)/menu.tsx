import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Card, Screen, SectionTitle } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useIsSandboxed } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { navForUser } from '@/lib/nav';
import { radius, space, TOUCH, usePalette } from '@/lib/theme';

/** Every section this role may open, grouped like the web sidebar. */
export default function MenuScreen() {
  const t = useT();
  const palette = usePalette();
  const { user } = useAuth();
  const sandboxed = useIsSandboxed(user);
  const groups = navForUser(user, sandboxed);

  return (
    <Screen>
      {groups.map((group) => (
        <View key={group.label} style={styles.group}>
          <SectionTitle>{t(group.label)}</SectionTitle>
          <Card flush>
            {group.items.map((item, index) => (
              <Pressable
                key={item.to}
                accessibilityRole="button"
                onPress={() => router.push(item.to as Href)}
                style={({ pressed }) => [
                  styles.item,
                  index < group.items.length - 1 && { borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth },
                  pressed && { backgroundColor: palette.secondary },
                ]}
              >
                <View style={[styles.icon, { backgroundColor: palette.accent }]}>
                  <Ionicons name={item.icon} size={22} color={palette.primary} />
                </View>
                <AppText variant="heading" style={styles.label} numberOfLines={1}>
                  {t(item.label)}
                </AppText>
                <Ionicons name="chevron-forward" size={20} color={palette.muted} />
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  item: { minHeight: TOUCH + 12, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontWeight: '500' },
});
