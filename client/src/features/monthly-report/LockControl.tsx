import { Lock, LockOpen } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { monthLabel, type YearMonth } from '@/lib/dates';
import { useLockPeriod } from './api';

type Props = {
  ym: YearMonth;
  locked: boolean;
};

export function LockControl({ ym, locked }: Props) {
  const [open, setOpen] = useState(false);
  const lock = useLockPeriod();
  const next = !locked;

  const handleConfirm = () => {
    lock.mutate(
      { ...ym, locked: next },
      {
        onSuccess: () => toast.success(next ? `${monthLabel(ym)} yopildi` : `${monthLabel(ym)} qayta ochildi`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <>
      <Button variant={locked ? 'outline' : 'secondary'} size="lg" disabled={lock.isPending} onClick={() => setOpen(true)}>
        {locked ? <LockOpen /> : <Lock />}
        {locked ? 'Oyni ochish' : 'Oyni yopish'}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={next ? `${monthLabel(ym)} oyini yopasizmi?` : `${monthLabel(ym)} oyini qayta ochasizmi?`}
        description={
          next
            ? "Yopilgan oyda brigadirlar va ombor ma'lumotlarni o'zgartira olmaydi. Keyingi oyning boshlang'ich qoldiqlari shu oy yakunidan olinadi."
            : "Oy ochilgach, ma'lumotlarni yana tahrirlash mumkin bo'ladi. Bu keyingi oylarning qoldiqlariga ta'sir qilishi mumkin."
        }
        confirmLabel={next ? 'Yopish' : 'Ochish'}
        isDestructive={!next}
        onConfirm={handleConfirm}
      />
    </>
  );
}
