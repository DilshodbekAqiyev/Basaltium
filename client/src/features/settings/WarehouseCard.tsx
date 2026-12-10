import { Warehouse } from 'lucide-react';
import { Field } from '@/components/common/Field';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useT, type MessageKey } from '@/i18n/store';
import type { WarehouseSettings } from '@/lib/types';
import { nextCode } from './codeLetter';

type Props = {
  value: WarehouseSettings;
  onChange: (value: WarehouseSettings) => void;
};

type Group = { title: MessageKey; nameKey: 'rawManagerName' | 'productManagerName'; headerKey: 'rawHeader' | 'productHeader'; codeKey: 'rawCode' | 'productCode' };

const GROUPS: Group[] = [
  { title: 'set.wh.raw', nameKey: 'rawManagerName', headerKey: 'rawHeader', codeKey: 'rawCode' },
  { title: 'set.wh.product', nameKey: 'productManagerName', headerKey: 'productHeader', codeKey: 'productCode' },
];

export function WarehouseCard({ value, onChange }: Props) {
  const t = useT();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Warehouse className="size-4 text-primary" aria-hidden /> {t('set.wh.title')}
        </CardTitle>
        <CardDescription>{t('set.wh.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {GROUPS.map((g) => (
          <fieldset key={g.nameKey} className="grid gap-3 rounded-xl border p-3">
            <legend className="px-1 text-sm font-semibold">{t(g.title)}</legend>
            <div className="grid grid-cols-[1fr_5rem] gap-3">
              <Field id={`wh-${g.nameKey}`} label={t('set.wh.manager')}>
                <Input
                  id={`wh-${g.nameKey}`}
                  className="h-10"
                  value={value[g.nameKey]}
                  onChange={(e) =>
                    onChange({ ...value, [g.nameKey]: e.target.value, [g.codeKey]: nextCode(value[g.nameKey], e.target.value, value[g.codeKey]) })
                  }
                />
              </Field>
              <Field id={`wh-${g.codeKey}`} label={t('set.br.code')}>
                <Input
                  id={`wh-${g.codeKey}`}
                  className="h-10 text-center font-semibold uppercase"
                  maxLength={3}
                  value={value[g.codeKey]}
                  onChange={(e) => onChange({ ...value, [g.codeKey]: e.target.value.toLocaleUpperCase() })}
                />
              </Field>
            </div>
            <Field id={`wh-${g.headerKey}`} label={t('set.wh.header')} help={t('set.wh.headerHelp')}>
              <Input id={`wh-${g.headerKey}`} className="h-10" value={value[g.headerKey]} onChange={(e) => onChange({ ...value, [g.headerKey]: e.target.value })} />
            </Field>
          </fieldset>
        ))}
      </CardContent>
    </Card>
  );
}
