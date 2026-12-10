export type Platform =
  | 'youtube'
  | 'bilibili'
  | 'vimeo'
  | 'x'
  | 'tiktok'
  | 'instagram'
  | 'unknown';

export type TaskStatus =
  | 'waiting'
  | 'parsing'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type VideoFormat = 'mp4' | 'webm' | 'mkv' | 'mp3' | 'm4a';
export type VideoQuality =
  | 'best'
  | '2160p'
  | '1440p'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | '240p'
  | 'audio';

export interface VideoFormatOption {
  quality: VideoQuality;
  format: VideoFormat;
  container: string;
  filesize?: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

export interface VideoInfo {
  url: string;
  platform: Platform;
  id: string;
  title: string;
  uploader: string;
  duration: number;
  thumbnail: string;
  description?: string;
  formats: VideoFormatOption[];
}

export interface DownloadTask {
  id: string;
  url: string;
  platform: Platform;
  title: string;
  uploader?: string;
  thumbnail?: string;
  duration?: number;
  quality: VideoQuality;
  format: VideoFormat;
  status: TaskStatus;
  progress: number;
  speed: number;
  downloadedBytes: number;
  totalBytes: number;
  eta: number;
  filePath?: string;
  errorMessage?: string;
  retryCount?: number;
  errorCode?: string;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
}

export interface DashboardStats {
  todayTasks: number;
  todayCompleted: number;
  todayDownloading: number;
  todayFailed: number;
  totalDownloaded: number;
  totalTasks: number;
  successRate: number;
  platformCounts: Record<Platform, number>;
  recentTasks: DownloadTask[];
  dailyDownloads: { date: string; count: number; bytes: number }[];
}

export interface PlaylistEntry {
  id: string;
  title: string;
  url: string;
  duration?: number;
}

export interface PlaylistInfo {
  title: string;
  platform: Platform;
  entries: PlaylistEntry[];
}

export interface Settings {
  defaultQuality: VideoQuality;
  defaultFormat: VideoFormat;
  maxConcurrent: number;
  defaultDownloadDir: string;
  maxDownloadSpeed: number;
  requestTimeout: number;
  retryAttempts: number;
  theme: 'light' | 'dark' | 'system';
  proxyUrl: string;
  notifyWebhook: string;
  notifyDesktop: 'on' | '';
  filenameTemplate: string;
}

export interface SystemInfo {
  appVersion: string;
  platform: string;
  arch: string;
  cpus: number;
  cpuModel: string;
  totalMem: number;
  freeMem: number;
  nodeVersion: string;
  uptime: number;
  diskFree: number;
  diskTotal: number;
  cwd: string;
  downloadDir: string;
}

export interface ApiResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}