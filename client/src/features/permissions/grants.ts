import type { Grants, PermAction, PermissionDef, PermLabel, Role } from '@/lib/types';
import type { Language } from '@/i18n/store';
import { toCyrillic } from '@/i18n/translit';

const LETTERS: Record<string, PermAction> = { c: 'create', r: 'read', u: 'update', d: 'delete' };

/** Out-of-the-box grants of a role, from the registry's defaults (the same rule as the server's defaultGrants). */
export function defaultGrantsOf(role: Role, defs: readonly PermissionDef[]): Grants {
  const out: Record<string, PermAction[]> = {};
  for (const def of defs) {
    const letters = def.defaults[role] ?? '';
    out[def.key] = [...letters].map((ch) => LETTERS[ch]).filter((a): a is PermAction => a !== undefined && def.actions.includes(a));
  }
  return out;
}

export const sameActions = (a: readonly PermAction[] | undefined, b: readonly PermAction[] | undefined): boolean => [...(a ?? [])].sort().join() === [...(b ?? [])].sort().join();

/** Keys whose grants differ between two grids. */
export function differingKeys(a: Grants, b: Grants, defs: readonly PermissionDef[]): string[] {
  return defs.filter((d) => !sameActions(a[d.key], b[d.key])).map((d) => d.key);
}

/** Only the keys that differ from `base`; a key added later therefore keeps following the defaults. */
export function diffGrants(grants: Grants, base: Grants, defs: readonly PermissionDef[]): Grants {
  const out: Record<string, readonly PermAction[]> = {};
  for (const key of differingKeys(grants, base, defs)) out[key] = grants[key] ?? [];
  return out;
}

/** A registry label in the current interface language (Uzbek in Cyrillic is derived from the Uzbek text). */
export function permLabel(label: PermLabel, language: Language): string {
  if (language === 'uzc') return toCyrillic(label.uz);
  return label[language];
}

export function withAction(grants: Grants, key: string, action: PermAction, on: boolean): Grants {
  const current = grants[key] ?? [];
  const next = on ? (current.includes(action) ? current : [...current, action]) : current.filter((a) => a !== action);
  return { ...grants, [key]: next };
}
