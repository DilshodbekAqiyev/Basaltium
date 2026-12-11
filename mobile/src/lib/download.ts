// Excel exports on the phone: the file is downloaded into the cache with the session token, then handed to the system
// share sheet (save to Files / Drive, send in Telegram, open in Excel). Same signature as the web client's download.ts.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { ApiError, authHeaders, buildUrl, notifyUnauthorized } from './api';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Fetches a file from the API with the session token and offers it to the user; 401 ends the session like any API call. */
export async function downloadFile(path: string, fileName: string): Promise<void> {
  if (Platform.OS === 'web') {
    const response = await fetch(buildUrl(path), { headers: authHeaders() });
    if (!response.ok) throw new ApiError(`Faylni yuklab bo'lmadi (${response.status})`, response.status, 'EXPORT', undefined, 'err.exportFailed', { status: response.status });
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }

  const safeName = fileName.replace(/[\\/:*?"<>|]+/g, '_');
  const destination = new File(Paths.cache, safeName);
  try {
    await File.downloadFileAsync(buildUrl(path), destination, { headers: authHeaders(), idempotent: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    if (/\b401\b/.test(message)) {
      notifyUnauthorized();
      throw new ApiError('Tizimga kiring', 401, 'UNAUTHENTICATED', undefined, 'err.signIn');
    }
    throw new ApiError(`Faylni yuklab bo'lmadi`, 0, 'EXPORT', undefined, 'err.exportFailed', { status: 0 });
  }
  if (!(await Sharing.isAvailableAsync())) return;
  await Sharing.shareAsync(destination.uri, { mimeType: XLSX_TYPE, dialogTitle: safeName, UTI: 'org.openxmlformats.spreadsheetml.sheet' });
}
