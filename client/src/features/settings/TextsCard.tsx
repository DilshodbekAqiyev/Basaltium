import { FileText } from 'lucide-react';
import { Field } from '@/components/common/Field';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ReportTexts } from '@/lib/types';
import { StringListField } from './StringListField';

type Props = {
  value: ReportTexts;
  onChange: (value: ReportTexts) => void;
};

type TextKey = {
  [K in keyof ReportTexts]: ReportTexts[K] extends string ? K : never;
}[keyof ReportTexts];

type ListKey = {
  [K in keyof ReportTexts]: ReportTexts[K] extends string[] ? K : never;
}[keyof ReportTexts];

const TEXT_FIELDS: { key: TextKey; label: string; help: string }[] = [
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
  { key: 'productSignatures', label: 'Mahsulot: imzolar (chap)', help: "Varaq oxiridagi chap ustun" },
  { key: 'productSignaturesRight', label: "Mahsulot: imzolar (o'ng)", help: "Varaq oxiridagi o'ng ustun" },
];

export function TextsCard({ value, onChange }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="size-4 text-primary" aria-hidden /> Hisobot matnlari
        </CardTitle>
        <CardDescription>Excel eksportidagi sarlavha, tasdiq va imzo qatorlari. Kirill yozuvida kiritish mumkin.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="grid gap-4 md:grid-cols-2">
          {TEXT_FIELDS.map((f) => (
            <Field key={f.key} id={`txt-${f.key}`} label={f.label} help={f.help}>
              <Input id={`txt-${f.key}`} className="h-10" value={value[f.key]} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} />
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
              values={value[f.key]}
              onChange={(next) => onChange({ ...value, [f.key]: next })}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
