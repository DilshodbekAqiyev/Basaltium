// Label tables that stay constants for the callers (`ROLE_LABELS[role]`, `MONTH_NAMES[i]`) but look the text up at
// read time, so they follow the current language without every caller turning into a hook.
import { translateKey } from './store';

/** { superadmin: 'Superadmin', ... } built from `role.superadmin`, `role.brigadier`, ... */
export function labelMap<K extends string>(prefix: string, keys: readonly K[]): Record<K, string> {
  const map = {} as Record<K, string>;
  for (const key of keys) {
    Object.defineProperty(map, key, { enumerable: true, get: () => translateKey(`${prefix}.${key}`) });
  }
  return map;
}

/** ['Yanvar', ..., 'Dekabr'] built from `month.1` ... `month.12`; indexing, map and iteration all read the live text. */
export function labelList(prefix: string, count: number): readonly string[] {
  const keys = Array.from({ length: count }, (_, index) => `${prefix}.${index + 1}`);
  return new Proxy(keys, {
    get(target, property) {
      const live = target.map((key) => translateKey(key));
      return Reflect.get(live, property, live);
    },
  });
}
