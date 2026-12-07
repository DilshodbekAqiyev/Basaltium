import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import type { AttendanceWorkerDto, BrigadeNumber } from '@/lib/types';
import { useCreateWorker, useUpdateWorker } from './api';

type Props = {
  brigade: BrigadeNumber;
  /** Set to edit or remove a worker; omitted to add a new one. */
  worker?: AttendanceWorkerDto;
  onOpenChange: (open: boolean) => void;
};

export function WorkerDialog({ brigade, worker, onOpenChange }: Props) {
  const [fullName, setFullName] = useState(worker?.fullName ?? '');
  const [position, setPosition] = useState(worker?.position ?? '');
  const create = useCreateWorker();
  const update = useUpdateWorker();
  const pending = create.isPending || update.isPending;
  const invalid = fullName.trim().length < 2;

  const options = {
    onSuccess: () => {
      toast.success(worker ? "Xodim ma'lumoti saqlandi" : "Xodim qo'shildi");
      onOpenChange(false);
    },
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };

  const submit = () => {
    if (invalid) return;
    const values = { fullName: fullName.trim(), position: position.trim() };
    if (worker) update.mutate({ id: worker.id, patch: values }, options);
    else create.mutate({ brigade, ...values }, options);
  };

  const remove = () => {
    if (!worker) return;
    update.mutate(
      { id: worker.id, patch: { active: false } },
      { ...options, onSuccess: () => { toast.success("Xodim ro'yxatdan chiqarildi (oldingi oylar saqlanadi)"); onOpenChange(false); } },
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{worker ? "Xodimni o'zgartirish" : "Xodim qo'shish"}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field id="w-name" label="F.I.O">
            <Input id="w-name" className="h-10" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} autoFocus />
          </Field>
          <Field id="w-position" label="Lavozimi">
            <Input id="w-position" className="h-10" value={position} onChange={(e) => setPosition(e.target.value)} maxLength={120} />
          </Field>
          <DialogFooter className="mt-4 gap-2 sm:justify-between">
            {worker ? (
              <Button type="button" variant="outline" className="text-destructive" disabled={pending} onClick={remove}>
                Ro'yxatdan chiqarish
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Bekor qilish
              </Button>
              <Button type="submit" disabled={invalid || pending}>
                {pending && <Loader2 className="animate-spin" />}
                Saqlash
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
