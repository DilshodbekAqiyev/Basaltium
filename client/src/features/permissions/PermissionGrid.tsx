import { Fragment } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLanguage, useT } from '@/i18n/store';
import { PERM_ACTIONS, type Grants, type PermAction, type PermissionDef, type PermissionGroupDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { permLabel, sameActions, withAction } from './grants';

interface Props {
  groups: readonly PermissionGroupDto[];
  defs: readonly PermissionDef[];
  value: Grants;
  /** The grants the value is measured against; rows that differ are highlighted (the role's defaults, or the role's grants for a user). */
  base: Grants;
  baseLabel: string;
  onChange: (next: Grants) => void;
  disabled?: boolean;
}

export function PermissionGrid({ groups, defs, value, base, baseLabel, onChange, disabled }: Props) {
  const t = useT();
  const { language } = useLanguage();

  const setRow = (def: PermissionDef, on: boolean) =>
    onChange({ ...value, [def.key]: on ? [...def.actions] : [] });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('perm.right')}</TableHead>
          {PERM_ACTIONS.map((action) => (
            <TableHead key={action} className="w-24 text-center">
              {t(`perm.action.${action}` as const)}
            </TableHead>
          ))}
          <TableHead className="w-20 text-center">{t('perm.rowAll')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => {
          const rows = defs.filter((d) => d.group === group.id);
          if (rows.length === 0) return null;
          return (
            <Fragment key={group.id}>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableCell colSpan={PERM_ACTIONS.length + 2} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {permLabel(group.label, language)}
                </TableCell>
              </TableRow>
              {rows.map((def) => {
                const granted = value[def.key] ?? [];
                const differs = !sameActions(granted, base[def.key]);
                const all = def.actions.every((a) => granted.includes(a));
                return (
                  <TableRow key={def.key} className={cn(differs && 'bg-amber-50 dark:bg-amber-950/20')}>
                    <TableCell className="whitespace-normal">
                      <span>{permLabel(def.label, language)}</span>
                      {differs && <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">{baseLabel}</span>}
                    </TableCell>
                    {PERM_ACTIONS.map((action: PermAction) => (
                      <TableCell key={action} className="text-center">
                        {def.actions.includes(action) ? (
                          <Checkbox
                            checked={granted.includes(action)}
                            disabled={disabled}
                            aria-label={`${permLabel(def.label, language)}: ${t(`perm.action.${action}` as const)}`}
                            onCheckedChange={(on) => onChange(withAction(value, def.key, action, on === true))}
                          />
                        ) : (
                          <span className="text-muted-foreground/40" title={t('perm.notAvailable')}>
                            —
                          </span>
                        )}
                      </TableCell>
                    ))}
                    <TableCell className="text-center">
                      <Checkbox checked={all} disabled={disabled} aria-label={`${permLabel(def.label, language)}: ${t('perm.rowAll')}`} onCheckedChange={(on) => setRow(def, on === true)} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
