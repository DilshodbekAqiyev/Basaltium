import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

type Props = {
  onReload: () => void;
  title?: string;
};

/** Shown when the server copy changed under unsaved local edits; reloading discards the edits. */
export function RemoteChangeAlert({ onReload, title = "Bu smena boshqa foydalanuvchi tomonidan o'zgartirildi" }: Props) {
  return (
    <Alert className="mb-4 border-warning/50">
      <TriangleAlert className="text-warning-ink" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">
        <span>Sizning saqlanmagan o'zgarishlaringiz saqlab qolindi. Yangi ma'lumotni yuklasangiz, ular yo'qoladi.</span>
        <Button type="button" variant="outline" size="lg" onClick={onReload}>
          <RefreshCw /> Yangilash
        </Button>
      </AlertDescription>
    </Alert>
  );
}
