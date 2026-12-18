import { Search } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLanguage, useT } from '@/i18n/store';
import { PERM_ACTIONS, type Grants, type PermAction, type PermissionDef, type PermissionGroupDto } from '@/lib/types';
import { includesText, toNeedle } from '@/lib/search';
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

/**
 * The permission grid: a table on wide screens, and on a phone a card per permission (name on top, labelled
 * checkboxes under it) so the name and the box stay on screen together.
 */
export function PermissionGrid(props: Props) {
  const t = useT();
  const { language } = useLanguage();
  const [query, setQuery] = useState('');
  const needle = toNeedle(query);
  // The search matches a permission's name, its key or the name of its section.
  const groupLabel = new Map(props.groups.map((g) => [g.id, permLabel(g.label, language)]));
  const defs = props.defs.filter(
    (d) => needle === '' || includesText(permLabel(d.label, language), needle) || includesText(d.key, needle) || includesText(groupLabel.get(d.group) ?? '', needle),
  );
  const shown = { ...props, defs };

  return (
    <>
      <div className="relative border-b p-3">
        <Search className="pointer-events-none absolute left-6 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input className="h-10 pl-9" type="search" aria-label={t('perm.search')} placeholder={t('perm.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {defs.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">{t('perm.noMatch')}</p>
      ) : (
        <>
          <div className="hidden md:block">
            <GridTable {...shown} />
          </div>
          <div className="md:hidden">
            <GridCards {...shown} />
          </div>
        </>
      )}
    </>
  );
}

function GridTable({ groups, defs, value, base, baseLabel, onChange, disabled }: Props) {
  const t = useT();
  const { language } = useLanguage();

  const setRow = (def: PermissionDef, on: boolean) => onChange({ ...value, [def.key]: on ? [...def.actions] : [] });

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

function GridCards({ groups, defs, value, base, baseLabel, onChange, disabled }: Props) {
  const t = useT();
  const { language } = useLanguage();

  return (
    <div>
      {groups.map((group) => {
        const rows = defs.filter((d) => d.group === group.id);
        if (rows.length === 0) return null;
        return (
          <section key={group.id}>
            <h3 className="bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{permLabel(group.label, language)}</h3>
            <ul className="divide-y">
              {rows.map((def) => {
                const granted = value[def.key] ?? [];
                const differs = !sameActions(granted, base[def.key]);
                return (
                  <li key={def.key} className={cn('space-y-3 px-4 py-3', differs && 'border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-950/20')}>
                    <div>
                      <p className="text-sm font-medium">{permLabel(def.label, language)}</p>
                      {differs && <p className="text-xs text-amber-700 dark:text-amber-400">{baseLabel}</p>}
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-3">
                      {PERM_ACTIONS.filter((a) => def.actions.includes(a)).map((action) => (
                        <label key={action} className="flex min-h-9 items-center gap-2 text-sm">
                          <Checkbox
                            checked={granted.includes(action)}
                            disabled={disabled}
                            onCheckedChange={(on) => onChange(withAction(value, def.key, action, on === true))}
                          />
                          {t(`perm.action.${action}` as const)}
                        </label>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
