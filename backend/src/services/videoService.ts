import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { detectPlatform } from './platformDetector';
import { getSetting } from './database';
import { VideoInfo, VideoFormatOption, VideoQuality, VideoFormat, Platform } from '../types';

/**
 * Find a usable yt-dlp binary.
 * Order: env YTDLP_PATH, system PATH, then local Python module.
 */
export function findYtdlpArgs(): { command: string; baseArgs: string[] } {
  const envPath = process.env.YTDLP_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return { command: envPath, baseArgs: [] };
  }
  return { command: 'yt-dlp', baseArgs: [] };
}

/** Generic short-lived command runner (stdout/stderr capture + timeout kill). */
function runCommand(
  command: string,
  args: string[],
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; code: number | null; error?: string }> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err: any) {
      resolve({ stdout: '', stderr: '', code: null, error: err.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          child.kill();
        } catch {}
        resolve({ stdout, stderr, code: null, error: 'timeout' });
      }
    }, timeoutMs);
    child.stdout?.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
    child.stderr?.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
    child.on('error', (err: any) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout, stderr, code: null, error: err.message });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout, stderr, code });
      }
    });
  });
}

/** Current installed yt-dlp version, e.g. "2026.10.26"; null if unavailable. */
export async function getYtdlpVersion(): Promise<string | null> {
  const primary = findYtdlpArgs();
  let r = await runCommand(primary.command, [...primary.baseArgs, '--version'], 15000);
  if (r.error === 'ENOENT' && primary.command === 'yt-dlp') {
    r = await runCommand(process.env.PYTHON_PATH || 'python', ['-m', 'yt_dlp', '--version'], 15000);
  }
  const v = (r.stdout || '').trim().split(/\r?\n/).pop();
  return v && /^\d{4}\.\d{1,2}\.\d{1,2}/.test(v) ? v : null;
}

export interface YtdlpUpdateResult {
  previous: string | null;
  current: string | null;
  updated: boolean;
  method: 'yt-dlp -U' | 'pip' | 'none';
  log: string;
}

/**
 * One-click yt-dlp upgrade.
 * Strategy: try official `yt-dlp -U` (works for standalone binaries); when it
 * reports self-update is unsupported (pip installs, permission issues), fall
 * back to `python -m pip install -U yt-dlp`.
 */
export async function updateYtdlp(): Promise<YtdlpUpdateResult> {
  const previous = await getYtdlpVersion();
  const primary = findYtdlpArgs();

  // 1) official self-update
  const r1 = await runCommand(primary.command, [...primary.baseArgs, '-U'], 90000);
  const r1Out = `${r1.stdout}\n${r1.stderr}`;
  const selfUpdateUnsupported =
    r1.error != null ||
    r1.code !== 0 ||
    /not able to update itself|update is not supported|pip|Permission denied|error/i.test(r1Out);

  let method: YtdlpUpdateResult['method'] = 'yt-dlp -U';
  let log = r1Out;

  if (selfUpdateUnsupported) {
    // 2) pip fallback
    const py = process.env.PYTHON_PATH || 'python';
    const r2 = await runCommand(py, ['-m', 'pip', 'install', '-U', 'yt-dlp'], 300000);
    log = (r1Out + '\n--- pip install -U yt-dlp ---\n' + r2.stdout + '\n' + r2.stderr).slice(-2000);
    if (r2.error != null || r2.code !== 0) {
      throw new Error(`升级失败：${r2.error || r2.stderr || '未知错误'}`.slice(0, 400));
    }
    method = 'pip';
  }

  const current = await getYtdlpVersion();
  return {
    previous,
    current,
    updated: !!current && current !== previous,
    method,
    log,
  };
}

// One native folder picker at a time (avoid stacking dialogs on double-click)
let pickingActive = false;

/**
 * Open the OS-native folder picker on the machine running the backend
 * (intended for the self-hosted local deployment scenario).
 * Returns the chosen absolute path, or null when the user cancels.
 */
