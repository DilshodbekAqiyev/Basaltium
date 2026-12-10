import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/store';

type Props = {
  onReload: () => void;
  title?: string;
};

/** Shown when the server copy changed under unsaved local edits; reloading discards the edits. */
export function RemoteChangeAlert({ onReload, title }: Props) {
  const t = useT();
  return (
    <Alert className="mb-4 border-warning/50">
      <TriangleAlert className="text-warning-ink" />
      <AlertTitle>{title ?? t('remote.title')}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">
        <span>{t('remote.body')}</span>
        <Button type="button" variant="outline" size="lg" onClick={onReload}>
          <RefreshCw /> {t('common.refresh')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
