import { useState } from 'react';
import { isFormDirty, toFormValues, type QtyFormValues } from '@/lib/qtyForm';
import type { QtyMap } from '@/lib/types';

export interface QtyGroup<T> {
  ids: readonly string[];
  pick: (source: T) => QtyMap | undefined;
  /** Default true: a typed 0 counts as empty. Pass false where 0 is meaningful (overrides). */
  zeroIsEmpty?: boolean;
}

type Values<K extends string> = Record<K, QtyFormValues>;

function initValues<T, K extends string>(source: T, groups: Record<K, QtyGroup<T>>): Values<K> {
  const entries = (Object.keys(groups) as K[]).map((key) => [key, toFormValues(groups[key].pick(source), groups[key].ids)]);
  return Object.fromEntries(entries) as Values<K>;
}

function differs<T, K extends string>(source: T, values: Values<K>, groups: Record<K, QtyGroup<T>>): boolean {
  return (Object.keys(groups) as K[]).some((key) => {
    const group = groups[key];
    return isFormDirty(values[key], group.pick(source), group.ids, group.zeroIsEmpty ?? true);
  });
}

export interface ServerForm<T, K extends string> {
  values: Values<K>;
  setValue: (group: K, id: string, value: string) => void;
  /** Values differ from the server copy the form was built from. */
  isDirty: boolean;
  /** Newer server data arrived while the user had unsaved edits; the form kept the edits. */
  hasRemoteChange: boolean;
  /** Discard local edits and load `source` (defaults to the latest server copy). */
  reset: (source?: T) => void;
}

/**
 * Editable quantity groups backed by a server document.
 * When fresh server data arrives it is adopted silently unless the user has unsaved edits
 * that conflict with it; then the edits are kept and `hasRemoteChange` is raised instead.
 */
export function useServerForm<T, K extends string>(server: T, groups: Record<K, QtyGroup<T>>): ServerForm<T, K> {
  const [base, setBase] = useState(server);
  const [values, setValues] = useState(() => initValues(server, groups));

  if (server !== base) {
    const dirtyAgainstBase = differs(base, values, groups);
    if (!dirtyAgainstBase) {
      setBase(server);
      setValues(initValues(server, groups));
    } else if (!differs(server, values, groups)) {
      // The edits already match the new server copy (e.g. our own save came back).
      setBase(server);
    }
  }

  return {
    values,
    setValue: (group, id, value) => setValues((prev) => ({ ...prev, [group]: { ...prev[group], [id]: value } })),
    isDirty: differs(base, values, groups),
    hasRemoteChange: server !== base,
    reset: (source = server) => {
      setBase(source);
      setValues(initValues(source, groups));
    },
  };
}
