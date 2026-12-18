import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAlerts, useSaveAlerts, type AlertCandidate, type AlertConfig, type AlertsReply } from '@/features/alerts/api';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/labels';

type RecipientRule = 'lowStock' | 'normDeviation';

interface PickerProps {
  rule: RecipientRule;
  value: string[] | null;
  reply: AlertsReply;
  onChange: (value: string[] | null) => void;
}

/** The people a warning goes to: the rule's default roles until the administrator picks people one by one. */
function RecipientPicker({ rule, value, reply, onChange }: PickerProps) {
  const t = useT();
  const roles = reply.defaultRoles[rule];
  const byDefault = reply.candidates.filter((c) => roles.includes(c.role)).map((c) => c.id);
  if (value === null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{t('alr.byRole', { roles: roles.map((r) => ROLE_LABELS[r]).join(', ') })}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(byDefault)}>
          {t('alr.pick')}
        </Button>
      </div>
    );
  }
  const toggle = (candidate: AlertCandidate, checked: boolean) => onChange(checked ? [...value, candidate.id] : value.filter((id) => id !== candidate.id));
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{t('alr.chosen')}</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          {t('alr.useDefault')}
        </Button>
      </div>
      <div className="grid max-h-56 gap-1 overflow-y-auto rounded-md border p-2">
        {reply.candidates.map((c) => (
          <label key={c.id} className="flex items-center gap-2 py-1 text-sm">
            <Checkbox checked={value.includes(c.id)} onCheckedChange={(checked) => toggle(c, checked === true)} />
            <span className="min-w-0 flex-1 truncate">
              {c.name} <span className="text-muted-foreground">· {ROLE_LABELS[c.role]}{c.brigade ? ` ${c.brigade}` : ''}</span>
            </span>
            {!c.telegram && <span className="shrink-0 text-xs text-muted-foreground">{t('alr.noTelegram')}</span>}
          </label>
        ))}
      </div>
      {value.length === 0 && <p className="text-xs text-destructive">{t('alr.none')}</p>}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

function NumberField({ label, value, min, max, step = 1, onChange }: NumberFieldProps) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <Input type="number" inputMode="decimal" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="max-w-40" />
    </label>
  );
}

function RuleHeader({ title, help, enabled, onToggle }: { title: string; help: string; enabled: boolean; onToggle: (value: boolean) => void }) {
  const t = useT();
  return (
    <label className="flex items-start justify-between gap-4">
      <span className="grid gap-1">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{help}</span>
      </span>
      <Switch checked={enabled} onCheckedChange={onToggle} aria-label={`${title}: ${t('alr.on')}`} />
    </label>
  );
}

function AlertsForm({ reply }: { reply: AlertsReply }) {
  const t = useT();
  const save = useSaveAlerts();
  const [draft, setDraft] = useState<AlertConfig>(reply.config);
  const dirty = JSON.stringify(draft) !== JSON.stringify(reply.config);
  const invalid = !(draft.lowStock.coverDays >= 0.5) || !(draft.normDeviation.thresholdPct >= 1) || !Number.isInteger(draft.lateShift.delayMinutes) || draft.lateShift.delayMinutes < 0;

  const patch = <K extends keyof AlertConfig>(key: K, value: Partial<AlertConfig[K]>) => setDraft((prev) => ({ ...prev, [key]: { ...prev[key], ...value } }));
  const submit = () =>
    save.mutate(draft, { onSuccess: () => toast.success(t('alr.saved')), onError: (error) => toast.error(errorMessage(error)) });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('alr.title')}</CardTitle>
        <CardDescription>{t('alr.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-3">
          <RuleHeader title={t('alr.lowStock')} help={t('alr.lowStockHelp')} enabled={draft.lowStock.enabled} onToggle={(enabled) => patch('lowStock', { enabled })} />
          {draft.lowStock.enabled && (
            <>
              <NumberField label={t('alr.coverDays')} value={draft.lowStock.coverDays} min={0.5} max={30} step={0.5} onChange={(coverDays) => patch('lowStock', { coverDays })} />
              <RecipientPicker rule="lowStock" value={draft.lowStock.recipients} reply={reply} onChange={(recipients) => patch('lowStock', { recipients })} />
            </>
          )}
        </section>
        <section className="grid gap-3 border-t pt-5">
          <RuleHeader title={t('alr.normDeviation')} help={t('alr.normDeviationHelp')} enabled={draft.normDeviation.enabled} onToggle={(enabled) => patch('normDeviation', { enabled })} />
          {draft.normDeviation.enabled && (
            <>
              <NumberField label={t('alr.thresholdPct')} value={draft.normDeviation.thresholdPct} min={1} max={100} onChange={(thresholdPct) => patch('normDeviation', { thresholdPct })} />
              <RecipientPicker rule="normDeviation" value={draft.normDeviation.recipients} reply={reply} onChange={(recipients) => patch('normDeviation', { recipients })} />
            </>
          )}
        </section>
        <section className="grid gap-3 border-t pt-5">
          <RuleHeader title={t('alr.lateShift')} help={t('alr.lateShiftHelp')} enabled={draft.lateShift.enabled} onToggle={(enabled) => patch('lateShift', { enabled })} />
          {draft.lateShift.enabled && (
            <>
              <NumberField label={t('alr.delay')} value={draft.lateShift.delayMinutes} min={0} max={720} onChange={(delayMinutes) => patch('lateShift', { delayMinutes })} />
              <p className="text-sm text-muted-foreground">
                {t('alr.recipients')}: {t('alr.lateTo')}
              </p>
              <p className="text-xs text-muted-foreground">{t('alr.delayNote')}</p>
            </>
          )}
        </section>
        <div className="flex justify-end">
          <Button type="button" disabled={!dirty || invalid || save.isPending} onClick={submit}>
            {t('alr.save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** The alert rules the administrator sets: recipients, thresholds and the late-report delay (saved with its own button). */
export function AlertsCard() {
  const { data } = useAlerts();
  if (!data) return null;
  return <AlertsForm key={JSON.stringify(data.config)} reply={data} />;
}
