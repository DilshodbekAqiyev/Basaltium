import { CheckCircle2, ExternalLink, Loader2, Send, XCircle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/api';
import { useRegisterWebhook, useTelegramLink, useTelegramStatus, useTelegramUnlink, useTestBot } from './api';

/** Profile card: link the own Telegram (reminders, sign-in) and, for the superadmin, connect the bot's webhook. */
export function TelegramCard() {
  const { user } = useAuth();
  const { data: status, isLoading } = useTelegramStatus();
  const link = useTelegramLink();
  const unlink = useTelegramUnlink();
  const register = useRegisterWebhook();
  const test = useTestBot();
  const [url, setUrl] = useState<string | null>(null);
  const isAdmin = user.role === 'superadmin';

  const startLink = () =>
    link.mutate(undefined, {
      onSuccess: ({ url: next }) => {
        setUrl(next);
        window.open(next, '_blank', 'noopener');
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="size-4 text-primary" aria-hidden /> Telegram
          {status?.enabled && <Badge variant={status.linked ? 'default' : 'secondary'}>{status.linked ? 'Ulangan' : 'Ulanmagan'}</Badge>}
        </CardTitle>
        <CardDescription>Smena tugagach tabel eslatmasi keladi va login-parolsiz Telegram orqali kirish mumkin bo'ladi.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {isLoading && <Loader2 className="animate-spin text-muted-foreground" />}
        {status && !status.enabled && (
          <p className="text-muted-foreground">
            Telegram bot hali sozlanmagan.{isAdmin && " Vercel'da TELEGRAM_BOT_TOKEN va CRON_SECRET o'zgaruvchilarini qo'shing."}
          </p>
        )}
        {status?.enabled && (
          <div className="flex flex-wrap gap-2">
            <Button className="h-10" disabled={link.isPending} onClick={startLink}>
              {link.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              {status.linked ? 'Boshqa Telegramni ulash' : 'Telegramni ulash'}
            </Button>
            {status.linked && (
              <Button
                variant="outline"
                className="h-10"
                disabled={unlink.isPending}
                onClick={() => unlink.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })}
              >
                Ulanishni o'chirish
              </Button>
            )}
          </div>
        )}
        {url && (
          <p className="text-muted-foreground">
            Telegram ochilmadimi?{' '}
            <a className="inline-flex items-center gap-1 font-medium text-primary underline" href={url} target="_blank" rel="noopener noreferrer">
              Botni ochish <ExternalLink className="size-3" />
            </a>
            . Botda «Start» tugmasini bosing, keyin bu sahifani yangilang.
          </p>
        )}
        {isAdmin && status?.enabled && (
          <div className="grid gap-2 rounded-lg border p-3">
            <p>
              Bot manzili:{' '}
              {status.webhook ? <span className="font-medium text-foreground">ulangan</span> : <span className="font-medium text-destructive">ulanmagan</span>}
              {status.username && <span className="text-muted-foreground"> · @{status.username}</span>}
            </p>
            <Button
              variant="outline"
              className="h-10 w-fit"
              disabled={register.isPending}
              onClick={() =>
                register.mutate(undefined, {
                  onSuccess: () => toast.success("Bot saytga ulandi"),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              {register.isPending && <Loader2 className="animate-spin" />}
              {status.webhook ? "Botni qayta ulash" : 'Botni saytga ulash'}
            </Button>
            <div className="grid gap-2 border-t pt-3">
              <p className="text-muted-foreground">Botni sinash: token, webhook va o'zingizning Telegramingizga test xabari tekshiriladi.</p>
              <Button
                variant="outline"
                className="h-10 w-fit"
                disabled={test.isPending}
                onClick={() => test.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })}
              >
                {test.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                Botni sinash
              </Button>
              {test.data && (
                <ul className="grid gap-2" aria-live="polite">
                  {test.data.checks.map((check) => (
                    <li key={check.id} className="flex items-start gap-2">
                      {check.ok ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-label="Ishlayapti" />
                      ) : (
                        <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Xato" />
                      )}
                      <span>
                        <span className="font-medium">{check.title}.</span> <span className="text-muted-foreground">{check.detail}</span>
                      </span>
                    </li>
                  ))}
                  <li className={test.data.ok ? 'font-medium text-foreground' : 'font-medium text-destructive'}>
                    {test.data.ok ? "Bot to'liq ishlayapti" : 'Botda muammo bor'}
                  </li>
                </ul>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
