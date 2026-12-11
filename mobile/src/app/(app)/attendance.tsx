import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, DayBar, EmptyState, ErrorState, Field, Loading, MonthBar, Row, Screen, Segmented, Select, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useAttendance, useCreateWorker, usePositions, useSaveMarks, useUpdateWorker } from '@/features/attendance/api';
import { PayView } from '@/features/attendance/PayView';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ATTENDANCE_OPTIONS, DEFAULT_SHIFT_HOURS, attendanceTotals } from '@/lib/attendance';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, isoDate, parseYmd, todayYmd, type YearMonth } from '@/lib/dates';
import { downloadFile } from '@/lib/download';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { BRIGADE_NUMBERS, type AttendanceCell, type AttendanceMarkInput, type AttendanceSheetDto, type AttendanceStatus, type AttendanceWorkerDto, type BrigadeNumber } from '@/lib/types';

type View2 = 'day' | 'month' | 'pay';
const isWorked = (status: AttendanceStatus | undefined): boolean => status === 'day' || status === 'night';
const CUSTOM = '__custom__';

/** Tabel: who came, who did not, who is on leave. Day view marks workers one by one, month view sums them up. */
export default function AttendanceScreen() {
  const t = useT();
  const { user } = useAuth();
  const ownBrigade = user.role === 'brigadier' ? user.brigade : null;
  // Known from the role before the sheet loads (a brigadier only ever sees the own brigade); the server decides anyway.
  const roleCanEdit = user.role === 'superadmin' || user.role === 'brigadier';
  const [date, setDate] = useState(todayYmd);
  const [view, setView] = useState<View2>(roleCanEdit ? 'day' : 'month');
  const [picked, setPicked] = useState<number>(user.brigade ?? 1);
  const brigade = (ownBrigade ?? picked) as BrigadeNumber;
  const [worker, setWorker] = useState<{ worker?: AttendanceWorkerDto } | null>(null);
  const [exporting, setExporting] = useState(false);
  const { year, month } = parseYmd(date);
  const ym: YearMonth = { year, month };
  const sheet = useAttendance({ ...ym, brigade });
  const data = sheet.data;
  const canEdit = data?.canEdit ?? roleCanEdit;
  const hasWorkers = (data?.workers.length ?? 0) > 0;

  const changeMonth = (next: YearMonth) => {
    const current = currentYearMonth();
    setDate(next.year === current.year && next.month === current.month ? todayYmd() : isoDate(next.year, next.month, 1));
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      const m = String(month).padStart(2, '0');
      await downloadFile(`/attendance/export?${new URLSearchParams({ year: String(year), month: String(month), brigade: String(brigade) }).toString()}`, `Tabel_${brigade}-brigada_${year}-${m}.xlsx`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen onRefresh={() => sheet.refetch()}>
      <Stack.Screen options={{ title: t('att.title') }} />
      <MonthBar value={ym} onChange={changeMonth} />
      {ownBrigade === null ? (
        <Segmented value={picked} options={BRIGADE_NUMBERS.map((n) => ({ value: n as number, label: t('brigade.number', { number: n }) }))} onChange={setPicked} />
      ) : null}
      <Segmented
        value={view}
        options={[
          { value: 'day', label: t('att.viewDay') },
          { value: 'month', label: t('att.viewMonth') },
          // Wages exist only for the superadmin, the production director and the general director: the server sends them to nobody else.
          ...(data?.paySummary ? [{ value: 'pay' as const, label: t('att.viewPay') }] : []),
        ]}
        onChange={setView}
      />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button kind="secondary" icon="download-outline" label={t('sheet.excel')} onPress={() => void exportExcel()} loading={exporting} disabled={!hasWorkers} style={{ flex: 1 }} />
        {canEdit ? <Button icon="person-add-outline" label={t('att.addWorker')} onPress={() => setWorker({})} style={{ flex: 1 }} /> : null}
      </View>

      {sheet.isPending ? <Loading /> : null}
      {sheet.isError && !data ? <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} /> : null}
      {data && !hasWorkers ? <EmptyState icon="people-outline" title={t('att.emptyTitle')} hint={canEdit ? t('att.emptyHintEdit') : t('att.emptyHintView')} /> : null}
      {data && hasWorkers && view === 'day' ? <DayView sheet={data} brigade={brigade} date={date} canEdit={canEdit} onDateChange={setDate} onEditWorker={(w) => setWorker({ worker: w })} /> : null}
      {data && hasWorkers && view === 'month' ? <MonthView sheet={data} canEdit={canEdit} onEditWorker={(w) => setWorker({ worker: w })} /> : null}
      {data && hasWorkers && view === 'pay' && data.paySummary ? <PayView sheet={data} filter={{ ...ym, brigade }} /> : null}
      {worker ? <WorkerSheet brigade={brigade} worker={worker.worker} onClose={() => setWorker(null)} /> : null}
    </Screen>
  );
}

