import { Loader2, Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useT, type MessageKey } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import type { BrigadeNumber } from '@/lib/types';
import { useNotifyWorkers } from './api';

const MAX_LENGTH = 1000;
const PRESETS: MessageKey[] = ['ntf.preset1', 'ntf.preset2', 'ntf.preset3'];

type Props = {
  brigade: BrigadeNumber;
  /** Workers of the brigade who joined the bot, and all active workers. */
  linked: number;
  total: number;
  onOpenChange: (open: boolean) => void;
};

/** A brigadier's message to the workers of the own brigade, delivered by the Telegram bot. */
export function NotifyDialog({ brigade, linked, total, onOpenChange }: Props) {
  const t = useT();
  const [text, setText] = useState('');
  const notify = useNotifyWorkers(brigade);
  const canSend = linked > 0 && text.trim() !== '' && !notify.isPending;

  const send = () =>
    notify.mutate(text.trim(), {
      onSuccess: (result) => {
        toast.success(result.failed ? t('ntf.sentFailed', { sent: result.sent, failed: result.failed }) : t('ntf.sent', { sent: result.sent }));
        onOpenChange(false);
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('ntf.title', { number: brigade })}</DialogTitle>
          <DialogDescription>{t('ntf.description', { linked, total })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <Button key={preset} type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => setText(t(preset))}>
                {t(preset)}
              </Button>
            ))}
          </div>
          <Textarea
            aria-label={t('ntf.textAria')}
            rows={4}
            maxLength={MAX_LENGTH}
            placeholder={t('ntf.placeholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        </div>
        <DialogFooter className="mt-2 gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button type="button" disabled={!canSend} onClick={send}>
            {notify.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {t('ntf.send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
