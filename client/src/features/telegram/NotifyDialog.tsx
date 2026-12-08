import { Loader2, Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import type { BrigadeNumber } from '@/lib/types';
import { useNotifyWorkers } from './api';

const MAX_LENGTH = 1000;
const PRESETS = ['Ertaga smenaga chiqasiz.', 'Smena boshlanishiga 30 daqiqa qoldi.', 'Iltimos, bugun ishga kechikmang.'];

type Props = {
  brigade: BrigadeNumber;
  /** Workers of the brigade who joined the bot, and all active workers. */
  linked: number;
  total: number;
  onOpenChange: (open: boolean) => void;
};

/** A brigadier's message to the workers of the own brigade, delivered by the Telegram bot. */
export function NotifyDialog({ brigade, linked, total, onOpenChange }: Props) {
  const [text, setText] = useState('');
  const notify = useNotifyWorkers(brigade);
  const canSend = linked > 0 && text.trim() !== '' && !notify.isPending;

  const send = () =>
    notify.mutate(text.trim(), {
      onSuccess: (result) => {
        toast.success(`${result.sent} ta xodimga yuborildi${result.failed ? `, ${result.failed} tasiga yetmadi` : ''}`);
        onOpenChange(false);
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{brigade}-brigada xodimlariga xabar</DialogTitle>
          <DialogDescription>
            Telegram botga ulangan xodimlar: {linked} / {total}. Xodimni ulash uchun uning kartasidan havola oling.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <Button key={preset} type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => setText(preset)}>
                {preset}
              </Button>
            ))}
          </div>
          <Textarea
            aria-label="Xabar matni"
            rows={4}
            maxLength={MAX_LENGTH}
            placeholder="Xabar matnini yozing"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        </div>
        <DialogFooter className="mt-2 gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Bekor qilish
          </Button>
          <Button type="button" disabled={!canSend} onClick={send}>
            {notify.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            Yuborish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