function DayView({ sheet, brigade, date, canEdit, onDateChange, onEditWorker }: { sheet: AttendanceSheetDto; brigade: BrigadeNumber; date: string; canEdit: boolean; onDateChange: (d: string) => void; onEditWorker: (w: AttendanceWorkerDto) => void }) {
  const t = useT();
  const { day } = parseYmd(date);
  const today = todayYmd();
  const editable = canEdit && date <= today;
  const save = useSaveMarks(brigade);
  // Bumped after a failed save so every row shows what the server really holds.
  const [resetKey, setResetKey] = useState(0);
  const workers = sheet.workers.filter((w) => w.active || w.marks[day]);
  const count = (status: AttendanceStatus) => workers.filter((w) => w.marks[day]?.status === status).length;
  const unmarked = workers.filter((w) => w.active && !w.marks[day]);

  const send = async (marks: AttendanceMarkInput[]) => {
    try {
      await save.mutateAsync(marks);
    } catch (e) {
      toast.error(errorMessage(e));
      setResetKey((k) => k + 1);
    }
  };
  const saveOne = (worker: string, status: AttendanceStatus | null, hours: number | null) => void send([{ worker, date, status, hours }]);
  const markAll = (status: AttendanceStatus) => void send(unmarked.map((w) => ({ worker: w.id, date, status, hours: null })));

  return (
    <View style={{ gap: 12 }}>
      <DayBar value={date} onChange={onDateChange} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ATTENDANCE_OPTIONS.map((o) => (
          <Badge key={o.status} label={`${o.code} ${count(o.status)}`} />
        ))}
        <Badge tone="warning" label={`${t('att.unmarked')} ${unmarked.length}`} />
      </View>
      {date > today ? <AppText tone="muted">{t('att.future')}</AppText> : null}
      {editable && unmarked.length > 0 ? (
        <View style={{ gap: 8 }}>
          <AppText variant="caption" tone="muted">
            {t('att.markAll')}
          </AppText>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button kind="secondary" label={t('att.markAllDay')} onPress={() => markAll('day')} disabled={save.isPending} style={{ flex: 1 }} />
            <Button kind="secondary" label={t('att.markAllNight')} onPress={() => markAll('night')} disabled={save.isPending} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}
      {workers.map((w) => (
        <DayRow key={`${w.id}-${day}-${resetKey}-${JSON.stringify(w.marks[day] ?? null)}`} worker={w} day={day} editable={editable} onSave={saveOne} onEdit={canEdit && w.active ? () => onEditWorker(w) : undefined} />
      ))}
    </View>
  );
}

