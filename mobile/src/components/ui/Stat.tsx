import { StyleSheet, View } from 'react-native';
import { radius, space, usePalette } from '@/lib/theme';
import { Card } from './Card';
import { AppText } from './Text';

/** One figure with its caption: used in rows of two on the dashboard. */
export function Stat({ label, value, unit, tone = 'default', hint }: { label: string; value: string; unit?: string; tone?: 'default' | 'primary' | 'danger' | 'success'; hint?: string }) {
  return (
    <Card style={styles.stat}>
      <AppText variant="caption" tone="muted" numberOfLines={2}>
        {label}
      </AppText>
      <View style={styles.valueRow}>
        <AppText variant="title" tone={tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.value}>
          {value}
        </AppText>
        {unit ? (
          <AppText variant="label" tone="muted">
            {unit}
          </AppText>
        ) : null}
      </View>
      {hint ? (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          {hint}
        </AppText>
      ) : null}
    </Card>
  );
}

/** Stats laid out two to a row; an odd last one takes the whole row. */
export function StatGrid({ children }: { children: React.ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

/** A label on the left and a figure on the right, with a hairline under it. */
export function Row({ label, value, sub, tone = 'default', last = false }: { label: string; value?: string; sub?: string; tone?: 'default' | 'muted' | 'primary' | 'danger' | 'success'; last?: boolean }) {
  const palette = usePalette();
  return (
    <View style={[styles.row, !last && { borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={styles.rowText}>
        <AppText numberOfLines={2}>{label}</AppText>
        {sub ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {sub}
          </AppText>
        ) : null}
      </View>
      {value !== undefined ? (
        <AppText variant="number" tone={tone}>
          {value}
        </AppText>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <AppText variant="label" tone="muted" style={styles.upper}>
        {children}
      </AppText>
      {right}
    </View>
  );
}

/** A small coloured pill (status, role, brigade). */
export function Badge({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'primary' | 'danger' | 'success' | 'warning' }) {
  const palette = usePalette();
  const color = { muted: palette.muted, primary: palette.primary, danger: palette.danger, success: palette.success, warning: palette.warning }[tone];
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <AppText variant="caption" style={{ color, fontWeight: '600' }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { flexGrow: 1, flexBasis: '45%', gap: 4, minWidth: 140 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  value: { flexShrink: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.md },
  rowText: { flex: 1, gap: 2 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  upper: { textTransform: 'uppercase', letterSpacing: 0.6 },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 2, alignSelf: 'flex-start' },
});
