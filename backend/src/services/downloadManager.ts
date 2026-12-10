import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import { EventEmitter } from 'events';
import { DownloadTask, VideoQuality, VideoFormat, Platform } from '../types';
import {
  insertTask,
  updateTask,
  deleteTask,
  getTask,
  getTasksByStatuses,
  setSetting,
  getSetting,
} from './database';
import {
  buildFormatSelector,
  ensureDownloadDir,
  findYtdlpArgs,
  fetchVideoInfo,
  getDiskFree,
} from './videoService';
import { v4 as uuidv4 } from 'uuid';

interface ActiveDownload {
  taskId: string;
  child: ChildProcess | null;
  startedAt: number;
  lastProgressEmit: number;
  paused: boolean;
  cancelled: boolean;
  simulated?: boolean;
  simInterval?: NodeJS.Timeout;
  lastStderr?: string;
  /** multi-stream progress aggregation state */
  streamBase?: { addedTotal: number };
  lastStreamTotal?: number;
  lastStreamDownloaded?: number;
}

export interface DownloadManagerEvents {
  'task:update': (task: DownloadTask) => void;
  'task:progress': (task: DownloadTask) => void;
  'task:log': (taskId: string, line: string) => void;
}

/** Error carrying a stable code for the API layer (e.g. DUPLICATE_TASK → 409). */
export class TaskError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'TaskError';
  }
}

export class DownloadManager extends EventEmitter {
  private active: Map<string, ActiveDownload> = new Map();
  private maxConcurrent: number = 3;
  private downloadDir: string = './downloads';
  private retryAttempts: number = 3;

  constructor() {
    super();
    this.maxConcurrent = Number(getSetting('maxConcurrent')) || 3;
    this.downloadDir = getSetting('defaultDownloadDir') || './downloads';
    this.retryAttempts = Number(getSetting('retryAttempts')) || 3;
  }

  setMaxConcurrent(n: number): void {
    const parsed = Number(n);
    if (!Number.isFinite(parsed)) return; // ignore invalid input instead of poisoning the queue
    this.maxConcurrent = Math.max(1, Math.min(10, Math.round(parsed)));
    setSetting('maxConcurrent', this.maxConcurrent);
    this.schedule();
  }

  getMaxConcurrent(): number {
    return this.maxConcurrent;
  }

  /** True while any download is running (used to guard yt-dlp self-upgrade). */
  hasActiveDownloads(): boolean {
    return this.active.size > 0;
  }

  setDownloadDir(dir: string): void {
    this.downloadDir = dir;
    setSetting('defaultDownloadDir', dir);
    ensureDownloadDir(dir);
  }

  getDownloadDir(): string {
    return this.downloadDir;
  }

