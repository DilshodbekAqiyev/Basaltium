import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/useAuth';
import { useCurrentShift } from '@/hooks/useReference';
import { MAX_BRIGADE_NUMBER, type BrigadeNumber, type Shift } from '@/lib/types';
import type { ShiftRef } from './api';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Any brigade number; one that is not configured gets a clear error from the server. */
function parseBrigade(raw: string | null): BrigadeNumber | null {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_BRIGADE_NUMBER ? n : null;
}

/**
 * The selected shift lives in the URL (?date&shift&brigade) so history links and reloads work.
 * Missing parts fall back to the current shift; a brigadier is always pinned to their own brigade.
 */
export function useShiftParams(): { ref: ShiftRef | null; setRef: (next: ShiftRef) => void; isLoading: boolean } {
  const [params, setParams] = useSearchParams();
  const { user, isSuperadmin } = useAuth();
  const current = useCurrentShift();

  const dateParam = params.get('date');
  const shiftParam = params.get('shift');
  const date = dateParam && DATE_RE.test(dateParam) ? dateParam : current.data?.date;
  const shift: Shift | undefined = shiftParam === 'day' || shiftParam === 'night' ? shiftParam : current.data?.shift;
  const brigade: BrigadeNumber | null = isSuperadmin
    ? (parseBrigade(params.get('brigade')) ?? current.data?.brigade ?? 1)
    : user.brigade;

  const ref = date && shift && brigade ? { date, shift, brigade } : null;
  const brigadeParam = params.get('brigade');
  const isUrlIncomplete = !dateParam || !shiftParam || (isSuperadmin && !brigadeParam);

  // Pin the resolved current shift into the URL once, so the open form does not jump to the next
  // shift when the server's "current shift" rolls over at 08:00 / 20:00.
  useEffect(() => {
    if (!isUrlIncomplete || !date || !shift || !brigade) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('date', date);
        next.set('shift', shift);
        if (isSuperadmin) next.set('brigade', String(brigade));
        return next;
      },
      { replace: true },
    );
  }, [isUrlIncomplete, date, shift, brigade, isSuperadmin, setParams]);

  const setRef = (next: ShiftRef) => {
    const search = new URLSearchParams({ date: next.date, shift: next.shift });
    if (isSuperadmin) search.set('brigade', String(next.brigade));
    setParams(search);
  };

  return { ref, setRef, isLoading: !ref && current.isLoading };
}
