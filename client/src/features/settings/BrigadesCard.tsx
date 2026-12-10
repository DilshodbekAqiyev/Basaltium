import { Eye, EyeOff, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { Field } from '@/components/common/Field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useUsers } from '@/features/users/api';
import { useT } from '@/i18n/store';
import { addedBrigadeNote, brigadeStyle } from '@/lib/labels';
import type { BrigadeSettings } from '@/lib/types';
import { cn } from '@/lib/utils';
import { nextCode } from './codeLetter';

type Props = {
  brigades: BrigadeSettings[];
  onChange: (brigades: BrigadeSettings[]) => void;
};

/** Next unused number after every brigade ever shown here (added brigades start at 5). */
function nextBrigadeNumber(brigades: BrigadeSettings[]): number {
  return Math.max(4, ...brigades.map((b) => b.number)) + 1;
}

export function BrigadesCard({ brigades, onChange }: Props) {
  const t = useT();
  const [selected, setSelected] = useState<number>(brigades[0]?.number ?? 1);
  const users = useUsers();
  const current = brigades.find((b) => b.number === selected) ?? brigades[0];
  const patch = (number: number, next: Partial<BrigadeSettings>) =>
    onChange(brigades.map((b) => (b.number === number ? { ...b, ...next } : b)));

  // Active brigadier accounts of a brigade: their full name can be taken as the brigadier's name.
  const brigadiersOf = (number: number) => (users.data ?? []).filter((u) => u.role === 'brigadier' && u.brigade === number && u.active);
  const takeName = (b: BrigadeSettings, fullName: string) =>
    patch(b.number, { brigadierName: fullName, code: nextCode(b.brigadierName, fullName, b.code) });

  // New brigades start hidden: the superadmin decides when their figures appear in reports.
  const addBrigade = () => {
    const number = nextBrigadeNumber(brigades);
    setSelected(number);
    onChange([...brigades, { number, name: t('brigade.number', { number }), brigadierName: '', code: 'Т', active: true, showInReports: false, showInDashboard: false, test: true }]);
  };

  // The server refuses to remove a brigade that has entries or users; it can be deactivated instead.
  const remove = (number: number) => {
    setSelected(brigades.find((b) => b.number !== number)?.number ?? 1);
    onChange(brigades.filter((b) => b.number !== number));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4 text-primary" aria-hidden /> {t('set.br.title')}
        </CardTitle>
        <CardDescription>{t('set.br.description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-wrap items-center gap-2 md:col-span-2">
          <Select value={String(current?.number ?? '')} onValueChange={(v) => setSelected(Number(v))}>
            <SelectTrigger aria-label={t('set.br.pick')} className="h-10 w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {brigades.map((b) => (
                <SelectItem key={b.number} value={String(b.number)}>
                  {b.name || t('brigade.number', { number: b.number })}
                  {b.test ? t('set.br.extra') : ''}
                  {b.active ? '' : t('set.br.inactive')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" className="h-10" onClick={addBrigade}>
            <Plus aria-hidden /> {t('set.br.addManual')}
          </Button>
        </div>
        {[current].filter((b): b is BrigadeSettings => Boolean(b)).map((b) => (
          <fieldset key={b.number} className={cn('grid gap-3 rounded-xl border p-3 md:col-span-2', b.test && 'border-dashed', b.test && !b.active && 'opacity-70')}>
            <legend className="flex flex-wrap items-center gap-2 px-1 text-sm font-semibold">
              <span className={cn('size-2.5 rounded-full', brigadeStyle(b.number).dot)} aria-hidden />
              {t('brigade.number', { number: b.number })}
              {b.test && (
                <Badge variant="outline" className="font-normal">
                  {b.showInReports ? <Eye aria-hidden /> : <EyeOff aria-hidden />} {addedBrigadeNote(b.showInReports)}
                </Badge>
              )}
            </legend>
            <Field id={`b${b.number}-name`} label={t('set.br.name')}>
              <Input id={`b${b.number}-name`} className="h-10" value={b.name} onChange={(e) => patch(b.number, { name: e.target.value })} />
            </Field>
            {brigadiersOf(b.number).length > 0 && (
              <Field id={`b${b.number}-user`} label={t('set.br.user')} help={t('set.br.userHelp')}>
                <Select value={brigadiersOf(b.number).find((u) => u.fullName === b.brigadierName)?.id ?? ''} onValueChange={(id) => {
                  const user = brigadiersOf(b.number).find((u) => u.id === id);
                  if (user) takeName(b, user.fullName);
                }}>
                  <SelectTrigger id={`b${b.number}-user`} className="h-10 w-full">
                    <SelectValue placeholder={t('set.br.userPick')} />
                  </SelectTrigger>
                  <SelectContent>
                    {brigadiersOf(b.number).map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.fullName} (@{u.username})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <div className="grid grid-cols-[1fr_5rem] gap-3">
              <Field id={`b${b.number}-brigadier`} label={t('set.br.brigadier')}>
                <Input
                  id={`b${b.number}-brigadier`}
                  className="h-10"
                  value={b.brigadierName}
                  onChange={(e) => patch(b.number, { brigadierName: e.target.value, code: nextCode(b.brigadierName, e.target.value, b.code) })}
                />
              </Field>
              <Field id={`b${b.number}-code`} label={t('set.br.code')}>
                <Input
                  id={`b${b.number}-code`}
                  className="h-10 text-center font-semibold uppercase"
                  maxLength={3}
                  value={b.code}
                  onChange={(e) => patch(b.number, { code: e.target.value.toLocaleUpperCase() })}
                />
              </Field>
            </div>
            <div className="grid gap-2">
              <label htmlFor={`b${b.number}-show`} className="flex items-center gap-2 text-sm">
                <Switch id={`b${b.number}-show`} checked={b.showInReports} onCheckedChange={(showInReports) => patch(b.number, { showInReports })} />
                {b.showInReports ? t('set.br.showReports') : t('set.br.hideReports')}
              </label>
              <label htmlFor={`b${b.number}-dash`} className="flex items-center gap-2 text-sm">
                <Switch id={`b${b.number}-dash`} checked={b.showInDashboard} onCheckedChange={(showInDashboard) => patch(b.number, { showInDashboard })} />
                {b.showInDashboard ? t('set.br.showDash') : t('set.br.hideDash')}
              </label>
            </div>
            {b.test && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`b${b.number}-active`} className="flex items-center gap-2 text-sm">
                  <Switch id={`b${b.number}-active`} checked={b.active} onCheckedChange={(active) => patch(b.number, { active })} />
                  {b.active ? t('usr.active') : t('set.br.inactiveHelp')}
                </label>
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => remove(b.number)}>
                  <Trash2 aria-hidden /> {t('act.delete')}
                </Button>
              </div>
            )}
          </fieldset>
        ))}
      </CardContent>
    </Card>
  );
}