  /**
   * Stop all in-flight downloads (for graceful shutdown).
   */
  shutdown(): void {
    for (const active of this.active.values()) {
      if (active.simInterval) clearInterval(active.simInterval);
      if (active.child) {
        try {
          active.child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
      }
    }
    this.active.clear();
  }

  /**
   * Add a new task to the queue.
   */
  async addTask(params: {
    url: string;
    quality: VideoQuality;
    format: VideoFormat;
  }): Promise<DownloadTask> {
    // Duplicate guard: same URL already in the queue (not finished)?
    const ACTIVE = ['waiting', 'parsing', 'downloading', 'paused'];
    const existing = getTasksByStatuses(ACTIVE);
    if (existing.some((t) => t.url === params.url)) {
      throw new TaskError('DUPLICATE_TASK', '该视频已在下载队列中，无需重复添加');
    }

    // Pre-fetch video info for nicer display
    let title = 'Parsing...';
    let thumbnail = '';
    let duration = 0;
    let uploader = '';
    let platform: Platform = 'unknown';
    let estimatedBytes = 0;

    // Fetch video info first; propagate parse errors to the caller (route maps them to friendly codes).
    const info = await fetchVideoInfo(params.url);
    title = info.title;
    thumbnail = info.thumbnail;
    duration = info.duration;
    uploader = info.uploader;
    platform = info.platform;
    // Estimated size of the selected quality/format (used for disk pre-check + UI)
    const selected =
      info.formats.find((f) => f.quality === params.quality && f.format === params.format) ??
      info.formats.find((f) => f.quality === params.quality);
    estimatedBytes = selected?.filesize ?? 0;

    const now = Date.now();
    const task: DownloadTask = {
      id: uuidv4(),
      url: params.url,
      platform,
      title,
      uploader,
      thumbnail,
      duration,
      quality: params.quality,
      format: params.format,
      status: 'waiting',
      progress: 0,
      speed: 0,
      downloadedBytes: 0,
      totalBytes: estimatedBytes,
      eta: 0,
      createdAt: now,
      updatedAt: now,
    };
    insertTask(task);
    this.emit('task:update', task);
    this.schedule();
    return task;
  }

  pause(id: string): boolean {
    const task = getTask(id);
    if (!task) return false;
    if (task.status !== 'downloading' && task.status !== 'parsing' && task.status !== 'waiting') {
      return false;
    }
    const active = this.active.get(id);
    if (active) {
      if (active.simulated && active.simInterval) {
        clearInterval(active.simInterval);
        active.simInterval = undefined;
      }
      if (active.child) {
        try {
          active.child.kill('SIGTERM');
        } catch {}
      }
    }
    updateTask(id, { status: 'paused', speed: 0, eta: 0 });
    this.active.delete(id);
    this.emit('task:update', getTask(id)!);
    this.schedule();
    return true;
  }

  resume(id: string): boolean {
    const task = getTask(id);
    if (!task) return false;
    if (task.status !== 'paused' && task.status !== 'failed') return false;
    updateTask(id, { status: 'waiting', errorMessage: undefined, errorCode: undefined });
    this.emit('task:update', getTask(id)!);
    this.schedule();
    return true;
  }

  cancel(id: string): boolean {
    const task = getTask(id);
    if (!task) return false;
    if (task.status === 'completed' || task.status === 'cancelled') return false;
    const active = this.active.get(id);
    if (active) {
      active.cancelled = true;
      if (active.simulated && active.simInterval) {
        clearInterval(active.simInterval);
        active.simInterval = undefined;
      }
      if (active.child) {
        try {
          active.child.kill('SIGTERM');
        } catch {}
      }
    }
    updateTask(id, { status: 'cancelled', speed: 0, eta: 0 });
    this.active.delete(id);
    this.emit('task:update', { ...task, status: 'cancelled' });
    this.schedule();
    return true;
  }

  retry(id: string): boolean {
    const task = getTask(id);
    if (!task) return false;
    if (task.status !== 'failed' && task.status !== 'cancelled') return false;
    updateTask(id, {
      status: 'waiting',
      errorMessage: undefined,
      errorCode: undefined,
      progress: 0,
      speed: 0,
      eta: 0,
      downloadedBytes: 0,
      retryCount: 0,
    });
    this.emit('task:update', { ...task, status: 'waiting' });
    this.schedule();
    return true;
  }

  remove(id: string, deleteFile = false): boolean {
    const task = getTask(id);
    if (!task) return false;
    const active = this.active.get(id);
    if (active) {
      active.cancelled = true;
      if (active.simulated && active.simInterval) {
        clearInterval(active.simInterval);
        active.simInterval = undefined;
      }
      if (active.child) {
        try {
          active.child.kill('SIGTERM');
        } catch {}
      }
    }
    this.active.delete(id);
    if (deleteFile && task.filePath && fs.existsSync(task.filePath)) {
      try {
        fs.unlinkSync(task.filePath);
      } catch {}
    }
    deleteTask(id);
    this.schedule();
    return true;
  }

  /**
   * Schedule pending tasks. Starts as many as concurrency allows.
   * Queries the waiting queue once (not per iteration) to avoid full scans.
   */
  schedule(): void {
    if (this.active.size >= this.maxConcurrent) return;
    const waiting = getTasksByStatuses(['waiting'])
      .filter((t) => !this.active.has(t.id))
      .sort((a, b) => a.createdAt - b.createdAt);
    for (const next of waiting) {
      if (this.active.size >= this.maxConcurrent) break;
      this.startTask(next);
    }
  }

  /**
   * Restore state on service startup. Mark in-flight tasks as waiting again.
   */
  recoverOnStartup(): void {
    const inFlight = getTasksByStatuses(['downloading', 'parsing']);
    for (const t of inFlight) {
      updateTask(t.id, {
        status: 'waiting',
        progress: 0,
        speed: 0,
        eta: 0,
        // clear last-session byte counters; yt-dlp resumes the .part and the
        // first progress line re-establishes real numbers
        downloadedBytes: 0,
        totalBytes: 0,
        errorMessage: undefined,
        errorCode: undefined,
      });
    }
    this.schedule();
  }

  private startTask(task: DownloadTask): void {
    // SIMULATED mode for environments where yt-dlp can't reach the network.
    // Set SIMULATE_DOWNLOADS=1 to enable.
    if (process.env.SIMULATE_DOWNLOADS === '1') {
      this.startSimulated(task);
      return;
    }

    const dir = ensureDownloadDir(this.downloadDir);
    const safeTitle = task.title.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 200);
    // User-configurable yt-dlp output template (validated on save: no path chars)
    const tpl = (getSetting('filenameTemplate') || '%(title)s [%(id)s].%(ext)s').trim();
    const template = path.join(dir, tpl);

    // Disk space pre-check: fail fast with a friendly error instead of a late I/O failure
    if (task.totalBytes > 0) {
      const disk = getDiskFree(dir);
      if (disk.free > 0 && disk.free < task.totalBytes) {
        const msg = `磁盘空间不足：约需 ${Math.round(task.totalBytes / 1048576)} MB，剩余 ${Math.round(disk.free / 1048576)} MB，请清理空间或更换下载目录`;
        this.failTask(task.id, 'DISK_FULL', msg);
        return;
      }
    }

    const args: string[] = [
      '--no-playlist',
      '--no-warnings',
      '--newline',
      '--continue',
      '--no-mtime',
      '--progress-template',
      'download-progress:%(progress.downloaded_bytes)s/%(progress.total_bytes)s %(progress.percent)s %(progress.speed)s %(progress.eta)s',
      '-f',
      buildFormatSelector(task.quality, task.format),
      '-o',
      template,
    ];

    // Audio extraction: re-download-only audio stream into mp3/m4a (needs ffmpeg)
    if (task.quality === 'audio') {
      const audioFmt = task.format === 'm4a' ? 'm4a' : 'mp3';
      args.push('-x', '--audio-format', audioFmt, '--audio-quality', '0');
    }

    args.push(task.url);

    const maxSpeed = Number(getSetting('maxDownloadSpeed')) || 0;
    if (maxSpeed > 0) {
      args.push('--limit-rate', `${maxSpeed}B`);
    }
    const proxy = (getSetting('proxyUrl') || '').trim();
    if (proxy) {
      args.push('--proxy', proxy);
    }
    const retryCount = Number(getSetting('retryAttempts')) || 3;
    args.push('--retries', String(retryCount));
    args.push('--fragment-retries', String(retryCount));

    updateTask(task.id, {
      status: 'downloading',
      startedAt: Date.now(),
      errorMessage: undefined,
      errorCode: undefined,
    });
    const spawnAt = Date.now();
    this.emit('task:update', { ...task, status: 'downloading' });

    let child: ChildProcess | null = null;
    // Primary command; fall back to `python -m yt_dlp` if it cannot be spawned
    // (common on Windows when yt-dlp is only present as a .cmd shim / module install).
    const attempts = [
      findYtdlpArgs(),
      { command: process.env.PYTHON_PATH || 'python', baseArgs: ['-m', 'yt_dlp'] },
    ];
    let attemptIdx = 0;

    const tryLaunch = (): void => {
      const ytdlp = attempts[attemptIdx];
      child = spawn(ytdlp.command, [...ytdlp.baseArgs, ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const active: ActiveDownload = {
        taskId: task.id,
        child,
        startedAt: Date.now(),
        lastProgressEmit: 0,
        paused: false,
        cancelled: false,
      };
      this.active.set(task.id, active);

      let buffer = '';
      child.stdout?.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          this.handleOutputLine(task.id, line);
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        this.emit('task:log', task.id, text);
        console.log(`[dl ${task.id.slice(0, 8)}] ${text.trim()}`);
        active.lastStderr = ((active.lastStderr ?? '') + text).slice(-4000);
        buffer += text;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          this.handleOutputLine(task.id, line);
        }
      });

      child.on('error', (err: any) => {
        if (!this.active.has(task.id)) return;
        // Spawn failure (command not found) → try the fallback command once
        if (err?.code === 'ENOENT' && attemptIdx + 1 < attempts.length) {
          this.active.delete(task.id);
          this.emit('task:log', task.id, `yt-dlp 不可用（${err.message}），回退到 python -m yt_dlp`);
          attemptIdx++;
          tryLaunch();
          return;
        }
        this.active.delete(task.id);
        const updated = getTask(task.id);
        if (!updated) return;
        if (active.cancelled || updated.status === 'paused') return;
        const isMissing = err?.code === 'ENOENT';
        const code = isMissing ? 'YT_DLP_UNAVAILABLE' : 'PROCESS_ERROR';
        const msg = isMissing
          ? '无法启动 yt-dlp（未安装或不在 PATH 中）'
          : `下载进程异常: ${err.message}`;
        this.failTask(task.id, code, msg);
      });

      child.on('close', (code, signal) => {
        if (!this.active.has(task.id)) return; // superseded by fallback
        const updated = getTask(task.id);
        this.active.delete(task.id);

        if (!updated) {
          this.schedule();
          return;
        }

        if (active.cancelled || updated.status === 'cancelled') {
          this.schedule();
          return;
        }
        if (updated.status === 'paused') {
          this.schedule();
          return;
        }

        if (code === 0) {
          const foundFile =
            findRecentFile(dir, spawnAt) ?? findDownloadedFile(dir, safeTitle);
          updateTask(task.id, {
            status: 'completed',
            progress: 100,
            speed: 0,
            eta: 0,
            completedAt: Date.now(),
            filePath: foundFile ?? undefined,
            totalBytes: foundFile ? safeStatSize(foundFile) : updated.totalBytes,
          });
          this.emit('task:update', {
            ...updated,
            status: 'completed',
            progress: 100,
            completedAt: Date.now(),
            filePath: foundFile ?? updated.filePath,
          });
          this.fireWebhook('completed', updated);
        } else {
          // Detect disk-full failures reported by yt-dlp for a specific error code
          const tail = active.lastStderr ?? '';
          if (/No space left on device|Errno 28|not enough space|磁盘空间不足/i.test(tail)) {
            const msg = '磁盘空间不足，下载中断，请清理空间或更换下载目录';
            this.failTask(task.id, 'DISK_FULL', msg);
            return;
          }
          const errMsg = this.errorFromCode(code, signal);
          if (active.lastStderr) {
            console.log(`[dl ${task.id.slice(0, 8)}] FAILED tail:\n${active.lastStderr.slice(-600)}`);
          }
          this.failTask(task.id, errMsg.code, errMsg.message);
        }
        this.schedule();
      });
    };

