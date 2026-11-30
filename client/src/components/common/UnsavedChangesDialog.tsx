import type { Blocker } from 'react-router-dom';
import { ConfirmDialog } from './ConfirmDialog';

type Props = {
  blocker: Blocker;
};

export function UnsavedChangesDialog({ blocker }: Props) {
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
      title="Saqlanmagan o'zgarishlar bor"
      description="Kiritilgan ma'lumotlar saqlanmagan. Sahifadan chiqsangiz, ular yo'qoladi."
      confirmLabel="Saqlamasdan chiqish"
      cancelLabel="Qolish"
      isDestructive
      onConfirm={() => {
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  );
}
