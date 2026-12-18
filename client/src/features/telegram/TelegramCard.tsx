import { CheckCircle2, ExternalLink, Loader2, Send, XCircle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { useRegisterWebhook, useTelegramLink, useTelegramStatus, useTelegramUnlink, useTestBot } from './api';

/** Profile card: link the own Telegram (reminders, sign-in) and, for the superadmin, connect the bot's webhook. */
export function TelegramCard() {
  const t = useT();
  const { can } = useAuth();
  const { data: status, isLoading } = useTelegramStatus();
  const link = useTelegramLink();
  const unlink = useTelegramUnlink();
  const register = useRegisterWebhook();
  const test = useTestBot();
  const [url, setUrl] = useState<string | null>(null);
  const isAdmin = can('telegramAdmin', 'update');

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
          {status?.enabled && <Badge variant={status.linked ? 'default' : 'secondary'}>{status.linked ? t('tg.linked') : t('tg.notLinked')}</Badge>}
        </CardTitle>
        <CardDescription>{t('tg.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {isLoading && <Loader2 className="animate-spin text-muted-foreground" />}
        {status && !status.enabled && (
          <p className="text-muted-foreground">
            {t('tg.notConfigured')}
            {isAdmin && t('tg.adminSetup')}
          </p>
        )}
        {status?.enabled && (
          <div className="flex flex-wrap gap-2">
            <Button className="h-10" disabled={link.isPending} onClick={startLink}>
              {link.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              {status.linked ? t('tg.linkOther') : t('tg.link')}
            </Button>
            {status.linked && (
              <Button
                variant="outline"
                className="h-10"
                disabled={unlink.isPending}
                onClick={() => unlink.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })}
              >
                {t('tg.unlink')}
              </Button>
            )}
          </div>
        )}
        {url && (
          <p className="text-muted-foreground">
            {t('tg.notOpened')}{' '}
            <a className="inline-flex items-center gap-1 font-medium text-primary underline" href={url} target="_blank" rel="noopener noreferrer">
              {t('tg.openBot')} <ExternalLink className="size-3" />
            </a>
            . {t('tg.pressStart')}
          </p>
        )}
        {isAdmin && status?.enabled && (
          <div className="grid gap-2 rounded-lg border p-3">
            <p>
              {t('tg.botAddress')}{' '}
              {status.webhook ? (
                <span className="font-medium text-foreground">{t('tg.connected')}</span>
              ) : (
                <span className="font-medium text-destructive">{t('tg.disconnected')}</span>
              )}
              {status.username && <span className="text-muted-foreground"> · @{status.username}</span>}
            </p>
            <Button
              variant="outline"
              className="h-10 w-fit"
              disabled={register.isPending}
              onClick={() =>
                register.mutate(undefined, {
                  onSuccess: () => toast.success(t('tg.registered')),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              {register.isPending && <Loader2 className="animate-spin" />}
              {status.webhook ? t('tg.reconnect') : t('tg.connect')}
            </Button>
            <div className="grid gap-2 border-t pt-3">
              <p className="text-muted-foreground">{t('tg.testHint')}</p>
              <Button
                variant="outline"
                className="h-10 w-fit"
                disabled={test.isPending}
                onClick={() => test.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })}
              >
                {test.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                {t('tg.test')}
              </Button>
              {test.data && (
                <ul className="grid gap-2" aria-live="polite">
                  {test.data.checks.map((check) => (
                    <li key={check.id} className="flex items-start gap-2">
                      {check.ok ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-label={t('tg.checkOk')} />
                      ) : (
                        <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-label={t('tg.checkFail')} />
                      )}
                      <span>
                        <span className="font-medium">{check.title}.</span> <span className="text-muted-foreground">{check.detail}</span>
                      </span>
                    </li>
                  ))}
                  <li className={test.data.ok ? 'font-medium text-foreground' : 'font-medium text-destructive'}>
                    {test.data.ok ? t('tg.allOk') : t('tg.problem')}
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