    tryLaunch();
  }

  /**
   * Simulated download for testing/demo when network can't reach video platforms.
   * Updates progress at 100ms intervals to simulate ~10 MB/s download.
   */
  private startSimulated(task: DownloadTask): void {
    const dir = ensureDownloadDir(this.downloadDir);
    const safeTitle = task.title.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 200);
    const filePath = path.join(dir, `${safeTitle} [SIM].${task.format}`);

    const totalBytes = 25 * 1024 * 1024; // 25 MB simulated file
    updateTask(task.id, {
      status: 'downloading',
      startedAt: Date.now(),
      totalBytes,
      errorMessage: undefined,
      errorCode: undefined,
    });
    this.emit('task:update', {
      ...task,
      status: 'downloading',
      totalBytes,
      startedAt: Date.now(),
    });

    const active: ActiveDownload = {
      taskId: task.id,
      child: null,
      startedAt: Date.now(),
      lastProgressEmit: 0,
      paused: false,
      cancelled: false,
      simulated: true,
    };
    this.active.set(task.id, active);

    const interval = setInterval(() => {
      const current = getTask(task.id);
      if (!current) {
        clearInterval(interval);
        this.active.delete(task.id);
        return;
      }
      if (active.cancelled) {
        clearInterval(interval);
        this.active.delete(task.id);
        return;
      }
      if (current.status !== 'downloading') {
        clearInterval(interval);
        this.active.delete(task.id);
        this.schedule();
        return;
      }
      const newBytes = Math.min(totalBytes, current.downloadedBytes + 512 * 1024); // 512 KB per tick
      const percent = (newBytes / totalBytes) * 100;
      const speed = 5 * 1024 * 1024 + Math.random() * 5 * 1024 * 1024;
      const eta = Math.max(0, (totalBytes - newBytes) / speed);
      updateTask(task.id, {
        downloadedBytes: newBytes,
        progress: percent,
        speed,
        eta,
      });
      const updated: DownloadTask = {
        ...current,
        downloadedBytes: newBytes,
        progress: percent,
        speed,
        eta,
      };
      this.emit('task:progress', updated);
      this.emit('task:update', updated);

      if (newBytes >= totalBytes) {
        clearInterval(interval);
        // Write a dummy file with matching size (sparse, cheap)
        try {
          const fd = fs.openSync(filePath, 'w');
          fs.writeSync(fd, Buffer.alloc(1024));
          fs.ftruncateSync(fd, totalBytes);
          fs.closeSync(fd);
          updateTask(task.id, {
            status: 'completed',
            progress: 100,
            speed: 0,
            eta: 0,
            completedAt: Date.now(),
            filePath,
          });
          this.emit('task:update', {
            ...updated,
            status: 'completed',
            progress: 100,
            completedAt: Date.now(),
            filePath,
          });
          this.fireWebhook('completed', updated);
        } catch (err: any) {
          this.failTask(task.id, 'FILE_WRITE_FAILED', `无法写入文件: ${err.message}`);
        }
        this.active.delete(task.id);
        this.schedule();
      }
    }, 150);
    active.simInterval = interval;
  }

  private handleOutputLine(taskId: string, line: string): void {
    line = line.trim();
    if (!line) return;
    if (line.startsWith('download-progress:')) {
      // Format: download-progress:downloaded/total percent speed eta
      // Unknown values are printed as N/A by yt-dlp.
      const payload = line.slice('download-progress:'.length).trim();
      const parts = payload.split(' ');
      if (parts.length >= 4) {
        const slashParts = parts[0].split('/');
        const streamDownloaded = toInt(slashParts[0]);
        const streamTotal = toInt(slashParts[1]);
        const task = getTask(taskId);
        if (!task) return;
        // Video+audio downloads run as separate streams and yt-dlp restarts its
        // counters per stream. Track the previous stream per-download (state
        // machine, NOT re-evaluated from DB) so each completed stream is folded
        // into the aggregate exactly once and progress never regresses or balloons.
        let downloaded = streamDownloaded;
        let total = streamTotal;
        const active = this.active.get(taskId);
        if (active) {
          if (!active.streamBase) active.streamBase = { addedTotal: 0 };
          const isRestart =
            active.lastStreamDownloaded != null &&
            streamTotal > 0 &&
            streamDownloaded < active.lastStreamDownloaded * 0.5;
          if (isRestart && active.lastStreamTotal) {
            const sameStream =
              Math.abs(streamTotal - active.lastStreamTotal) <= active.lastStreamTotal * 0.1;
            if (!sameStream) {
              // previous stream finished → fold it in once
              active.streamBase.addedTotal += active.lastStreamTotal;
            }
            // same-stream restart (retry/re-align): keep the base unchanged
          }
          if (streamTotal > 0) active.lastStreamTotal = streamTotal;
          active.lastStreamDownloaded = streamDownloaded;
          downloaded = streamDownloaded + active.streamBase.addedTotal;
          total = streamTotal > 0 ? streamTotal + active.streamBase.addedTotal : streamTotal;
        }
        let percent = parseFloat(parts[1]);
        if (!Number.isFinite(percent) || percent <= 0) {
          percent = total > 0 ? (downloaded / total) * 100 : 0;
        }
        const speed = parseRate(parts[2]);
        const eta = parseEta(parts.slice(3).join(' '));
        updateTask(taskId, {
          downloadedBytes: downloaded,
          totalBytes: total,
          progress: Math.min(100, percent),
          speed,
          eta,
        });
        const updated = {
          ...task,
          downloadedBytes: downloaded,
          totalBytes: total,
          progress: Math.min(100, percent),
          speed,
          eta,
        };
        this.emit('task:progress', updated);
      }
    } else {
      this.emit('task:log', taskId, line);
    }
  }

  private errorFromCode(code: number | null, signal: NodeJS.Signals | null) {
    if (signal === 'SIGTERM') {
      return { code: 'CANCELLED', message: '任务已被取消' };
    }
    return {
      code: 'DOWNLOAD_FAILED',
      message: `下载失败（退出码 ${code ?? 'unknown'}）`,
    };
  }

  /** Timers for pending auto-retries (delay before re-scheduling). */
  private retryTimers = new Set<ReturnType<typeof setTimeout>>();

  /** Error codes where retrying is pointless — everything else may retry. */
  private static readonly NON_RETRYABLE = new Set([
    'DISK_FULL',
    'YT_DLP_UNAVAILABLE',
    'CANCELLED',
    'UNSUPPORTED_PLATFORM',
    'INVALID_INPUT',
    'DUPLICATE_TASK',
  ]);

  /**
   * Unified failure path: marks the task failed, unless the error looks
   * transient and MAX_AUTO_RETRIES (default 2) still allows an automatic
   * retry — then the task goes back to 'waiting' after exponential backoff.
   */
  private failTask(taskId: string, code: string, message: string): void {
    const max = Number(process.env.MAX_AUTO_RETRIES ?? 2);
    const current = getTask(taskId);
    const attempt = (current?.retryCount ?? 0) + 1;
    if (max > 0 && attempt <= max && !DownloadManager.NON_RETRYABLE.has(code)) {
      const delaySec = 15 * Math.pow(2, attempt - 1);
      updateTask(taskId, {
        status: 'waiting',
        retryCount: attempt,
        errorCode: code,
        errorMessage: `自动重试 ${attempt}/${max}（${Math.round(delaySec)} 秒后）：${message}`,
      });
      this.emit('task:update', getTask(taskId)!);
      console.log(`[dl ${taskId.slice(0, 8)}] auto-retry ${attempt}/${max} in ${delaySec}s (${code})`);
      const timer = setTimeout(() => {
        this.retryTimers.delete(timer);
        // Only re-queue if still waiting (user may have cancelled it meanwhile)
        const t = getTask(taskId);
        if (t && t.status === 'waiting') this.schedule();
      }, delaySec * 1000);
      timer.unref?.();
      this.retryTimers.add(timer);
    } else {
      updateTask(taskId, { status: 'failed', errorCode: code, errorMessage: message });
      this.emit('task:update', getTask(taskId)!);
      const t = getTask(taskId);
      if (t) this.fireWebhook('failed', t, message);
    }
    this.schedule();
  }

  /**
   * Fire-and-forget webhook POST on task completion/failure (ntfy.sh,
   * ServerChan-style endpoints...). 5s timeout, never throws.
   */
  private fireWebhook(event: 'completed' | 'failed', task: DownloadTask, message?: string): void {
    const url = (getSetting('notifyWebhook') || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) return;
    const label = event === 'completed' ? '✅ 下载完成' : '❌ 下载失败';
    const body = JSON.stringify({
      event: `task.${event}`,
      title: task.title,
      platform: task.platform,
      url: task.url,
      message: message ?? label,
    });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    timer.unref?.();
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // ntfy.sh convention: title/emoji in headers
        'X-Title': `${label}：${task.title}`,
      },
      body,
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) console.log(`[webhook] ${event} notify got HTTP ${r.status}`);
      })
      .catch(() => {
        /* notify is best-effort */
      });
  }
}

