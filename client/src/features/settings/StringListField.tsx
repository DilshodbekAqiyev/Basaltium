import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n/store';

type Props = {
  id: string;
  label: string;
  help?: string;
  values: string[];
  onChange: (values: string[]) => void;
};

/** Editable list of text lines (signature lines in the export). */
export function StringListField({ id, label, help, values, onChange }: Props) {
  const t = useT();
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      {help && <p className="-mt-1 text-xs text-muted-foreground">{help}</p>}
      {values.map((value, index) => (
        <div key={index} className="flex gap-2">
          <Input
            id={`${id}-${index}`}
            aria-label={t('set.list.lineAria', { label, number: index + 1 })}
            className="h-10"
            value={value}
            onChange={(e) => onChange(values.map((v, i) => (i === index ? e.target.value : v)))}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-10 shrink-0"
            aria-label={t('set.list.removeAria', { number: index + 1 })}
            onClick={() => onChange(values.filter((_, i) => i !== index))}
          >
            <X />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange([...values, ''])}>
        <Plus /> {t('set.list.add')}
      </Button>
    </fieldset>
  );
}
