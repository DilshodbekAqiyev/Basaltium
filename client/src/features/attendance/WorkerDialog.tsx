import { Copy, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { useTelegramStatus, useWorkerInvite, useWorkerUnlink } from '@/features/telegram/api';
import type { AttendanceWorkerDto, BrigadeNumber } from '@/lib/types';
import { useCreateWorker, usePositions, useUpdateWorker } from './api';

/** Select value for "type it by hand"; a real position can never equal it. */
const CUSTOM = '__custom__';

type Props = {
  brigade: BrigadeNumber;
  /** Set to edit or remove a worker; omitted to add a new one. */
  worker?: AttendanceWorkerDto;
  onOpenChange: (open: boolean) => void;
};

export function WorkerDialog({ brigade, worker, onOpenChange }: Props) {
  const t = useT();
  const [fullName, setFullName] = useState(worker?.fullName ?? '');
  const { data: positions = [] } = usePositions();
  // A worker's own position stays selectable even before the list loads or when it was typed by hand elsewhere.
  const positionOptions = worker?.position && !positions.includes(worker.position) ? [worker.position, ...positions] : positions;
  const [choice, setChoice] = useState(worker?.position ?? '');
  const [custom, setCustom] = useState('');
  const position = choice === CUSTOM ? custom.trim() : choice;
  const create = useCreateWorker();
  const update = useUpdateWorker();
  const pending = create.isPending || update.isPending;
  // The worker's Telegram: the invite link the brigadier hands over, and whether it is already joined.
  const { data: telegramStatus } = useTelegramStatus();
  const invite = useWorkerInvite();
  const unlinkTelegram = useWorkerUnlink();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [telegramLinked, setTelegramLinked] = useState(worker?.telegram ?? false);
  const invalid = fullName.trim().length < 2 || (choice === CUSTOM && custom.trim() === '');

  const options = {
    onSuccess: () => {
      toast.success(worker ? t('att.worker.saved') : t('att.worker.added'));
      onOpenChange(false);
    },
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };

  const submit = () => {
    if (invalid) return;
    const values = { fullName: fullName.trim(), position };
    if (worker) update.mutate({ id: worker.id, patch: values }, options);
    else create.mutate({ brigade, ...values }, options);
  };

  const remove = () => {
    if (!worker) return;
    update.mutate(
      { id: worker.id, patch: { active: false } },
      { ...options, onSuccess: () => { toast.success(t('att.worker.removed')); onOpenChange(false); } },
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{worker ? t('att.editWorker') : t('att.addWorker')}</DialogTitle>
          {!worker && <DialogDescription>{t('att.worker.description', { number: brigade })}</DialogDescription>}
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field id="w-name" label={t('att.worker.name')}>
            <Input id="w-name" className="h-10" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} autoFocus />
          </Field>
          <Field id="w-position" label={t('att.worker.position')} help={t('att.worker.positionHelp')}>
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger id="w-position" className="h-10 w-full">
                <SelectValue placeholder={t('att.worker.positionPick')} />
              </SelectTrigger>
              <SelectContent>
                {positionOptions.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM}>{t('att.worker.positionCustom')}</SelectItem>
              </SelectContent>
            </Select>
            {choice === CUSTOM && (
              <Input className="mt-2 h-10" placeholder={t('att.worker.positionType')} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={120} autoFocus />
            )}
          </Field>
          {worker && telegramStatus?.enabled && (
            <Field id="w-telegram" label="Telegram" help={t('att.worker.tgHelp')}>
              {telegramLinked ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm">
                  <span>{t('att.worker.tgLinked')}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={unlinkTelegram.isPending}
                    onClick={() =>
                      unlinkTelegram.mutate(worker.id, {
                        onSuccess: () => {
                          setTelegramLinked(false);
                          toast.success(t('att.worker.tgUnlinked'));
                        },
                        onError: (error) => toast.error(errorMessage(error)),
                      })
                    }
                  >
                    {t('att.worker.tgUnlink')}
                  </Button>
                </div>
              ) : inviteUrl ? (
                <div className="flex gap-2">
                  <Input id="w-telegram" readOnly className="h-10" value={inviteUrl} onFocus={(e) => e.currentTarget.select()} />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    aria-label={t('att.worker.copyAria')}
                    onClick={() => void navigator.clipboard.writeText(inviteUrl).then(() => toast.success(t('att.worker.copied')))}
                  >
                    <Copy />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-fit"
                  disabled={invite.isPending}
                  onClick={() => invite.mutate(worker.id, { onSuccess: ({ url }) => setInviteUrl(url), onError: (error) => toast.error(errorMessage(error)) })}
                >
                  {invite.isPending && <Loader2 className="animate-spin" />}
                  {t('att.worker.getLink')}
                </Button>
              )}
            </Field>
          )}
          <DialogFooter className="mt-4 gap-2 sm:justify-between">
            {worker ? (
              <Button type="button" variant="outline" className="text-destructive" disabled={pending} onClick={remove}>
                {t('att.worker.remove')}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={invalid || pending}>
                {pending && <Loader2 className="animate-spin" />}
                {t('save.save')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
