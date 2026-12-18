import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Card, Field, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { usePlan, useSavePlan } from '@/features/operations/api';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, isValidDecimalInput, parseDecimal, toInputString } from '@/lib/format';
import { radius, usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';

/** How far the plant is from the month's target; shown only to those with the `plan` permission. */
export function PlanCard({ year, month }: { year: number; month: number }) {
  const t = useT();
  const palette = usePalette();
  const { can } = useAuth();
  const allowed = can('plan', 'read');
  const { data } = usePlan(year, month, allowed);
  const [editing, setEditing] = useState(false);
  if (!allowed || !data) return null;

  const percent = data.percent ?? 0;
  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.head}>
        <AppText variant="label" tone="muted" style={{ flex: 1 }}>
          {t('plan.title')}
        </AppText>
        {can('plan', 'update') ? <Button kind="secondary" label={data.planTons === null ? t('plan.set') : t('plan.edit')} onPress={() => setEditing(true)} /> : null}
      </View>
      {data.planTons === null ? (
        <AppText tone="muted">{t('plan.none')}</AppText>
      ) : (
        <>
          <View style={styles.head}>
            <AppText variant="title">
              {formatNumber(data.actualTons, 1)} / {formatNumber(data.planTons, 1)} {t('unit.tn')}
            </AppText>
            <AppText variant="number">{t('plan.percent', { percent: formatNumber(percent, 1) })}</AppText>
          </View>
          <View style={[styles.track, { backgroundColor: palette.secondary }]}>
            <View style={[styles.fill, { backgroundColor: palette.primary, width: `${Math.min(percent, 100)}%` }]} />
          </View>
          {data.forecastTons !== null ? (
            <AppText variant="caption" tone="muted">
              {t('plan.forecast', { tons: formatNumber(data.forecastTons, 1) })}
            </AppText>
          ) : null}
        </>
      )}
      {editing ? <PlanSheet year={year} month={month} current={data.planTons} onClose={() => setEditing(false)} /> : null}
    </Card>
  );
}

function PlanSheet({ year, month, current, onClose }: { year: number; month: number; current: number | null; onClose: () => void }) {
  const t = useT();
  const [tons, setTons] = useState(current === null ? '' : toInputString(current));
  const [error, setError] = useState<string | undefined>();
  const save = useSavePlan();

  const submit = () => {
    const value = parseDecimal(tons);
    if (value === null || value <= 0) return setError(t('plan.errTons'));
    setError(undefined);
    save.mutate(
      { year, month, tons: value },
      {
        onSuccess: () => {
          toast.success(t('plan.saved'));
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Sheet
      visible
      title={t('plan.title')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={save.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('plan.dialogDescription')}</AppText>
      <Field label={t('plan.target')} value={tons} onChangeText={(v) => isValidDecimalInput(v) && setTons(v)} keyboardType="decimal-pad" error={error} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
