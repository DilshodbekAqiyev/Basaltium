// Fingerprint / face sign-in of this phone. The server hands the phone a random device secret once the person turned the
// feature on; the secret sits in the secure store and is used only after the phone's own biometric check passes. The
// administrator's switch and the permission grid decide on the server whether it may be used at all (routes/auth.ts).
import * as LocalAuthentication from 'expo-local-authentication';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';
import { forgetSession, meKey } from '@/features/auth/api';
import { api, ApiError } from '@/lib/api';
import { getItem, removeItem, setItem } from '@/lib/storage';
import type { UserDto } from '@/lib/types';

const DEVICE_KEY = 'basaltium.biometricDevice';

export interface BiometricStatus {
  /** The administrator's global switch. */
  enabled: boolean;
  /** This person may use it (switch on and the permission grid allows). */
  allowed: boolean;
  devices: number;
}

export const biometricKey = ['auth', 'biometric'] as const;

/** The phone has a fingerprint / face sensor with something enrolled in the system settings. */
export async function biometricSupported(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

async function confirmPerson(prompt: string): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, disableDeviceFallback: false });
  return result.success;
}

export function useBiometricSupported() {
  return useQuery({ queryKey: [...biometricKey, 'supported'], queryFn: biometricSupported, staleTime: Infinity });
}

/** Whether this phone holds a device secret: the sign-in screen offers the fingerprint button only then. */
export function useBiometricEnrolled() {
  return useQuery({ queryKey: [...biometricKey, 'enrolled'], queryFn: async () => (await getItem(DEVICE_KEY)) !== null, staleTime: 0 });
}

export function useBiometricStatus() {
  return useQuery({ queryKey: [...biometricKey, 'status'], queryFn: ({ signal }) => api.get<BiometricStatus>('/auth/biometric', undefined, signal) });
}

/** Turns biometric sign-in on (after one biometric check) or off for this phone. */
export function useSetBiometric(prompt: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) => {
      if (on) {
        if (!(await confirmPerson(prompt))) throw new ApiError('Cancelled', 0, 'CANCELLED', undefined, 'bio.failed');
        const { deviceToken } = await api.post<{ deviceToken: string }>('/auth/biometric/enroll', { label: Platform.OS });
        await setItem(DEVICE_KEY, deviceToken);
        return;
      }
      const deviceToken = await getItem(DEVICE_KEY);
      await removeItem(DEVICE_KEY);
      if (deviceToken) await api.post('/auth/biometric/revoke', { deviceToken }).catch(() => undefined);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: biometricKey }),
  });
}

/** Signs in with the stored device secret once the phone's biometric check passes. */
export function useBiometricLogin(prompt: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const deviceToken = await getItem(DEVICE_KEY);
      if (!deviceToken) throw new ApiError('No device', 0, 'NO_DEVICE', undefined, 'bio.failed');
      if (!(await confirmPerson(prompt))) throw new ApiError('Cancelled', 0, 'CANCELLED', undefined, 'bio.failed');
      try {
        return await api.post<{ user: UserDto }>('/auth/biometric/login', { deviceToken });
      } catch (error) {
        // The server no longer knows this secret (new password, switched off): forget it so the button goes away.
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) await removeItem(DEVICE_KEY);
        throw error;
      }
    },
    onSuccess: ({ user }) => {
      forgetSession(qc);
      qc.setQueryData(meKey, user);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: [...biometricKey, 'enrolled'] }),
  });
}
