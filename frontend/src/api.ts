import type {
  ApiResponse,
  DashboardStats,
  DownloadTask,
  PlaylistInfo,
  Settings,
  SystemInfo,
  VideoInfo,
  VideoFormat,
  VideoQuality,
} from './types';

const BASE = '/api';

const TOKEN_KEY = 'vdm:token';

/** Access token (optional; enable server-side with AUTH_TOKEN). */
export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/** Pick up ?token= from the URL once and persist it (e.g. http://host:4000/?token=xxx). */
export function adoptTokenFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    const t = url.searchParams.get('token');
    if (t) {
      setAuthToken(t);
      url.searchParams.delete('token');
      window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
    }
  } catch {
    /* ignore */
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as ApiResponse<T>;
  if (!json.ok) {
    const err = new Error(json.error?.message ?? 'Request failed');
    (err as any).code = json.error?.code;
    throw err;
  }
  return json.data as T;
}

export const api = {
  parse: (url: string) => request<VideoInfo>('POST', '/parse', { url }),
  detect: (url: string) =>
    request<{ platform: string; id: string; valid: boolean; platformName: string }>(
      'POST',
      '/detect',
      { url }
    ),

  listTasks: (
    params: { status?: string; platform?: string; search?: string; limit?: number; offset?: number; orderBy?: string } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.platform) qs.set('platform', params.platform);
    if (params.search) qs.set('search', params.search);
    if (params.orderBy) qs.set('orderBy', params.orderBy);
    if (params.limit != null) qs.set('limit', String(params.limit));
    if (params.offset != null) qs.set('offset', String(params.offset));
    const q = qs.toString();
    return request<{ items: DownloadTask[]; total: number }>(
      'GET',
      `/tasks${q ? '?' + q : ''}`
    );
  },
  bulkDelete: (opts: { ids?: string[]; status?: string; deleteFile?: boolean }) =>
    request<{ deleted: number; total: number }>('POST', '/tasks/bulk-delete', opts),

  exportUrl: (
    format: 'csv' | 'json',
    filters: { status?: string; platform?: string; search?: string } = {}
  ) => {
    const qs = new URLSearchParams({ format });
    if (filters.status) qs.set('status', filters.status);
    if (filters.platform) qs.set('platform', filters.platform);
    if (filters.search) qs.set('search', filters.search);
    const token = getAuthToken();
    if (token) qs.set('token', token);
    return `${BASE}/tasks/export?${qs.toString()}`;
  },

  getTask: (id: string) => request<DownloadTask>('GET', `/tasks/${id}`),
  createTask: (url: string, quality: VideoQuality, format: VideoFormat) =>
    request<DownloadTask>('POST', '/tasks', { url, quality, format }),
  pause: (id: string) => request<DownloadTask>('POST', `/tasks/${id}/pause`),
  resume: (id: string) => request<DownloadTask>('POST', `/tasks/${id}/resume`),
  cancel: (id: string) => request<DownloadTask>('POST', `/tasks/${id}/cancel`),
  retry: (id: string) => request<DownloadTask>('POST', `/tasks/${id}/retry`),
  remove: (id: string, deleteFile = false) =>
    request<{ removed: true }>(
      'DELETE',
      `/tasks/${id}${deleteFile ? '?deleteFile=true' : ''}`
    ),

  openFolder: (id: string) =>
    request<{ path: string; dir: string; opened: boolean; error?: string }>(
      'POST',
      `/tasks/${id}/open-folder`
    ),

  getSettings: () => request<Settings>('GET', '/settings'),
  updateSettings: (patch: Partial<Settings>) =>
    request<Settings>('PUT', '/settings', patch),

  parsePlaylist: (url: string) =>
    request<PlaylistInfo>('POST', '/playlist', { url }),

  getDashboard: (days = 30) => request<DashboardStats>('GET', `/dashboard?days=${days}`),
  getSystem: () => request<SystemInfo>('GET', '/system'),

  getYtdlpVersion: () =>
    request<{ version: string }>('GET', '/system/yt-dlp'),
  pickDirectory: () =>
    request<{ path: string | null }>('POST', '/system/pick-directory'),
  updateYtdlp: () =>
    request<{
      previous: string | null;
      current: string | null;
      updated: boolean;
      method: string;
      log: string;
    }>('POST', '/system/yt-dlp/update'),
};

/**
 * Same-origin proxied URL for a remote thumbnail (backend fetches overseas
 * image CDNs on behalf of the browser, with disk caching).
 */
export function thumbUrl(remote?: string | null): string {
  if (!remote) return '';
  // img tags cannot send Authorization headers, so pass the token as query
  const token = getAuthToken();
  const sep = token ? `&token=${encodeURIComponent(token)}` : '';
  return `${BASE}/thumb?url=${encodeURIComponent(remote)}${sep}`;
}

/**
 * Open a Server-Sent Events stream for live updates.
 */
export function openEventStream(
  onTask: (task: DownloadTask) => void
): () => void {
  const token = getAuthToken();
  // EventSource cannot send headers; token travels as query param
  const es = new EventSource(token ? `${BASE}/events?token=${encodeURIComponent(token)}` : `${BASE}/events`);

  const handler = (e: MessageEvent) => {
    try {
      const data = JSON.parse(e.data) as DownloadTask;
      onTask(data);
    } catch {
      /* ignore */
    }
  };
  es.addEventListener('task:update', handler as EventListener);
  es.addEventListener('task:progress', handler as EventListener);
  es.onerror = () => {
    /* let EventSource auto-reconnect */
  };

  return () => es.close();
}