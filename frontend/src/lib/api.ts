const TOKEN_KEY = 'verifiedlog_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export interface UploadedAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
}

export type UploadContextType = 'MILESTONE' | 'CHAT_DIRECT' | 'CHAT_TEAM' | 'DISPUTE';

export const MAX_UPLOAD_FILES = 5;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function validateUploadSelection(files: File[]): { files: File[]; error: string | null } {
  if (files.length === 0) return { files: [], error: null };
  if (files.length > MAX_UPLOAD_FILES) {
    return {
      files: [],
      error: `You can attach up to ${MAX_UPLOAD_FILES} files at once (${files.length} selected).`,
    };
  }
  const oversized = files.find((f) => f.size > MAX_UPLOAD_BYTES);
  if (oversized) {
    return {
      files: [],
      error: `"${oversized.name}" exceeds the 10 MB per-file limit.`,
    };
  }
  return { files, error: null };
}

export async function fetchProtectedImageBlobUrl(apiPathOrFullApiUrl: string): Promise<string> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const targetUrl = apiPathOrFullApiUrl.startsWith('/api/')
    ? apiPathOrFullApiUrl
    : `/api${apiPathOrFullApiUrl}`;
  const response = await fetch(targetUrl, { headers });
  if (!response.ok) {
    throw new Error('Failed to load image preview');
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export function toAuthenticatedFileUrl(url: string): string {
  const token = getStoredToken();
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

export async function uploadContextFiles(
  contextType: UploadContextType,
  contextId: string,
  files: File[],
): Promise<UploadedAttachment[]> {
  if (files.length === 0) return [];
  const token = getStoredToken();
  const formData = new FormData();
  formData.append('contextType', contextType);
  formData.append('contextId', contextId);
  for (const file of files) {
    formData.append('files', file);
  }

  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: formData,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(payload.error ?? 'Upload failed', response.status, payload.details);
  }
  return Array.isArray(payload.files) ? (payload.files as UploadedAttachment[]) : [];
}

export async function downloadProtectedFile(
  apiPathOrFullApiUrl: string,
  fallbackFilename: string,
): Promise<void> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const targetUrl = apiPathOrFullApiUrl.startsWith('/api/')
    ? apiPathOrFullApiUrl
    : `/api${apiPathOrFullApiUrl}`;

  const response = await fetch(targetUrl, { headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(payload.error ?? 'Download failed', response.status);
  }

  const blob = await response.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export function toSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  details?: Record<string, string[]>;

  constructor(message: string, status: number, details?: Record<string, string[]>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      payload.error ?? 'Request failed',
      response.status,
      payload.details,
    );
  }

  return payload as T;
}