function toInt(s: string | undefined): number {
  if (!s || s === 'N/A' || s === 'NA') return 0;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Parse yt-dlp ETA which may be "N/A", seconds ("83") or "HH:MM:SS" / "MM:SS".
 */
function parseEta(s: string | undefined): number {
  if (!s || s === 'N/A' || s === 'NA') return 0;
  if (s.includes(':')) {
    const segs = s.split(':').map((x) => parseInt(x, 10) || 0);
    let total = 0;
    for (const seg of segs) total = total * 60 + seg;
    return total;
  }
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function parseRate(rate: string): number {
  if (!rate || rate === 'N/A' || rate === 'NA') return 0;
  const m = rate.match(/^(?:~)?([\d.]+)\s*([KMG]?i?B?)\/s$/i);
  if (!m) {
    // %(progress.speed)s outputs raw bytes/sec (e.g. "246239.35")
    const n = parseFloat(rate);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }
  const value = parseFloat(m[1]);
  const unit = m[2].toUpperCase();
  let mult = 1;
  if (unit.startsWith('K')) mult = 1024;
  else if (unit.startsWith('M')) mult = 1024 * 1024;
  else if (unit.startsWith('G')) mult = 1024 * 1024 * 1024;
  return Math.round(value * mult);
}

function safeStatSize(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

/**
 * Most recently modified file in dir touched after `sinceMs` — works with any
 * output filename template (unlike title-prefix matching). Ignores temp files.
 */
function findRecentFile(dir: string, sinceMs: number): string | null {
  try {
    const cutoff = sinceMs - 5000; // tolerate clock skew
    const candidates: { p: string; m: number }[] = [];
    for (const f of fs.readdirSync(dir)) {
      if (/\.(part|ytdl|temp)$/i.test(f)) continue;
      const p = path.join(dir, f);
      try {
        const st = fs.statSync(p);
        if (st.isFile() && st.mtimeMs >= cutoff) candidates.push({ p, m: st.mtimeMs });
      } catch {
        /* skip */
      }
    }
    candidates.sort((a, b) => b.m - a.m);
    return candidates[0]?.p ?? null;
  } catch {
    return null;
  }
}

function findDownloadedFile(dir: string, titlePrefix: string): string | null {
  try {
    const files = fs.readdirSync(dir);
    const matching = files
      .filter((f) => f.startsWith(titlePrefix))
      .map((f) => path.join(dir, f));
    if (matching.length === 0) return null;
    matching.sort((a, b) => {
      try {
        return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs;
      } catch {
        return 0;
      }
    });
    return matching[0];
  } catch {
    return null;
  }
}

let _manager: DownloadManager | null = null;
export function getDownloadManager(): DownloadManager {
  if (!_manager) {
    _manager = new DownloadManager();
  }
  return _manager;
}