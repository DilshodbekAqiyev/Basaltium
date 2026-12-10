import type { Blocker } from 'react-router-dom';
import { useT } from '@/i18n/store';
import { ConfirmDialog } from './ConfirmDialog';

type Props = {
  blocker: Blocker;
};

export function UnsavedChangesDialog({ blocker }: Props) {
  const t = useT();
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
      title={t('unsaved.title')}
      description={t('unsaved.description')}
      confirmLabel={t('unsaved.leave')}
      cancelLabel={t('unsaved.stay')}
      isDestructive
      onConfirm={() => {
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  );
}
