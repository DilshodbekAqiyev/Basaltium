// Phone push notifications for the administrator. The phone asks for permission, gets an Expo push token and tells the
// server; the server pushes every notification it makes to it. Optional by design: a build without Firebase (FCM)
// credentials cannot get a token, and then the in-app bell and Telegram carry the notices as before.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

// A new channel id: Android never lets an app raise the importance of a channel it already created, and the first build
// made `default` without a sound, which Android shows silently with no pop-up.
const CHANNEL_ID = 'alerts';

if (Platform.OS !== 'web') {
  // A notice that arrives while the app is open is shown like any other.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

let registeredToken: string | null = null;

/** Asks for permission, gets the phone's push token and hands it to the server. Never throws. */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Basaltium',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        enableVibrate: true,
        vibrationPattern: [0, 250, 250, 250],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    const known = await Notifications.getPermissionsAsync();
    const permission = known.granted ? known : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.put('/notifications/push-token', { token: data });
    registeredToken = data;
  } catch {
    // No Firebase credentials in this build, or the user said no: the notices still arrive in the app and in Telegram.
  }
}

/** Signing out: this phone stops receiving the administrator's notices. Never throws. */
export async function unregisterFromPush(): Promise<void> {
  const token = registeredToken;
  if (!token) return;
  registeredToken = null;
  try {
    await api.delete(`/notifications/push-token?token=${encodeURIComponent(token)}`);
  } catch {
    // Offline at sign-out: the server forgets a token the first time Expo reports the phone unreachable.
  }
}
