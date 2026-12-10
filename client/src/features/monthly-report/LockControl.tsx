import { Lock, LockOpen } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { monthLabel, type YearMonth } from '@/lib/dates';
import { useLockPeriod } from './api';

type Props = {
  ym: YearMonth;
  locked: boolean;
};

export function LockControl({ ym, locked }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const lock = useLockPeriod();
  const next = !locked;

  const handleConfirm = () => {
    lock.mutate(
      { ...ym, locked: next },
      {
        onSuccess: () => toast.success(t(next ? 'lock.closedToast' : 'lock.reopenedToast', { month: monthLabel(ym) })),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <>
      <Button variant={locked ? 'outline' : 'secondary'} size="lg" disabled={lock.isPending} onClick={() => setOpen(true)}>
        {locked ? <LockOpen /> : <Lock />}
        {locked ? t('lock.openButton') : t('lock.closeButton')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t(next ? 'lock.closeTitle' : 'lock.openTitle', { month: monthLabel(ym) })}
        description={t(next ? 'lock.closeDescription' : 'lock.openDescription')}
        confirmLabel={next ? t('lock.closeConfirm') : t('lock.openConfirm')}
        isDestructive={!next}
        onConfirm={handleConfirm}
      />
    </>
  );
}
