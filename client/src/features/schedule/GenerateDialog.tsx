import { Loader2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/common/DatePicker';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBrigades } from '@/hooks/useReference';
import { useT, type MessageKey } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { isoDate, monthLabel, type YearMonth } from '@/lib/dates';
import { BRIGADE_NUMBERS, type BrigadeNumber, type SchedulePattern } from '@/lib/types';
import { useGenerateSchedule } from './api';

const PATTERNS: { value: SchedulePattern; label: string; help: MessageKey }[] = [
  { value: '2-2-4', label: '2-2-4', help: 'sch.gen.help224' },
  { value: '1-1-2', label: '1-1-2', help: 'sch.gen.help112' },
];

export function GenerateDialog({ ym }: { ym: YearMonth }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pattern, setPattern] = useState<SchedulePattern>('2-2-4');
  const [anchorDate, setAnchorDate] = useState(() => isoDate(ym.year, ym.month, 1));
  const [order, setOrder] = useState<BrigadeNumber[]>([1, 2, 3, 4]);
  const { byNumber } = useBrigades();
  const generate = useGenerateSchedule();
  const isPermutation = new Set(order).size === BRIGADE_NUMBERS.length;
  const patternHelpKey = PATTERNS.find((p) => p.value === pattern)?.help;
  const patternHelp = patternHelpKey ? t(patternHelpKey) : undefined;

  const handleSubmit = () => {
    generate.mutate(
      { year: ym.year, month: ym.month, pattern, anchorDate, order },
      {
        onSuccess: () => {
          toast.success(t('sch.gen.done', { month: monthLabel(ym) }));
          setOpen(false);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setAnchorDate(isoDate(ym.year, ym.month, 1));
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg">
          <Wand2 /> {t('sch.gen.button')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('sch.gen.title')}</DialogTitle>
          <DialogDescription>{t('sch.gen.description', { month: monthLabel(ym) })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field id="gen-pattern" label={t('sch.gen.pattern')} help={patternHelp}>
            <Select value={pattern} onValueChange={(v) => setPattern(v as SchedulePattern)}>
              <SelectTrigger id="gen-pattern" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PATTERNS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="gen-anchor" label={t('sch.gen.anchor')} help={t('sch.gen.anchorHelp')}>
            <DatePicker id="gen-anchor" value={anchorDate} onChange={setAnchorDate} className="w-full" />
          </Field>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t('sch.gen.order')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {order.map((value, index) => (
                <div key={index} className="grid gap-1">
                  <Label htmlFor={`gen-order-${index}`} className="text-xs text-muted-foreground">
                    {t('sch.gen.place', { number: index + 1 })}
                  </Label>
                  <Select
                    value={String(value)}
                    onValueChange={(v) => setOrder((prev) => prev.map((b, i) => (i === index ? (Number(v) as BrigadeNumber) : b)))}
                  >
                    <SelectTrigger id={`gen-order-${index}`} className="h-10 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BRIGADE_NUMBERS.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {byNumber(n).name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            {!isPermutation && <p className="text-xs text-destructive">{t('sch.gen.orderErr')}</p>}
          </fieldset>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={!isPermutation || generate.isPending}>
            {generate.isPending && <Loader2 className="animate-spin" />}
            {t('sch.gen.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
