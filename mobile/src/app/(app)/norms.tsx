import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, ErrorState, Loading, Screen, SectionTitle } from '@/components/ui';
import { QtyRow } from '@/features/shift-entry/QtyRow';
import { useUpdateNorms } from '@/features/catalog/api';
import { useCatalog } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { parseDecimal, toInputString } from '@/lib/format';
import { RAW_SECTION_LABELS } from '@/lib/labels';
import { toast } from '@/lib/toast';
import type { RawMaterialDto, RawSection } from '@/lib/types';

const SECTIONS: RawSection[] = ['stone', 'chemical', 'utility'];

const sameNorm = (draft: string, norm: number | null): boolean => parseDecimal(draft) === norm;

/** Consumption norms per ton of product, edited in one go. */
export default function NormsScreen() {
  const t = useT();
  const catalog = useCatalog();
  const update = useUpdateNorms();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const raws = useMemo(() => (catalog.data?.raws ?? []).filter((r) => r.active), [catalog.data]);
  const draftOf = (r: RawMaterialDto): string => edits[r.id] ?? toInputString(r.norm);
  const changes = raws.filter((r) => !sameNorm(draftOf(r), r.norm));

  const save = () =>
    update.mutate(
      changes.map((r) => ({ id: r.id, norm: parseDecimal(draftOf(r)) })),
      {
        onSuccess: () => {
          setEdits({});
          toast.success(t('cat.norm.saved', { count: changes.length }));
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  const footer = (
    <Button label={`${t('save.save')}${changes.length > 0 ? ` (${changes.length})` : ''}`} icon="checkmark" onPress={save} disabled={changes.length === 0} loading={update.isPending} block />
  );

  return (
    <Screen onRefresh={() => catalog.refetch()} footer={footer}>
      <Stack.Screen options={{ title: t('cat.norm.title') }} />
      <AppText variant="caption" tone="muted">
        {t('cat.norm.description')}
      </AppText>
      {catalog.isPending ? <Loading /> : null}
      {catalog.isError && !catalog.data ? <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} /> : null}
      {SECTIONS.map((section) => {
        const items = raws.filter((r) => r.section === section);
        if (items.length === 0) return null;
        return (
          <View key={section} style={{ gap: 12 }}>
            <SectionTitle>{RAW_SECTION_LABELS[section]}</SectionTitle>
            {section === 'stone' ? (
              <AppText variant="caption" tone="muted">
                {t('cat.norm.stoneNote')}
              </AppText>
            ) : null}
            <Card flush>
              {items.map((r) => (
                <QtyRow key={r.id} name={r.name} meta={t('cat.norm.perTon', { unit: r.unit })} unit={r.unit} value={draftOf(r)} onChange={(v) => setEdits((prev) => ({ ...prev, [r.id]: v }))} readOnly={false} />
              ))}
            </Card>
          </View>
        );
      })}
    </Screen>
  );
}
