import { FileText, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

const TEXT_FIELDS: { key: TextKey; label: string; help: string }[] = [
  { key: 'companyName', label: 'Kompaniya nomi', help: 'Smena jadvali (иш графиги) sarlavhasida' },
  { key: 'lineName', label: 'Liniya nomi', help: 'Hisobot sarlavhasidagi ishlab chiqarish liniyasi nomi' },
  { key: 'rawApproveWord', label: "Xom ashyo: «Tasdiqlayman» so'zi", help: "Xom ashyo varag'i yuqori o'ng burchagi" },
  { key: 'rawApproverLine', label: 'Xom ashyo: tasdiqlovchi', help: 'Lavozim va F.I.Sh.' },
  { key: 'rawApprovalDateLine', label: 'Xom ashyo: sana qatori', help: 'Tasdiq sanasi uchun qator' },
  { key: 'productApproveWord', label: "Mahsulot: «Tasdiqlayman» so'zi", help: "Mahsulot varag'i" },
  { key: 'productApproverLine', label: 'Mahsulot: tasdiqlovchi (chap)', help: 'Lavozim va F.I.Sh.' },
  { key: 'productApproverLineRight', label: "Mahsulot: tasdiqlovchi (o'ng)", help: 'Lavozim va F.I.Sh.' },
];

const LIST_FIELDS: { key: ListKey; label: string; help: string }[] = [
  { key: 'rawSignatures', label: 'Xom ashyo: imzo qatorlari', help: "Varaq oxiridagi imzolar, yuqoridan pastga" },
  { key: 'productSignatures', label: 'Mahsulot: imzolar', help: "Varaq oxiridagi chap va o'ng ustun uchun bir xil" },
  { key: 'shiftHandoverSignatures', label: "Smena topshirish varag'i: imzolar", help: "Brigada boshlig'i topshiradi, omborchi qabul qiladi" },
  { key: 'shiftChiefSignatures', label: "Smena boshlig'i varag'i: imzolar", help: "Smena boshlig'i, torozibon, bosh energetik, laborant" },
  { key: 'receiptSignatures', label: 'Xom ashyo kirimi: imzolar', help: "Kirim jurnalidan Excel va chop etishda varaq oxirida" },
  { key: 'attendanceSignatures', label: 'Tabel: imzolar', help: "Tabeldan Excel va chop etishda varaq oxirida" },
];

export function TextsCard({ value, onChange, brigades, onBrigadesChange }: Props) {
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
          <FileText className="size-4 text-primary" aria-hidden /> Hisobot matnlari
        </CardTitle>
        <CardDescription>
          Excel eksportidagi sarlavha, tasdiq va imzo qatorlari. Kirill yozuvida kiritish mumkin. Brigada tanlansa, kiritilgan matnlar faqat shu
          brigada uchun saqlanadi; umumiy matn o'zgarsa ham brigadaniki o'zgarmaydi. Eksportda qaysi matn kerakligini Oylik hisobotda tanlaysiz.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger aria-label="Matn kimniki" className="h-10 w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={COMMON}>Umumiy matnlar</SelectItem>
              {brigades.map((b) => (
                <SelectItem key={b.number} value={String(b.number)}>
                  {b.name || `${b.number}-brigada`}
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
              <RotateCcw aria-hidden /> Umumiyga qaytarish{overridden > 0 ? ` (${overridden})` : ''}
            </Button>
          )}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {TEXT_FIELDS.map((f) => (
            <Field key={f.key} id={`txt-${f.key}`} label={f.label} help={f.help}>
              <Input id={`txt-${f.key}`} className="h-10" value={shown[f.key]} onChange={(e) => change({ ...shown, [f.key]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          {LIST_FIELDS.map((f) => (
            <StringListField
              key={f.key}
              id={`txt-${f.key}`}
              label={f.label}
              help={f.help}
              values={shown[f.key]}
              onChange={(next) => change({ ...shown, [f.key]: next, ...(f.key === 'productSignatures' ? { productSignaturesRight: next } : {}) })}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
