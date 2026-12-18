import { Loader2, Target } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/features/auth/useAuth';
import { usePlan, useSavePlan } from '@/features/operations/api';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal, toInputString } from '@/lib/format';

type Props = { year: number; month: number };

function PlanDialog({ year, month, current, onClose }: Props & { current: number | null; onClose: () => void }) {
  const t = useT();
  const [tons, setTons] = useState(current === null ? '' : toInputString(current));
  const [error, setError] = useState<string | null>(null);
  const save = useSavePlan();

  const submit = () => {
    const value = parseDecimal(tons);
    if (value === null || value <= 0) return setError(t('plan.errTons'));
    setError(null);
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('plan.title')}</DialogTitle>
          <DialogDescription>{t('plan.dialogDescription')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field id="plan-tons" label={t('plan.target')} error={error}>
            <DecimalInput id="plan-tons" className="h-11" value={tons} aria-invalid={Boolean(error)} onValueChange={setTons} />
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />}
              {t('save.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** How far the plant is from the month's target; shown only to those with the `plan` permission. */
export function PlanCard({ year, month }: Props) {
  const t = useT();
  const { can } = useAuth();
  const allowed = can('plan', 'read');
  const { data } = usePlan(year, month, allowed);
  const [editing, setEditing] = useState(false);
  if (!allowed || !data) return null;

  const percent = data.percent ?? 0;
  return (
    <Card className="gap-3 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <Target className="size-4" aria-hidden />
          </span>
          {t('plan.title')}
        </span>
        {can('plan', 'update') && (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            {data.planTons === null ? t('plan.set') : t('plan.edit')}
          </Button>
        )}
      </div>
      {data.planTons === null ? (
        <p className="text-sm text-muted-foreground">{t('plan.none')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="num font-heading text-2xl font-semibold sm:text-3xl">{formatNumber(data.actualTons, 1)}</span>
            <span className="text-sm text-muted-foreground">
              / {formatNumber(data.planTons, 1)} {t('unit.tn')}
            </span>
            <span className="num ml-auto text-sm font-medium">{t('plan.percent', { percent: formatNumber(percent, 1) })}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(percent, 100)}%` }} />
          </div>
          {data.forecastTons !== null && <p className="text-xs text-muted-foreground">{t('plan.forecast', { tons: formatNumber(data.forecastTons, 1) })}</p>}
        </>
      )}
      {editing && <PlanDialog year={year} month={month} current={data.planTons} onClose={() => setEditing(false)} />}
    </Card>
  );
}
