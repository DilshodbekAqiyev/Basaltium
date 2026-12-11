import { Stack } from 'expo-router';
import { View } from 'react-native';
import { AppText, Button, Card, EmptyState, ErrorState, Loading, Screen } from '@/components/ui';
import { useAudit } from '@/features/audit/api';
import { useT } from '@/i18n/store';
import { formatDateTime } from '@/lib/dates';
import { usePalette } from '@/lib/theme';

function detailsText(details: unknown): string {
  if (details === null || details === undefined) return '';
  if (typeof details === 'string') return details;
  try {
    return JSON.stringify(details);
  } catch {
    return String(details);
  }
}

/** Who did what and when (superadmin). Newest first, older entries load on demand. */
export default function AuditScreen() {
  const t = useT();
  const palette = usePalette();
  const audit = useAudit();
  const entries = audit.data?.pages.flat() ?? [];

  return (
    <Screen onRefresh={() => audit.refetch()}>
      <Stack.Screen options={{ title: t('audit.title') }} />
      <AppText variant="caption" tone="muted">
        {t('audit.description')}
      </AppText>
      {audit.isPending ? <Loading /> : null}
      {audit.isError && !audit.data ? <ErrorState error={audit.error} onRetry={() => void audit.refetch()} /> : null}
      {audit.data && entries.length === 0 ? <EmptyState icon="list-outline" title={t('audit.empty')} /> : null}
      {entries.map((e) => {
        const details = detailsText(e.details);
        return (
          <Card key={e.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <AppText style={{ fontWeight: '600' }}>{e.username}</AppText>
              <AppText variant="caption" tone="muted">
                {formatDateTime(e.createdAt)}
              </AppText>
            </View>
            <AppText variant="caption" style={{ color: palette.primary }}>
              {e.action} · {e.entity}
            </AppText>
            {details ? (
              <AppText variant="caption" tone="muted" numberOfLines={4}>
                {details}
              </AppText>
            ) : null}
          </Card>
        );
      })}
      {audit.hasNextPage ? <Button kind="secondary" label={t('audit.loadMore')} onPress={() => void audit.fetchNextPage()} loading={audit.isFetchingNextPage} block /> : null}
    </Screen>
  );
}
