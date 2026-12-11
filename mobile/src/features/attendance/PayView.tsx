import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, Field, Row, Stat, StatGrid } from '@/components/ui';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { AttendanceSheetDto, AttendanceWorkerDto, WorkerPayDto } from '@/lib/types';
import { useSavePay, type AttendanceFilter } from './api';

type EditableField = 'hourlyRate' | 'overtimeHours' | 'nightOvertimeHours';

const money = (value: number): string => formatNumber(value, 0);
const hours = (value: number): string => formatNumber(value, 2);

/** One typed-in number; it is sent when the field loses focus and the value changed. */
function NumberField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(value === 0 ? '' : String(value).replace('.', ','));
  const commit = () => {
    const next = text.trim() === '' ? 0 : Number(text.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(next) || next < 0) {
      setText(value === 0 ? '' : String(value).replace('.', ','));
      return;
    }
    if (next !== value) onCommit(next);
  };
  return <Field label={label} value={text} onChangeText={setText} onBlur={commit} onSubmitEditing={commit} keyboardType="decimal-pad" placeholder="0" />;
}

function WorkerPayCard({ worker, pay, index, canEdit, onCommit }: { worker: AttendanceWorkerDto; pay: WorkerPayDto; index: number; canEdit: boolean; onCommit: (worker: string, field: EditableField, value: number) => void }) {
  const t = useT();
  // Keyed by the saved figures: after a save the server's values replace what was typed.
  const field = (key: EditableField, value: number, label: string) =>
    canEdit ? <NumberField key={`${worker.id}-${key}-${value}`} label={label} value={value} onCommit={(next) => onCommit(worker.id, key, next)} /> : <Row label={label} value={value === 0 ? '—' : hours(value)} />;
  return (
    <Card style={[{ gap: 6 }, !worker.active && { opacity: 0.6 }]}>
      <AppText style={{ fontWeight: '600' }}>
        {index + 1}. {worker.fullName}
      </AppText>
      <AppText variant="caption" tone="muted">
        {worker.position || '—'}
      </AppText>
      <Row label={t('att.pay.baseHours')} value={hours(pay.baseHours)} />
      <Row label={t('att.pay.nightHours')} value={hours(pay.nightHours)} />
      {field('overtimeHours', pay.overtimeHours, t('att.pay.overtime'))}
      {field('nightOvertimeHours', pay.nightOvertimeHours, t('att.pay.nightOvertime'))}
      {field('hourlyRate', pay.rate, t('att.pay.rate'))}
      <Row label={t('att.pay.base')} value={money(pay.basePay)} />
      <Row label={t('att.pay.night')} value={money(pay.nightPay)} />
      <Row label={t('att.pay.extra')} value={money(pay.overtimePay)} />
      <Row label={t('att.pay.total')} value={money(pay.total)} tone="primary" last />
    </Card>
  );
}

/** Wages of the brigade for the month; the server sends them only to the superadmin and the two directors. */
export function PayView({ sheet, filter }: { sheet: AttendanceSheetDto; filter: AttendanceFilter }) {
  const t = useT();
  const save = useSavePay(filter);
  const canEdit = sheet.canEditPay === true;
  const summary = sheet.paySummary;

  const commit = (worker: string, field: EditableField, value: number) =>
    save.mutate([{ worker, [field]: value }], {
      onSuccess: () => toast.success(t('att.pay.saved')),
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <View style={{ gap: 12 }}>
      <AppText variant="caption" tone="muted">
        {t('att.pay.hint')}
      </AppText>
      {summary ? (
        <StatGrid>
          <Stat label={t('att.pay.fund')} value={money(summary.fund)} />
          <Stat label={t('att.pay.sumTotal')} value={money(summary.total)} tone="primary" />
          <Stat label={t('att.pay.sumExtra')} value={money(summary.extra)} />
          <Stat label={t('att.pay.sumFromFund')} value={money(summary.fromFund)} />
        </StatGrid>
      ) : null}
      {sheet.workers.map((w, index) => (w.pay ? <WorkerPayCard key={w.id} worker={w} pay={w.pay} index={index} canEdit={canEdit} onCommit={commit} /> : null))}
    </View>
  );
}
