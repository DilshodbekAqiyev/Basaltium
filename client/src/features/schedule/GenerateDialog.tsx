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
import { errorMessage } from '@/lib/api';
import { isoDate, monthLabel, type YearMonth } from '@/lib/dates';
import { BRIGADE_NUMBERS, type BrigadeNumber, type SchedulePattern } from '@/lib/types';
import { useGenerateSchedule } from './api';

const PATTERNS: { value: SchedulePattern; label: string; help: string }[] = [
  { value: '2-2-4', label: '2-2-4', help: '2 kun kunduzgi, 2 kun tungi, 4 kun dam olish (8 kunlik sikl).' },
  { value: '1-1-2', label: '1-1-2', help: '1 kun kunduzgi, 1 kun tungi, 2 kun dam olish (4 kunlik sikl).' },
];

export function GenerateDialog({ ym }: { ym: YearMonth }) {
  const [open, setOpen] = useState(false);
  const [pattern, setPattern] = useState<SchedulePattern>('2-2-4');
  const [anchorDate, setAnchorDate] = useState(() => isoDate(ym.year, ym.month, 1));
  const [order, setOrder] = useState<BrigadeNumber[]>([1, 2, 3, 4]);
  const { byNumber } = useBrigades();
  const generate = useGenerateSchedule();
  const isPermutation = new Set(order).size === BRIGADE_NUMBERS.length;
  const patternHelp = PATTERNS.find((p) => p.value === pattern)?.help;

  const handleSubmit = () => {
    generate.mutate(
      { year: ym.year, month: ym.month, pattern, anchorDate, order },
      {
        onSuccess: () => {
          toast.success(`${monthLabel(ym)} jadvali tuzildi`);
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
          <Wand2 /> Avtomatik tuzish
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Jadvalni avtomatik tuzish</DialogTitle>
          <DialogDescription>{monthLabel(ym)} uchun mavjud jadval yangisi bilan almashtiriladi.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field id="gen-pattern" label="Smena tartibi" help={patternHelp}>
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
          <Field id="gen-anchor" label="Boshlanish sanasi" help="Shu sanada tartibdagi birinchi brigada kunduzgi smenani boshlaydi.">
            <DatePicker id="gen-anchor" value={anchorDate} onChange={setAnchorDate} className="w-full" />
          </Field>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Brigadalar tartibi</legend>
            <div className="grid grid-cols-2 gap-2">
              {order.map((value, index) => (
                <div key={index} className="grid gap-1">
                  <Label htmlFor={`gen-order-${index}`} className="text-xs text-muted-foreground">
                    {index + 1}-o'rin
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
            {!isPermutation && <p className="text-xs text-destructive">Har bir brigada faqat bir marta tanlanishi kerak.</p>}
          </fieldset>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Bekor qilish
          </Button>
          <Button onClick={handleSubmit} disabled={!isPermutation || generate.isPending}>
            {generate.isPending && <Loader2 className="animate-spin" />}
            Tuzish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
