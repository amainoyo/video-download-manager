/**
 * Common types used across the application
 */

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
export type VideoQuality = 'best' | '2160p' | '1440p' | '1080p' | '720p' | '480p' | '360p' | '240p' | 'audio';

export interface VideoInfo {
  url: string;
  platform: Platform;
  id: string;
  title: string;
  uploader: string;
  duration: number; // seconds
  thumbnail: string;
  description?: string;
  formats: VideoFormatOption[];
}

export interface VideoFormatOption {
  quality: VideoQuality;
  format: VideoFormat;
  container: string;
  filesize?: number;
  hasVideo: boolean;
  hasAudio: boolean;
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
  progress: number; // 0-100
  speed: number; // bytes/sec
  downloadedBytes: number;
  totalBytes: number;
  eta: number; // seconds
  filePath?: string;
  errorMessage?: string;
  errorCode?: string;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  retryCount?: number;
}

export interface DashboardStats {
  todayTasks: number;
  todayCompleted: number;
  todayDownloading: number;
  todayFailed: number;
  totalDownloaded: number; // bytes
  totalTasks: number;
  successRate: number; // 0-100
  platformCounts: Record<Platform, number>;
  recentTasks: DownloadTask[];
  dailyDownloads: DailyDownload[];
}

export interface DailyDownload {
  date: string; // YYYY-MM-DD
  count: number;
  bytes: number;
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
  /** Network proxy for yt-dlp (http/https/socks4/socks5 URLs); empty = no proxy */
  proxyUrl: string;
  /** Webhook URL POSTed on task completed/failed (ntfy.sh etc.); empty = off */
  notifyWebhook: string;
  /** 'on' enables desktop notifications in supported browsers */
  notifyDesktop: 'on' | '';
  /** yt-dlp output filename template, e.g. "%(title)s [%(id)s].%(ext)s" */
  filenameTemplate: string;
}

export interface ApiResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}