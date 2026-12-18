import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { useFeatures, useSaveFeatures, type Features } from './api';

/** The administrator's two system switches; each takes effect at once (no save bar). */
export function FeaturesCard() {
  const t = useT();
  const { data } = useFeatures();
  const save = useSaveFeatures();
  if (!data) return null;

  const change = (patch: Partial<Features>) =>
    save.mutate(
      { ...data, ...patch },
      { onSuccess: () => toast.success(t('feat.saved')), onError: (error) => toast.error(errorMessage(error)) },
    );

  const rows: { key: keyof Features; label: string; help: string }[] = [
    { key: 'shiftApproval', label: t('feat.approval'), help: t('feat.approvalHelp') },
    { key: 'biometricEnabled', label: t('feat.biometric'), help: t('feat.biometricHelp') },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('feat.title')}</CardTitle>
        <CardDescription>{t('feat.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {rows.map((row) => (
          <label key={row.key} className="flex items-start justify-between gap-4">
            <span className="grid gap-1">
              <span className="text-sm font-medium">{row.label}</span>
              <span className="text-xs text-muted-foreground">{row.help}</span>
            </span>
            <Switch checked={data[row.key]} disabled={save.isPending} onCheckedChange={(value) => change({ [row.key]: value })} />
          </label>
        ))}
      </CardContent>
    </Card>
  );
}