export async function pickDirectory(): Promise<string | null> {
  if (pickingActive) {
    throw new Error('已有目录选择框打开，请先完成或取消');
  }
  const platform = os.platform();
  let command: string;
  let args: string[];
  if (platform === 'win32') {
    const ps =
      "Add-Type -AssemblyName System.Windows.Forms;" +
      "[System.Windows.Forms.Application]::EnableVisualStyles();" +
      "$b = New-Object System.Windows.Forms.FolderBrowserDialog;" +
      "$b.Description = '选择下载保存目录';" +
      "$b.ShowNewFolderButton = $true;" +
      "if ($b.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $b.SelectedPath }";
    command = 'powershell.exe';
    args = ['-STA', '-NoProfile', '-Command', ps];
  } else if (platform === 'darwin') {
    command = 'osascript';
    args = ['-e', 'POSIX path of (choose folder with prompt "选择下载保存目录")'];
  } else {
    command = 'zenity';
    args = ['--file-selection', '--directory', '--title=选择下载保存目录'];
  }
  pickingActive = true;
  try {
    const r = await runCommand(command, args, 180000);
    if (r.error === 'ENOENT') {
      throw new Error(
        platform === 'linux'
          ? '未找到 zenity（桌面环境组件），请手动输入路径'
          : `无法启动目录选择器：${r.error}`
      );
    }
    const picked = (r.stdout || '').trim();
    if (!picked) return null; // user cancelled
    // osascript appends a trailing slash on directories
    return platform === 'darwin' ? picked.replace(/\/$/, '') : picked;
  } finally {
    pickingActive = false;
  }
}

function runYtdlpOnce(
  command: string,
  baseArgs: string[],
  args: string[],
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, [...baseArgs, ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      reject(err);
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          child.kill();
        } catch {}
        reject(new Error('yt-dlp process timed out'));
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve({ stdout, stderr, code });
      }
    });
  });
}

async function runYtdlp(
  args: string[],
  timeoutMs = 60000
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  const primary = findYtdlpArgs();
  try {
    return await runYtdlpOnce(primary.command, primary.baseArgs, args, timeoutMs);
  } catch (err: any) {
    // Command not found → fall back to the python module form
    if (err?.code === 'ENOENT' && primary.command === 'yt-dlp') {
      const py = process.env.PYTHON_PATH || 'python';
      return await runYtdlpOnce(py, ['-m', 'yt_dlp'], args, timeoutMs);
    }
    throw err;
  }
}

/**
 * Maps a yt-dlp height label to our quality enum.
 */
function mapQuality(height: number | undefined, hasVideo: boolean, hasAudio: boolean): VideoQuality {
  if (!hasVideo && hasAudio) return 'audio';
  if (!height) return 'best';
  if (height >= 2160) return '2160p';
  if (height >= 1440) return '1440p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  return '240p';
}

function normalizeFormat(ext: string): VideoFormat {
  const e = ext.toLowerCase();
  if (e === 'mp4' || e === 'm4a' || e === 'mp3' || e === 'webm' || e === 'mkv') {
    return e as VideoFormat;
  }
  return 'mp4';
}

export class VideoServiceError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
    this.name = 'VideoServiceError';
  }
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

/**
 * List playlist/creator videos quickly (--flat-playlist) so the user can
 * multi-select and batch-enqueue them.
 */
