import { KeyRound, Loader2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Field } from '@/components/common/Field';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useChangePassword } from '@/features/auth/api';
import { useAuth } from '@/features/auth/useAuth';
import { TelegramCard } from '@/features/telegram/TelegramCard';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { ROLE_LABELS } from '@/lib/labels';

const MIN_PASSWORD = 6;

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

export default function ProfilePage() {
  const t = useT();
  const { user } = useAuth();
  const changePassword = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');

  const tooShort = next.length > 0 && next.length < MIN_PASSWORD;
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = current.length > 0 && next.length >= MIN_PASSWORD && next === confirm;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    changePassword.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          toast.success(t('profile.password.changed'));
          setCurrent('');
          setNext('');
          setConfirm('');
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t('profile.title')} description={t('profile.subtitle')} />
      <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle>{user.fullName || user.username}</CardTitle>
            <CardDescription>@{user.username}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <InfoRow label={t('profile.role')}>
                <Badge variant={user.role === 'superadmin' ? 'default' : 'secondary'}>{ROLE_LABELS[user.role]}</Badge>
              </InfoRow>
              <InfoRow label={t('profile.brigade')}>{user.brigade !== null ? <BrigadeChip brigade={user.brigade} /> : '—'}</InfoRow>
              <InfoRow label={t('profile.lastLogin')}>{formatDateTime(user.lastLoginAt)}</InfoRow>
              <InfoRow label={t('profile.created')}>{formatDateTime(user.createdAt)}</InfoRow>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" aria-hidden /> {t('profile.password.title')}
            </CardTitle>
            <CardDescription>{t('profile.password.hint', { min: MIN_PASSWORD })}</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4" onSubmit={handleSubmit}>
              <Field id="current-password" label={t('profile.password.current')}>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  className="h-10"
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                />
              </Field>
              <Field id="new-password" label={t('profile.password.new')} error={tooShort ? t('profile.password.tooShort', { min: MIN_PASSWORD }) : null}>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  className="h-10"
                  aria-invalid={tooShort}
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                />
              </Field>
              <Field id="confirm-password" label={t('profile.password.confirm')} error={mismatch ? t('profile.password.mismatch') : null}>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  className="h-10"
                  aria-invalid={mismatch}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </Field>
              <Button type="submit" className="h-10" disabled={!canSubmit || changePassword.isPending}>
                {changePassword.isPending && <Loader2 className="animate-spin" />}
                {t('profile.password.save')}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
      <div className="mt-6">
        <TelegramCard />
      </div>
    </div>
  );
}
