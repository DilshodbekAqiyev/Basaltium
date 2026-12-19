// Small key-value storage: the OS secure store on the phone, localStorage in the browser preview.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** The secure store can stall on some phones; a read that never answers must not keep the app on its spinner. */
const STORE_TIMEOUT_MS = 4000;

function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), STORE_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

export async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return withTimeout(SecureStore.getItemAsync(key), null);
}

export async function setItem(key: string, value: string): Promise<void> {
  // Storage can be unavailable: the value then lasts for this run only.
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Nothing to do.
    }
    return;
  }
  // iOS: readable only while the phone is unlocked and never copied to another device through a backup.
  await withTimeout(SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }), undefined);
}

export async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing to remove.
    }
    return;
  }
  await withTimeout(SecureStore.deleteItemAsync(key), undefined);
}
