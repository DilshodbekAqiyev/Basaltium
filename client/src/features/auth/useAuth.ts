import type { UserDto } from '@/lib/types';
import { useMe } from './api';

export interface AuthState {
  user: UserDto;
  isSuperadmin: boolean;
}

/** Only valid inside protected routes, where the guard guarantees a user. */
export function useAuth(): AuthState {
  const { data } = useMe();
  if (!data) throw new Error('useAuth must be used inside a protected route');
  return { user: data, isSuperadmin: data.role === 'superadmin' };
}
