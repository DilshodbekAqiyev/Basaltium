import { ApiError, buildUrl, isEnvelope, notifyUnauthorized } from './api';

/** The failure of a refused download: the server's own error when it sent one, otherwise a generic one. */
async function exportError(response: Response): Promise<ApiError> {
  const generic = new ApiError(`Faylni yuklab bo'lmadi (${response.status})`, response.status, 'EXPORT', undefined, 'err.exportFailed', {
    status: response.status,
  });
  try {
    const payload: unknown = await response.json();
    if (!isEnvelope(payload) || payload.success) return generic;
    const { message, details, messageKey, params } = payload.error;
    return new ApiError(message, response.status, 'EXPORT', details, messageKey, params);
  } catch {
    return generic;
  }
}

/** Fetches a file from the API with the session cookie and saves it; 401 ends the session like any API call. */
export async function downloadFile(path: string, fileName: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path), { credentials: 'include' });
  } catch {
    throw new ApiError("Server bilan aloqa yo'q. Internetni tekshiring.", 0, 'NETWORK', undefined, 'err.network');
  }
  if (response.status === 401) {
    notifyUnauthorized();
    throw new ApiError('Tizimga kiring', 401, 'UNAUTHENTICATED', undefined, 'err.signIn');
  }
  if (!response.ok) throw await exportError(response);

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
