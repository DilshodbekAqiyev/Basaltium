import { Users } from 'lucide-react';
import { Field } from '@/components/common/Field';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { BRIGADE_STYLES } from '@/lib/labels';
import type { BrigadeSettings } from '@/lib/types';
import { cn } from '@/lib/utils';
import { nextCode } from './codeLetter';

type Props = {
  brigades: BrigadeSettings[];
  onChange: (brigades: BrigadeSettings[]) => void;
};

export function BrigadesCard({ brigades, onChange }: Props) {
  const patch = (index: number, next: Partial<BrigadeSettings>) =>
    onChange(brigades.map((b, i) => (i === index ? { ...b, ...next } : b)));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4 text-primary" aria-hidden /> Brigadalar
        </CardTitle>
        <CardDescription>
          Harf brigadir ismining birinchi harfidan avtomatik olinadi va Excel hisobotida brigada ustunlari sarlavhasi bo'ladi (masalan Д, Ж,
          У, О). Kerak bo'lsa qo'lda o'zgartiring.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {brigades.map((b, index) => (
          <fieldset key={b.number} className="grid gap-3 rounded-xl border p-3">
            <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
              <span className={cn('size-2.5 rounded-full', BRIGADE_STYLES[b.number].dot)} aria-hidden />
              {b.number}-brigada
            </legend>
            <Field id={`b${b.number}-name`} label="Nomi">
              <Input id={`b${b.number}-name`} className="h-10" value={b.name} onChange={(e) => patch(index, { name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-[1fr_5rem] gap-3">
              <Field id={`b${b.number}-brigadier`} label="Brigadir F.I.Sh.">
                <Input
                  id={`b${b.number}-brigadier`}
                  className="h-10"
                  value={b.brigadierName}
                  onChange={(e) => patch(index, { brigadierName: e.target.value, code: nextCode(b.brigadierName, e.target.value, b.code) })}
                />
              </Field>
              <Field id={`b${b.number}-code`} label="Harf">
                <Input
                  id={`b${b.number}-code`}
                  className="h-10 text-center font-semibold uppercase"
                  maxLength={3}
                  value={b.code}
                  onChange={(e) => patch(index, { code: e.target.value.toLocaleUpperCase() })}
                />
              </Field>
            </div>
          </fieldset>
        ))}
      </CardContent>
    </Card>
  );
}
