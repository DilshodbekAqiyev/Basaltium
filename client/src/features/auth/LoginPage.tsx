import { AlertCircle, Eye, EyeOff, Loader2, LogIn, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTelegramLogin, useTelegramLoginEnabled } from '@/features/telegram/api';
import { errorMessage } from '@/lib/api';
import { useLogin, useMe } from './api';

function useRedirectTarget(): string {
  const location = useLocation();
  const state = location.state as { from?: unknown } | null;
  return typeof state?.from === 'string' && state.from.startsWith('/') && !state.from.startsWith('//') ? state.from : '/';
}

function BasaltPattern() {
  return (
    <svg aria-hidden className="pointer-events-none absolute -right-24 bottom-10 h-[420px] w-[420px] opacity-[0.07]" viewBox="0 0 100 100">
      {Array.from({ length: 6 }, (_, row) =>
        Array.from({ length: 6 }, (_, col) => (
          <polygon
            key={`${row}-${col}`}
            points="8,0 16,4.5 16,13.5 8,18 0,13.5 0,4.5"
            transform={`translate(${col * 17 + (row % 2) * 8.5} ${row * 14})`}
            className="fill-none stroke-sidebar-foreground"
            strokeWidth="0.6"
          />
        )),
      )}
    </svg>
  );
}

export default function LoginPage() {
  const { data: me } = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const target = useRedirectTarget();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { data: telegramConfig } = useTelegramLoginEnabled();
  const telegram = useTelegramLogin(() => navigate(target, { replace: true }));

  if (me) return <Navigate to={target} replace />;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) return;
    login.mutate({ username: username.trim(), password }, { onSuccess: () => navigate(target, { replace: true }) });
  };

  return (
    <div className="relative grid min-h-svh lg:grid-cols-[1.1fr_1fr]">
      <div className="absolute top-3 right-3 z-10">
        <ThemeToggle />
      </div>
      <section className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-40 [background:radial-gradient(60%_50%_at_20%_10%,color-mix(in_oklch,var(--sidebar-primary)_35%,transparent),transparent_70%)]"
        />
        <BasaltPattern />
        <Logo className="relative" />
        <div className="relative max-w-md">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Smena hisobidan oylik hisobotgacha — bir joyda.</h2>
          <p className="mt-4 text-sm leading-relaxed text-sidebar-foreground/70">
            Brigadalar har smenada xom ashyo sarfi va tayyor mahsulotni kiritadi, ombor kirim va sotuvni yuritadi. Oy oxirida
            hisobot asl Excel shaklida bir tugma bilan yuklab olinadi.
          </p>
        </div>
        <p className="relative text-xs text-sidebar-foreground/45">Bazalt paxta ishlab chiqarish liniyasi</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Kirish</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Login va parolingizni kiriting</p>

          <form className="mt-8 grid gap-5" onSubmit={handleSubmit} noValidate>
            {login.isError && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertDescription>{errorMessage(login.error)}</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-2">
              <Label htmlFor="username">Login</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                required
                className="h-11 text-base"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Parol</Label>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  className="h-11 pr-11 text-base"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-1/2 right-1.5 -translate-y-1/2"
                  aria-label={showPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </div>
            <Button type="submit" className="h-11 text-base" disabled={login.isPending || !username.trim() || !password}>
              {login.isPending ? <Loader2 className="animate-spin" /> : <LogIn />}
              Kirish
            </Button>
          </form>

          {telegramConfig?.enabled && (
            <div className="mt-6 grid gap-3">
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                yoki
                <span className="h-px flex-1 bg-border" />
              </div>
              {telegram.error && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{telegram.error}</AlertDescription>
                </Alert>
              )}
              {telegram.waiting ? (
                <div className="grid gap-2 rounded-lg border p-3 text-sm">
                  <p className="flex items-center gap-2">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Telegram'da tasdiqlashni kutyapmiz…
                  </p>
                  {telegram.url && (
                    <a className="font-medium text-primary underline" href={telegram.url} target="_blank" rel="noopener noreferrer">
                      Telegram ochilmadimi? Botni ochish
                    </a>
                  )}
                  <Button type="button" variant="ghost" size="sm" onClick={telegram.cancel}>
                    Bekor qilish
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="outline" className="h-11 text-base" onClick={() => void telegram.start()}>
                  <Send />
                  Telegram orqali kirish
                </Button>
              )}
              <p className="text-xs text-muted-foreground">Avval Profil sahifasida Telegramni ulagan bo'lishingiz kerak.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