export async function fetchPlaylistInfo(url: string): Promise<PlaylistInfo> {
  const detection = detectPlatform(url);
  if (!detection.valid) {
    throw new VideoServiceError(
      'URL 不合法或当前平台暂不支持。',
      'UNSUPPORTED_PLATFORM'
    );
  }

  if (process.env.SIMULATE_PARSE === '1') {
    const base = url.split('?')[0];
    return {
      title: `示例歌单 - ${detection.platform}`,
      platform: detection.platform,
      entries: Array.from({ length: 5 }, (_, i) => ({
        id: `sim${i + 1}`,
        title: `示例歌单曲目 ${i + 1}`,
        url: `${base}?v=sim${i + 1}`,
        duration: 120 + i * 30,
      })),
    };
  }

  try {
    const configured = Number(getSetting('requestTimeout')) || 30000;
    const timeoutMs = Math.min(Math.max(configured * 2, 60000), 180000);
    const proxy = (getSetting('proxyUrl') || '').trim();
    const result = await runYtdlp(
      [
        '--flat-playlist',
        '--dump-single-json',
        '--no-download',
        '--no-warnings',
        '--skip-download',
        '--socket-timeout',
        String(Math.max(10, Math.floor(timeoutMs / 1000 / 3))),
        ...(proxy ? ['--proxy', proxy] : []),
        url,
      ],
      timeoutMs
    );
    if (result.code !== 0) {
      const tail = (result.stderr || '').slice(-300);
      throw new VideoServiceError(
        `解析歌单失败（退出码 ${result.code}）：${tail || '请检查链接是否为歌单/合集页面'}`,
        'PARSE_FAILED'
      );
    }
    const j = JSON.parse(result.stdout) as {
      title?: string;
      entries?: { id?: string; title?: string; url?: string; webpage_url?: string; duration?: number }[];
    };
    const entries: PlaylistEntry[] = (j.entries ?? [])
      .slice(0, 500)
      .map((e) => ({
        id: String(e.id ?? e.url ?? e.webpage_url ?? ''),
        title: e.title ?? String(e.id ?? '未命名'),
        url: e.url ?? e.webpage_url ?? '',
        duration: e.duration,
      }))
      .filter((e) => e.id && /^https?:\/\//i.test(e.url));
    if (!entries.length) {
      throw new VideoServiceError(
        '该链接没有解析到歌单条目（可能是单个视频链接，请用普通解析）。',
        'PARSE_FAILED'
      );
    }
    return { title: j.title ?? '歌单', platform: detection.platform, entries };
  } catch (err) {
    if (err instanceof VideoServiceError) throw err;
    const msg = (err as Error)?.message || String(err);
    throw new VideoServiceError(`解析歌单失败: ${msg}`, 'PARSE_FAILED');
  }
}

export async function fetchVideoInfo(url: string): Promise<VideoInfo> {
  const detection = detectPlatform(url);
  if (!detection.valid) {
    throw new VideoServiceError(
      'URL 不合法或当前平台暂不支持。请粘贴公开视频链接（YouTube/Bilibili/Vimeo/X/TikTok/Instagram）。',
      'UNSUPPORTED_PLATFORM'
    );
  }

  // SIMULATE_PARSE for testing without real network
  if (process.env.SIMULATE_PARSE === '1') {
    const sampleTitles: Record<string, string> = {
      youtube: '示例 YouTube 视频 - 4K HDR 测试片段',
      bilibili: '示例 Bilibili 视频 - 热门投稿',
      vimeo: 'Sample Vimeo Video - Creative Showcase',
      x: 'Sample Tweet Video',
      tiktok: 'Sample TikTok - Trending Clip',
      instagram: 'Sample Instagram Reel',
      unknown: 'Untitled Video',
    };
    return {
      url,
      platform: detection.platform,
      id: detection.id,
      title: sampleTitles[detection.platform] ?? '示例视频',
      uploader: '示例作者',
      duration: 187,
      thumbnail: '',
      formats: [
        { quality: '2160p', format: 'mp4', container: 'mp4', filesize: 850 * 1024 * 1024, hasVideo: true, hasAudio: true },
        { quality: '1440p', format: 'mp4', container: 'mp4', filesize: 520 * 1024 * 1024, hasVideo: true, hasAudio: true },
        { quality: '1080p', format: 'mp4', container: 'mp4', filesize: 235 * 1024 * 1024, hasVideo: true, hasAudio: true },
        { quality: '720p', format: 'mp4', container: 'mp4', filesize: 130 * 1024 * 1024, hasVideo: true, hasAudio: true },
        { quality: '480p', format: 'mp4', container: 'mp4', filesize: 65 * 1024 * 1024, hasVideo: true, hasAudio: true },
        { quality: 'best', format: 'mp4', container: 'mp4', hasVideo: true, hasAudio: true },
      ],
    };
  }

  let result;
  try {
    const configured = Number(getSetting('requestTimeout')) || 30000;
    const timeoutMs = Math.min(Math.max(configured, 10000), 120000);
    const socketTimeout = String(Math.max(5, Math.floor(timeoutMs / 1000 / 2)));
    const proxy = (getSetting('proxyUrl') || '').trim();
    result = await runYtdlp(
      [
        '--dump-json',
        '--no-download',
        '--no-warnings',
        '--no-playlist',
        '--skip-download',
        '--socket-timeout',
        socketTimeout,
        ...(proxy ? ['--proxy', proxy] : []),
        url,
      ],
      timeoutMs
    );
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (/timed out|ETIMEDOUT|ENETUNREACH|ENOTFOUND/i.test(msg)) {
      throw new VideoServiceError(
        '无法连接视频平台服务器（网络超时或不可达），请检查网络或稍后重试。',
        'NETWORK_TIMEOUT'
      );
    }
    throw new VideoServiceError(
      `无法连接视频解析服务: ${msg}`,
      'YT_DLP_UNAVAILABLE'
    );
  }

  if (result.code !== 0) {
    const msg = (result.stderr || result.stdout || '').trim();
    if (/Sign in to confirm|confirm your age|age-restricted/i.test(msg)) {
      throw new VideoServiceError('该视频需要登录或年龄验证，无法下载。', 'AGE_RESTRICTED');
    }
    if (/Private video|Video unavailable|not available|This video is not available/i.test(msg)) {
      throw new VideoServiceError('视频不可访问（可能为私有、被删除或地区限制）。', 'VIDEO_UNAVAILABLE');
    }
    if (/HTTP Error 404|Video not found|404 Not Found/i.test(msg)) {
      throw new VideoServiceError('视频不存在或已被删除。', 'NOT_FOUND');
    }
    if (/HTTP Error 403|Forbidden/i.test(msg)) {
      throw new VideoServiceError('服务器拒绝访问（403），视频可能受区域或权限限制。', 'FORBIDDEN');
    }
    throw new VideoServiceError(`解析失败: ${msg.slice(0, 200) || '未知错误'}`, 'PARSE_FAILED');
  }

  let info: any;
  try {
    info = JSON.parse(result.stdout);
  } catch {
    throw new VideoServiceError('视频信息解析失败，返回数据格式无效。', 'PARSE_FAILED');
  }

  const formats: VideoFormatOption[] = [];
  const seen = new Set<string>();
  if (Array.isArray(info.formats)) {
    for (const f of info.formats) {
      if (!f.ext) continue;
      const hasVideo = !!f.height || !!f.vcodec && f.vcodec !== 'none';
      const hasAudio = !!f.acodec && f.acodec !== 'none';
      if (!hasVideo && !hasAudio) continue;
      const quality = mapQuality(f.height, hasVideo, hasAudio);
      const format = normalizeFormat(f.ext);
      const key = `${quality}-${format}`;
      if (seen.has(key)) continue;
      seen.add(key);

      formats.push({
        quality,
        format,
        container: f.ext,
        filesize: typeof f.filesize === 'number' && f.filesize > 0 ? f.filesize : undefined,
        hasVideo,
        hasAudio,
      });
    }
  }

  // Ensure at least one 'best' option exists
  if (formats.length === 0) {
    formats.push({
      quality: 'best',
      format: 'mp4',
      container: 'mp4',
      filesize: typeof info.filesize === 'number' ? info.filesize : undefined,
      hasVideo: true,
      hasAudio: true,
    });
  } else {
    formats.sort((a, b) => {
      const order: Record<VideoQuality, number> = {
        best: 9,
        '2160p': 8,
        '1440p': 7,
        '1080p': 6,
        '720p': 5,
        '480p': 4,
        '360p': 3,
        '240p': 2,
        audio: 1,
      };
      return order[b.quality] - order[a.quality];
    });
  }

  const thumbnail = info.thumbnail || (Array.isArray(info.thumbnails) && info.thumbnails.length
    ? info.thumbnails[info.thumbnails.length - 1].url
    : '');

  return {
    url,
    platform: detection.platform,
    id: detection.id,
    title: info.title || 'Untitled Video',
    uploader: info.uploader || info.channel || info.uploader_id || 'Unknown',
    duration: typeof info.duration === 'number' ? Math.round(info.duration) : 0,
    thumbnail,
    description: info.description,
    formats,
  };
}

/**
 * Build the yt-dlp format selector for a given quality + format.
 */
export function buildFormatSelector(quality: VideoQuality, format: VideoFormat): string {
  // height-based selection
  if (quality === 'audio') {
    return 'bestaudio';
  }
  if (quality === 'best') {
    return `best[ext=${format}]/best`;
  }
  const h = parseInt(quality.replace('p', ''), 10);
  if (!isFinite(h)) return `best[ext=${format}]/best`;
  return `bestvideo[height<=${h}][ext=${format}]+bestaudio/best[height<=${h}][ext=${format}]/best[height<=${h}]`;
}

export function ensureDownloadDir(dir: string): string {
  const abs = path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
  if (!fs.existsSync(abs)) {
    fs.mkdirSync(abs, { recursive: true });
  }
  return abs;
}

export function getDiskFree(dir: string): { free: number; total: number } {
  try {
    // statfsSync is the synchronous form (fs.statfs is async and returns undefined without a callback)
    const statfsSync = (fs as any).statfsSync as ((p: string) => any) | undefined;
    const stat: any = statfsSync ? statfsSync(dir) : null;
    if (stat) {
      return {
        free: Number(stat.bavail) * Number(stat.bsize),
        total: Number(stat.blocks) * Number(stat.bsize),
      };
    }
  } catch {
    /* ignore */
  }
  return { free: 0, total: 0 };
}