function DayRow({ worker, day, editable, onSave, onEdit }: { worker: AttendanceWorkerDto; day: number; editable: boolean; onSave: (worker: string, status: AttendanceStatus | null, hours: number | null) => void; onEdit?: () => void }) {
  const t = useT();
  const palette = usePalette();
  const server = worker.marks[day];
  // Shown at once; the parent remounts the row with the server's value once it differs.
  const [cell, setCell] = useState<AttendanceCell | undefined>(server);
  const [hours, setHours] = useState(String(server?.hours ?? DEFAULT_SHIFT_HOURS));

  const pick = (status: AttendanceStatus) => {
    if (cell?.status === status) {
      setCell(undefined);
      onSave(worker.id, null, null);
      return;
    }
    const worked = isWorked(status);
    const kept = isWorked(cell?.status) ? (cell?.hours ?? DEFAULT_SHIFT_HOURS) : DEFAULT_SHIFT_HOURS;
    setCell({ status, hours: worked ? kept : 0 });
    setHours(String(kept));
    onSave(worker.id, status, worked ? kept : null);
  };

  const commitHours = () => {
    if (!cell || !isWorked(cell.status)) return;
    const value = Number(hours.replace(',', '.'));
    if (!Number.isFinite(value) || value < 0 || value > 24) {
      setHours(String(cell.hours));
      return;
    }
    if (value === cell.hours) return;
    setCell({ ...cell, hours: value });
    onSave(worker.id, cell.status, value);
  };

  return (
    <Card style={[{ gap: 10 }, !worker.active && { opacity: 0.6 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontWeight: '600' }}>{worker.fullName}</AppText>
          <AppText variant="caption" tone="muted">
            {worker.position || '—'}
          </AppText>
        </View>
        {onEdit ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('att.editWorker')} hitSlop={10} onPress={onEdit}>
            <Ionicons name="create-outline" size={22} color={palette.text} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {ATTENDANCE_OPTIONS.map((o) => {
          const active = cell?.status === o.status;
          return (
            <Pressable
              key={o.status}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              accessibilityState={{ selected: active, disabled: !editable }}
              disabled={!editable}
              onPress={() => pick(o.status)}
              style={{ flex: 1, minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: active ? palette.primary : palette.border, backgroundColor: active ? palette.accent : palette.card, opacity: editable ? 1 : 0.6 }}
            >
              <AppText style={{ fontWeight: '700', fontSize: 18 }}>{o.code}</AppText>
            </Pressable>
          );
        })}
      </View>
      {isWorked(cell?.status) ? (
        <Field label={`${t('att.hours')} (${t('att.hoursUnit')})`} value={hours} onChangeText={setHours} onBlur={commitHours} onSubmitEditing={commitHours} keyboardType="decimal-pad" editable={editable} />
      ) : (
        <AppText variant="caption" tone="muted">
          {cell ? ATTENDANCE_OPTIONS.find((o) => o.status === cell.status)?.label : t('att.dayOff')}
        </AppText>
      )}
    </Card>
  );
}

function MonthView({ sheet, canEdit, onEditWorker }: { sheet: AttendanceSheetDto; canEdit: boolean; onEditWorker: (w: AttendanceWorkerDto) => void }) {
  const t = useT();
  return (
    <View style={{ gap: 12 }}>
      {sheet.workers.map((w, index) => {
        const totals = attendanceTotals(w.marks);
        return (
          <Pressable key={w.id} accessibilityRole="button" disabled={!canEdit || !w.active} onPress={() => onEditWorker(w)}>
            <Card style={[{ gap: 2 }, !w.active && { opacity: 0.6 }]}>
              <AppText style={{ fontWeight: '600' }}>
                {index + 1}. {w.fullName}
              </AppText>
              <AppText variant="caption" tone="muted">
                {w.position || '—'}
              </AppText>
              <Row label={t('att.colDays')} value={String(totals.days)} />
              <Row label={t('att.colHours')} value={String(totals.hours)} />
              <Row label={t('att.colNights')} value={String(totals.nightDays)} />
              <Row label={t('att.colAbsent')} value={String(totals.absent)} tone={totals.absent > 0 ? 'danger' : 'default'} />
              <Row label={t('att.colLeave')} value={String(totals.leave)} last />
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
}

function WorkerSheet({ brigade, worker, onClose }: { brigade: BrigadeNumber; worker?: AttendanceWorkerDto; onClose: () => void }) {
  const t = useT();
  const [fullName, setFullName] = useState(worker?.fullName ?? '');
  const positions = usePositions().data ?? [];
  // A worker's own position stays selectable even before the list loads or when it was typed by hand elsewhere.
  const options = worker?.position && !positions.includes(worker.position) ? [worker.position, ...positions] : positions;
  const [choice, setChoice] = useState(worker?.position ?? '');
  const [custom, setCustom] = useState('');
  const position = choice === CUSTOM ? custom.trim() : choice;
  const create = useCreateWorker();
  const update = useUpdateWorker();
  const invalid = fullName.trim().length < 2 || (choice === CUSTOM && custom.trim() === '');

  const result = (message: string) => ({
    onSuccess: () => {
      toast.success(message);
      onClose();
    },
    onError: (e: unknown) => toast.error(errorMessage(e)),
  });

  const submit = () => {
    if (invalid) return;
    const values = { fullName: fullName.trim(), position };
    if (worker) update.mutate({ id: worker.id, patch: values }, result(t('att.worker.saved')));
    else create.mutate({ brigade, ...values }, result(t('att.worker.added')));
  };

  const askRemove = () => {
    if (!worker) return;
    confirmAction({ title: t('att.worker.remove'), message: worker.fullName, confirmLabel: t('att.worker.remove'), onConfirm: () => update.mutate({ id: worker.id, patch: { active: false } }, result(t('att.worker.removed'))) });
  };

  return (
    <Sheet
      visible
      title={worker ? t('att.editWorker') : t('att.addWorker')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} disabled={invalid} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      {!worker ? <AppText tone="muted">{t('att.worker.description', { number: brigade })}</AppText> : null}
      <Field label={t('att.worker.name')} value={fullName} onChangeText={setFullName} />
      <Select
        label={t('att.worker.position')}
        value={choice || null}
        options={[...options.map((p) => ({ value: p, label: p })), { value: CUSTOM, label: t('att.worker.positionCustom') }]}
        onChange={setChoice}
        placeholder={t('att.worker.positionPick')}
      />
      {choice === CUSTOM ? <Field label={t('att.worker.positionType')} value={custom} onChangeText={setCustom} /> : null}
      {worker ? <Button kind="danger" icon="trash-outline" label={t('att.worker.remove')} onPress={askRemove} block /> : null}
    </Sheet>
  );
}
