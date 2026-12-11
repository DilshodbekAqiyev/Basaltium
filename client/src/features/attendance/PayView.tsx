import { useState } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, isValidDecimalInput, parseDecimal, toInputString } from '@/lib/format';
import type { AttendanceSheetDto, AttendanceWorkerDto, PaySummaryDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useSavePay, type AttendanceFilter } from './api';

type EditableField = 'hourlyRate' | 'overtimeHours' | 'nightOvertimeHours';

const money = (value: number): string => formatNumber(value, 0);
const hours = (value: number): string => formatNumber(value, 2);
const HEAD = 'sticky top-0 z-20 bg-muted px-2 py-2 text-center text-xs font-medium text-muted-foreground';

/** One typed-in number of the pay table; it is sent when the field loses focus and the value changed. */
function NumberInput({ value, label, onCommit }: { value: number; label: string; onCommit: (value: number) => void }) {
  const [text, setText] = useState(value === 0 ? '' : toInputString(value));
  return (
    <Input
      inputMode="decimal"
      aria-label={label}
      className="h-8 w-24 px-2 text-right"
      value={text}
      placeholder="0"
      onChange={(e) => isValidDecimalInput(e.target.value) && setText(e.target.value)}
      onBlur={() => {
        const next = parseDecimal(text) ?? 0;
        if (next !== value) onCommit(next);
      }}
    />
  );
}

function SummaryFigure({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="grid gap-0.5 rounded-lg border bg-card px-4 py-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('num font-heading text-xl tracking-tight', strong ? 'font-bold' : 'font-semibold')}>{money(value)}</span>
    </div>
  );
}

function Summary({ summary }: { summary: PaySummaryDto }) {
  const t = useT();
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <SummaryFigure label={t('att.pay.fund')} value={summary.fund} />
      <SummaryFigure label={t('att.pay.sumTotal')} value={summary.total} strong />
      <SummaryFigure label={t('att.pay.sumExtra')} value={summary.extra} />
      <SummaryFigure label={t('att.pay.sumFromFund')} value={summary.fromFund} />
    </div>
  );
}

type Props = { sheet: AttendanceSheetDto; filter: AttendanceFilter };

/** Wages of the brigade for the month: hours from the tabel, the typed-in rate and overtime, and the amounts the server worked out. */
export function PayView({ sheet, filter }: Props) {
  const t = useT();
  const save = useSavePay(filter);
  const canEdit = sheet.canEditPay === true;
  const workers = sheet.workers.filter((w): w is AttendanceWorkerDto & { pay: NonNullable<AttendanceWorkerDto['pay']> } => w.pay !== undefined);

  const commit = (worker: string, field: EditableField, value: number) =>
    save.mutate([{ worker, [field]: value }], {
      onSuccess: () => toast.success(t('att.pay.saved')),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">{t('att.pay.hint')}</p>
      <div className="max-h-[calc(100svh-22rem)] min-h-64 overflow-auto rounded-lg border bg-card">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={cn(HEAD, 'left-0 z-30 min-w-44 text-left sm:min-w-56')}>{t('att.colWorker')}</th>
              <th className={HEAD}>{t('att.pay.baseHours')}</th>
              <th className={HEAD}>{t('att.pay.nightHours')}</th>
              <th className={HEAD}>{t('att.pay.overtime')}</th>
              <th className={HEAD}>{t('att.pay.nightOvertime')}</th>
              <th className={HEAD}>{t('att.pay.rate')}</th>
              <th className={HEAD}>{t('att.pay.base')}</th>
              <th className={HEAD}>{t('att.pay.night')}</th>
              <th className={HEAD}>{t('att.pay.extra')}</th>
              <th className={HEAD}>{t('att.pay.total')}</th>
            </tr>
          </thead>
          <tbody>
            {workers.map((worker, index) => {
              const p = worker.pay;
              // Keyed by the saved value: after a save the fresh figure from the server replaces what was typed.
              const input = (field: EditableField, value: number, label: string) =>
                canEdit ? (
                  <NumberInput key={`${worker.id}-${field}-${value}`} value={value} label={`${worker.fullName}: ${label}`} onCommit={(next) => commit(worker.id, field, next)} />
                ) : (
                  <span className="num">{value === 0 ? '' : hours(value)}</span>
                );
              return (
                <tr key={worker.id} className={cn('border-t', !worker.active && 'opacity-60')}>
                  <td className="sticky left-0 z-10 bg-card px-3 py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="num w-5 text-xs text-muted-foreground">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{worker.fullName}</div>
                        <div className="truncate text-xs text-muted-foreground">{worker.position || '—'}</div>
                      </div>
                    </div>
                  </td>
                  <td className="num px-2 text-center">{hours(p.baseHours)}</td>
                  <td className="num px-2 text-center">{hours(p.nightHours)}</td>
                  <td className="px-2 text-center">{input('overtimeHours', p.overtimeHours, t('att.pay.overtime'))}</td>
                  <td className="px-2 text-center">{input('nightOvertimeHours', p.nightOvertimeHours, t('att.pay.nightOvertime'))}</td>
                  <td className="px-2 text-center">{input('hourlyRate', p.rate, t('att.pay.rate'))}</td>
                  <td className="num px-2 text-right">{money(p.basePay)}</td>
                  <td className="num px-2 text-right">{money(p.nightPay)}</td>
                  <td className="num px-2 text-right">{p.overtimePay === 0 ? '' : money(p.overtimePay)}</td>
                  <td className="num px-3 text-right font-semibold">{money(p.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sheet.paySummary && <Summary summary={sheet.paySummary} />}
    </div>
  );
}
