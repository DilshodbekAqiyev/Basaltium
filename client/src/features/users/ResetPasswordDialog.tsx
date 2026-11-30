import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import type { UserDto } from '@/lib/types';
import { useUpdateUser } from './api';

const MIN_PASSWORD = 6;

type Props = {
  user: UserDto;
  onOpenChange: (open: boolean) => void;
};

export function ResetPasswordDialog({ user, onOpenChange }: Props) {
  const [password, setPassword] = useState('');
  const update = useUpdateUser();
  const tooShort = password.length < MIN_PASSWORD;

  const handleSubmit = () => {
    if (tooShort) return;
    update.mutate(
      { id: user.id, patch: { password } },
      {
        onSuccess: () => {
          toast.success(`${user.username} uchun yangi parol o'rnatildi`);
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
          <DialogTitle>Parolni tiklash</DialogTitle>
          <DialogDescription>
            <b>{user.fullName || user.username}</b> uchun yangi parol o'rnating va uni foydalanuvchiga xavfsiz yo'l bilan yetkazing.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
        >
          <Field id="reset-password" label="Yangi parol" help={`Kamida ${MIN_PASSWORD} belgi`}>
            <Input id="reset-password" type="password" autoComplete="new-password" className="h-10" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={tooShort || update.isPending}>
              {update.isPending && <Loader2 className="animate-spin" />}
              Saqlash
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
