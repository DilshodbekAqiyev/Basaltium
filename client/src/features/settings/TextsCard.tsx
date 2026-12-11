import { FileText, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useT, type MessageKey } from '@/i18n/store';
import type { BrigadeSettings, ReportTexts } from '@/lib/types';
import { StringListField } from './StringListField';

type Props = {
  value: ReportTexts;
  onChange: (value: ReportTexts) => void;
  brigades: BrigadeSettings[];
  onBrigadesChange: (brigades: BrigadeSettings[]) => void;
};

const COMMON = 'common';

const isSet = (v: unknown): boolean => typeof v === 'string' || Array.isArray(v);

/** What a brigade's export actually carries: the common texts with the brigade's own fields on top. */
function effective(common: ReportTexts, overrides: Partial<ReportTexts> | undefined): ReportTexts {
  const merged: Record<string, unknown> = { ...common };
  for (const [key, v] of Object.entries(overrides ?? {})) if (isSet(v)) merged[key] = v;
  return merged as unknown as ReportTexts;
}

type TextKey = {
  [K in keyof ReportTexts]: ReportTexts[K] extends string ? K : never;
}[keyof ReportTexts];

type ListKey = {
  [K in keyof ReportTexts]: ReportTexts[K] extends string[] ? K : never;
}[keyof ReportTexts];

const TEXT_FIELDS: TextKey[] = [
  'companyName',
  'lineName',
  'rawApproveWord',
  'rawApproverLine',
  'rawApprovalDateLine',
  'productApproveWord',
  'productApproverLine',
  'productApproverLineRight',
  'attendancePayTitle',
];

const LIST_FIELDS: ListKey[] = [
  'rawSignatures',
  'productSignatures',
  'shiftHandoverSignatures',
  'shiftChiefSignatures',
  'receiptSignatures',
  'attendanceSignatures',
  'attendanceApproval',
];

export function TextsCard({ value, onChange, brigades, onBrigadesChange }: Props) {
  const t = useT();
  // Labels and help live in the dictionary as `set.tf.<field>.label|help`.
  const fieldText = (key: TextKey | ListKey, part: 'label' | 'help') => t(`set.tf.${key}.${part}` as MessageKey);
  const [scope, setScope] = useState<string>(COMMON);
  const brigade = brigades.find((b) => String(b.number) === scope);
  const shown = brigade ? effective(value, brigade.texts) : value;

  // A brigade saves the whole set it shows, so its texts stay its own when the common ones change later.
  const change = (next: ReportTexts) => {
    if (!brigade) return onChange(next);
    onBrigadesChange(brigades.map((b) => (b.number === brigade.number ? { ...b, texts: next } : b)));
  };
  const overridden = brigade ? Object.values(brigade.texts ?? {}).filter(isSet).length : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="size-4 text-primary" aria-hidden /> {t('set.tx.title')}
        </CardTitle>
        <CardDescription>{t('set.tx.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger aria-label={t('set.tx.scope')} className="h-10 w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={COMMON}>{t('set.tx.common')}</SelectItem>
              {brigades.map((b) => (
                <SelectItem key={b.number} value={String(b.number)}>
                  {b.name || t('brigade.number', { number: b.number })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {brigade && (
            <Button
              type="button"
              variant="outline"
              className="h-10"
              disabled={overridden === 0}
              onClick={() => onBrigadesChange(brigades.map((b) => (b.number === brigade.number ? { ...b, texts: {} } : b)))}
            >
              <RotateCcw aria-hidden /> {t('set.tx.reset')}{overridden > 0 ? ` (${overridden})` : ''}
            </Button>
          )}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {TEXT_FIELDS.map((key) => (
            <Field key={key} id={`txt-${key}`} label={fieldText(key, 'label')} help={fieldText(key, 'help')}>
              <Input id={`txt-${key}`} className="h-10" value={shown[key]} onChange={(e) => change({ ...shown, [key]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          {LIST_FIELDS.map((key) => (
            <StringListField
              key={key}
              id={`txt-${key}`}
              label={fieldText(key, 'label')}
              help={fieldText(key, 'help')}
              values={shown[key]}
              onChange={(next) => change({ ...shown, [key]: next, ...(key === 'productSignatures' ? { productSignaturesRight: next } : {}) })}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
