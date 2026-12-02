import { ApiError, buildUrl, isEnvelope, notifyUnauthorized } from './api';

async function exportErrorMessage(response: Response): Promise<string> {
  const fallback = `Faylni yuklab bo'lmadi (${response.status})`;
  try {
    const payload: unknown = await response.json();
    return isEnvelope(payload) && !payload.success ? payload.error.message : fallback;
  } catch {
    return fallback;
  }
}

/** Fetches a file from the API with the session cookie and saves it; 401 ends the session like any API call. */
export async function downloadFile(path: string, fileName: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path), { credentials: 'include' });
  } catch {
    throw new ApiError("Server bilan aloqa yo'q. Internetni tekshiring.", 0, 'NETWORK');
  }
  if (response.status === 401) {
    notifyUnauthorized();
    throw new ApiError('Tizimga kiring', 401, 'UNAUTHENTICATED');
  }
  if (!response.ok) throw new ApiError(await exportErrorMessage(response), response.status, 'EXPORT');

  const url = URL.createObjectURL(await response.blob());
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    // Revoke after the click has been dispatched; the download keeps its own reference.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
