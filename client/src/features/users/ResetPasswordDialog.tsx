import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import type { UserDto } from '@/lib/types';
import { useUpdateUser } from './api';

const MIN_PASSWORD = 6;

type Props = {
  user: UserDto;
  onOpenChange: (open: boolean) => void;
};

export function ResetPasswordDialog({ user, onOpenChange }: Props) {
  const t = useT();
  const [password, setPassword] = useState('');
  const update = useUpdateUser();
  const tooShort = password.length < MIN_PASSWORD;

  const handleSubmit = () => {
    if (tooShort) return;
    update.mutate(
      { id: user.id, patch: { password } },
      {
        onSuccess: () => {
          toast.success(t('usr.reset.done', { username: user.username }));
          onOpenChange(false);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('usr.reset.title')}</DialogTitle>
          <DialogDescription>{t('usr.reset.description', { name: user.fullName || user.username })}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
        >
          <Field id="reset-password" label={t('usr.reset.newPassword')} help={t('usr.minChars', { min: MIN_PASSWORD })}>
            <Input id="reset-password" type="password" autoComplete="new-password" className="h-10" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={tooShort || update.isPending}>
              {update.isPending && <Loader2 className="animate-spin" />}
              {t('save.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
