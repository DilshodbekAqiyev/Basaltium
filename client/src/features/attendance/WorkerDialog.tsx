import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { errorMessage } from '@/lib/api';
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
  const invalid = fullName.trim().length < 2 || (choice === CUSTOM && custom.trim() === '');

  const options = {
    onSuccess: () => {
      toast.success(worker ? "Xodim ma'lumoti saqlandi" : "Xodim qo'shildi");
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
      { ...options, onSuccess: () => { toast.success("Xodim ro'yxatdan chiqarildi (oldingi oylar saqlanadi)"); onOpenChange(false); } },
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{worker ? "Xodimni o'zgartirish" : "Xodim qo'shish"}</DialogTitle>
          {!worker && <DialogDescription>Xodim {brigade}-brigadaning ish odamlariga qo'shiladi.</DialogDescription>}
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
          <Field id="w-position" label="Lavozimi" help="Ro'yxatdan tanlang. Topilmasa «Boshqa» bilan qo'lda yozing: u keyin ro'yxatda doim chiqadi">
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger id="w-position" className="h-10 w-full">
                <SelectValue placeholder="Lavozimni tanlang" />
              </SelectTrigger>
              <SelectContent>
                {positionOptions.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM}>Boshqa (qo'lda yozish)…</SelectItem>
              </SelectContent>
            </Select>
            {choice === CUSTOM && (
              <Input className="mt-2 h-10" placeholder="Lavozim nomini yozing" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={120} autoFocus />
            )}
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
