import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBrigades } from '@/hooks/useReference';
import { errorMessage } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/labels';
import { MAX_BRIGADE_NUMBER, type BrigadeNumber, type Role, type UserDto } from '@/lib/types';
import { useCreateUser, useUpdateUser } from './api';

const MIN_PASSWORD = 6;

const baseSchema = z
  .object({
    fullName: z.string().trim().min(2, "To'liq ism kamida 2 belgidan iborat bo'lsin"),
    role: z.enum(['superadmin', 'brigadier', 'director', 'warehouse', 'ceo', 'hr', 'sales', 'spares']),
    // Options come from configured brigades (core 1–4 plus test brigades); the server checks the number exists.
    brigade: z.number().int().min(1, 'Brigadani tanlang').max(MAX_BRIGADE_NUMBER, 'Brigadani tanlang').nullable(),
  })
  .refine((v) => v.role !== 'brigadier' || v.brigade !== null, { path: ['brigade'], message: 'Brigadir uchun brigada majburiy' });

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Kamida 3 belgi')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Faqat lotin harflari, raqamlar, nuqta, chiziqcha'),
  password: z.string().min(MIN_PASSWORD, `Kamida ${MIN_PASSWORD} belgi`),
});

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserDto | null;
};

const NO_BRIGADE = 'none';

export function UserDialog({ open, onOpenChange, user }: Props) {
  const [username, setUsername] = useState(user?.username ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'brigadier');
  const [brigade, setBrigade] = useState<BrigadeNumber | null>(user?.brigade ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { brigades: allBrigades } = useBrigades();
  // New assignments go to active brigades; the user's current one stays listed even if deactivated.
  const brigades = allBrigades.filter((b) => b.active || b.number === user?.brigade);
  const create = useCreateUser();
  const update = useUpdateUser();
  const pending = create.isPending || update.isPending;

  const handleSubmit = () => {
    const effectiveBrigade = role === 'brigadier' ? brigade : null;
    const base = baseSchema.safeParse({ fullName, role, brigade: effectiveBrigade });
    const creds = user ? null : createSchema.safeParse({ username, password });
    const issues = [...(base.success ? [] : base.error.issues), ...(creds && !creds.success ? creds.error.issues : [])];
    if (issues.length > 0) {
      setErrors(Object.fromEntries(issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const options = {
      onSuccess: () => {
        toast.success(user ? 'Foydalanuvchi yangilandi' : 'Foydalanuvchi yaratildi');
        onOpenChange(false);
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (user) update.mutate({ id: user.id, patch: { fullName: fullName.trim(), role, brigade: effectiveBrigade } }, options);
    else create.mutate({ username: username.trim(), fullName: fullName.trim(), password, role, brigade: effectiveBrigade }, options);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{user ? 'Foydalanuvchini tahrirlash' : 'Yangi foydalanuvchi'}</DialogTitle>
          <DialogDescription>Brigadir faqat o'z brigadasining smena hisobotlarini tahrirlay oladi. Direktor va ombor mudiri hamma hisobotni faqat ko'radi (direktor smena jadvalini o'zgartira oladi). Bosh direktor faqat statistikani ko'radi.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field id="u-username" label="Login" help={user ? "Loginni o'zgartirib bo'lmaydi" : 'Tizimga kirish uchun'} error={errors.username}>
            <Input
              id="u-username"
              className="h-10"
              autoCapitalize="none"
              autoComplete="off"
              disabled={user !== null}
              value={username}
              aria-invalid={Boolean(errors.username)}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
          <Field id="u-fullname" label="To'liq ism" error={errors.fullName}>
            <Input id="u-fullname" className="h-10" value={fullName} aria-invalid={Boolean(errors.fullName)} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          {!user && (
            <Field id="u-password" label="Parol" help={`Kamida ${MIN_PASSWORD} belgi`} error={errors.password}>
              <Input
                id="u-password"
                type="password"
                autoComplete="new-password"
                className="h-10"
                value={password}
                aria-invalid={Boolean(errors.password)}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="u-role" label="Rol">
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger id="u-role" className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="u-brigade" label="Brigada" error={errors.brigade}>
              <Select
                value={role === 'brigadier' && brigade !== null ? String(brigade) : NO_BRIGADE}
                disabled={role !== 'brigadier'}
                onValueChange={(v) => setBrigade(v === NO_BRIGADE ? null : (Number(v) as BrigadeNumber))}
              >
                <SelectTrigger id="u-brigade" className="h-10 w-full" aria-invalid={Boolean(errors.brigade)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_BRIGADE}>—</SelectItem>
                  {brigades.map((b) => (
                    <SelectItem key={b.number} value={String(b.number)}>
                      {b.test ? `${b.name} (test)` : b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Bekor qilish
          </Button>
          <Button onClick={handleSubmit} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Saqlash
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
