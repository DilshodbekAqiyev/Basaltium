import { Warehouse } from 'lucide-react';
import { Field } from '@/components/common/Field';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { WarehouseSettings } from '@/lib/types';
import { nextCode } from './codeLetter';

type Props = {
  value: WarehouseSettings;
  onChange: (value: WarehouseSettings) => void;
};

type Group = { title: string; nameKey: 'rawManagerName' | 'productManagerName'; headerKey: 'rawHeader' | 'productHeader'; codeKey: 'rawCode' | 'productCode' };

const GROUPS: Group[] = [
  { title: 'Xom ashyo ombori (КИРИМ)', nameKey: 'rawManagerName', headerKey: 'rawHeader', codeKey: 'rawCode' },
  { title: 'Tayyor mahsulot ombori (СОТУВ)', nameKey: 'productManagerName', headerKey: 'productHeader', codeKey: 'productCode' },
];

export function WarehouseCard({ value, onChange }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Warehouse className="size-4 text-primary" aria-hidden /> Omborchilar
        </CardTitle>
        <CardDescription>Harf har kunning birinchi (ombor) ustuni sarlavhasi sifatida Excel'da chiqadi, odatda «С».</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {GROUPS.map((g) => (
          <fieldset key={g.nameKey} className="grid gap-3 rounded-xl border p-3">
            <legend className="px-1 text-sm font-semibold">{g.title}</legend>
            <div className="grid grid-cols-[1fr_5rem] gap-3">
              <Field id={`wh-${g.nameKey}`} label="Mas'ul F.I.Sh.">
                <Input
                  id={`wh-${g.nameKey}`}
                  className="h-10"
                  value={value[g.nameKey]}
                  onChange={(e) =>
                    onChange({ ...value, [g.nameKey]: e.target.value, [g.codeKey]: nextCode(value[g.nameKey], e.target.value, value[g.codeKey]) })
                  }
                />
              </Field>
              <Field id={`wh-${g.codeKey}`} label="Harf">
                <Input
                  id={`wh-${g.codeKey}`}
                  className="h-10 text-center font-semibold uppercase"
                  maxLength={3}
                  value={value[g.codeKey]}
                  onChange={(e) => onChange({ ...value, [g.codeKey]: e.target.value.toLocaleUpperCase() })}
                />
              </Field>
            </div>
            <Field id={`wh-${g.headerKey}`} label="Sarlavha matni" help="Hisobotdagi ombor ustuni ustidagi yozuv">
              <Input id={`wh-${g.headerKey}`} className="h-10" value={value[g.headerKey]} onChange={(e) => onChange({ ...value, [g.headerKey]: e.target.value })} />
            </Field>
          </fieldset>
        ))}
      </CardContent>
    </Card>
  );
}
