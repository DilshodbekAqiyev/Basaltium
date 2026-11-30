import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

type Props = {
  id: string;
  label: string;
  help?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

export function ToggleField({ id, label, help, checked, disabled = false, onChange }: Props) {
  return (
    <div className={cn('flex items-start justify-between gap-3 rounded-lg border p-3', disabled && 'opacity-60')}>
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        {help && (
          <p id={`${id}-help`} className="text-xs text-muted-foreground">
            {help}
          </p>
        )}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} aria-describedby={help ? `${id}-help` : undefined} />
    </div>
  );
}
