import { Router, Request, Response } from 'express';
import { detectPlatform, PLATFORM_NAMES } from '../services/platformDetector';
import { fetchVideoInfo, fetchPlaylistInfo, VideoServiceError } from '../services/videoService';
import {
  listTasks,
  getTask,
  deleteTask,
  getAllSettings,
  setSetting,
  countTasks,
  getTasksByStatuses,
} from '../services/database';
import { getDownloadManager } from '../services/downloadManager';
import { getDashboardStats } from '../services/dashboard';
import { getDiskFree, ensureDownloadDir, getYtdlpVersion, updateYtdlp, pickDirectory } from '../services/videoService';
import {
  validateThumbUrl,
  getThumbnailFile,
  sniffContentType,
  ThumbnailError,
} from '../services/thumbnailService';
import { ApiResponse, DownloadTask, Settings, VideoQuality, VideoFormat } from '../types';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const apiRouter = Router();

function ok<T>(res: Response, data: T) {
  const body: ApiResponse<T> = { ok: true, data };
  res.json(body);
}

function fail(res: Response, code: string, message: string, status = 400) {
  const body: ApiResponse = {
    ok: false,
    error: { code, message },
  };
  res.status(status).json(body);
}

// --- URL Parsing ---

apiRouter.post('/playlist', async (req: Request, res: Response) => {
  const { url } = req.body ?? {};
  if (!url || typeof url !== 'string') {
    return fail(res, 'INVALID_INPUT', '请提供有效的歌单 URL');
  }
  try {
    const info = await fetchPlaylistInfo(url);
    ok(res, info);
  } catch (err) {
    if (err instanceof VideoServiceError) {
      return fail(res, err.code, err.message, 422);
    }
    return fail(
      res,
      'INTERNAL_ERROR',
      err instanceof Error ? err.message : '服务器内部错误',
      500
    );
  }
});

apiRouter.post('/parse', async (req: Request, res: Response) => {
  const { url } = req.body ?? {};
  if (!url || typeof url !== 'string') {
    return fail(res, 'INVALID_INPUT', '请提供有效的视频 URL');
  }
  const det = detectPlatform(url);
  if (!det.valid) {
    return fail(
      res,
      'UNSUPPORTED_PLATFORM',
      'URL 格式不正确或当前平台暂不支持。支持：YouTube / Bilibili / Vimeo / X / TikTok / Instagram。',
      422
    );
  }
  try {
    const info = await fetchVideoInfo(url);
    ok(res, info);
  } catch (err) {
    if (err instanceof VideoServiceError) {
      return fail(res, err.code, err.message, 422);
    }
    return fail(
      res,
      'INTERNAL_ERROR',
      err instanceof Error ? err.message : '服务器内部错误',
      500
    );
  }
});

apiRouter.post('/detect', (req: Request, res: Response) => {
  const { url } = req.body ?? {};
  if (!url || typeof url !== 'string') {
    return fail(res, 'INVALID_INPUT', '请提供 URL');
  }
  const det = detectPlatform(url);
  ok(res, {
    ...det,
    platformName: PLATFORM_NAMES[det.platform],
    valid: det.valid,
  });
});

// --- Tasks ---

apiRouter.post('/tasks', async (req: Request, res: Response) => {
  const { url, quality, format } = req.body ?? {};
  if (!url || typeof url !== 'string') {
    return fail(res, 'INVALID_INPUT', '请提供有效的视频 URL');
  }
  const q = (quality ?? 'best') as VideoQuality;
  const f = (format ?? 'mp4') as VideoFormat;

  try {
    const manager = getDownloadManager();
    const task = await manager.addTask({ url, quality: q, format: f });
    ok(res, task);
  } catch (err) {
    const code = (err as any)?.code;
    if (code === 'DUPLICATE_TASK') {
      return fail(res, 'DUPLICATE_TASK', (err as Error).message, 409);
    }
    if (err instanceof VideoServiceError) {
      return fail(res, err.code, err.message, 422);
    }
    return fail(
      res,
      'INTERNAL_ERROR',
      err instanceof Error ? err.message : '创建任务失败',
      500
    );
  }
});

apiRouter.get('/tasks', (req: Request, res: Response) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const platform = typeof req.query.platform === 'string' ? req.query.platform : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const rawLimit = req.query.limit ? parseInt(String(req.query.limit), 10) : 200;
  const rawOffset = req.query.offset ? parseInt(String(req.query.offset), 10) : 0;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 1000) : 200;
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;
  const orderBy = ['created_at', 'completed_at', 'updated_at'].includes(String(req.query.orderBy))
    ? (String(req.query.orderBy) as 'created_at' | 'completed_at' | 'updated_at')
    : undefined;
  const items = listTasks({ status, platform, search, limit, offset, orderBy });
  const total = countTasks({ status, platform, search });
  ok(res, { items, total });
});

apiRouter.get('/tasks/export', (req: Request, res: Response) => {
  const format = req.query.format === 'csv' ? 'csv' : 'json';
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const platform = typeof req.query.platform === 'string' ? req.query.platform : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const tasks = listTasks({ status, platform, search, limit: 10000, offset: 0 });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="history-${stamp}.json"`);
    return res.send(JSON.stringify(tasks, null, 2));
  }
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'id', 'title', 'platform', 'url', 'quality', 'format', 'status',
    'progress', 'total_bytes', 'file_path', 'error_message', 'created_at', 'completed_at',
  ];
  const lines = [header.join(',')];
  for (const t of tasks) {
    lines.push([
      t.id, t.title, t.platform, t.url, t.quality, t.format, t.status,
      t.progress, t.totalBytes, t.filePath ?? '', t.errorMessage ?? '',
      new Date(t.createdAt).toISOString(),
      t.completedAt ? new Date(t.completedAt).toISOString() : '',
    ].map(esc).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="history-${stamp}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n')); // BOM so Excel opens UTF-8 correctly
});

apiRouter.get('/tasks/:id', (req: Request, res: Response) => {
  const t = getTask(req.params.id);
  if (!t) return fail(res, 'NOT_FOUND', '任务不存在', 404);
  ok(res, t);
});

apiRouter.post('/tasks/:id/pause', (req: Request, res: Response) => {
  const ok2 = getDownloadManager().pause(req.params.id);
  if (!ok2) return fail(res, 'INVALID_STATE', '当前状态不支持暂停', 409);
  const t = getTask(req.params.id);
  ok(res, t);
});

apiRouter.post('/tasks/:id/resume', (req: Request, res: Response) => {
  const ok2 = getDownloadManager().resume(req.params.id);
  if (!ok2) return fail(res, 'INVALID_STATE', '当前状态不支持继续', 409);
  const t = getTask(req.params.id);
  ok(res, t);
});

apiRouter.post('/tasks/:id/cancel', (req: Request, res: Response) => {
  const ok2 = getDownloadManager().cancel(req.params.id);
  if (!ok2) return fail(res, 'INVALID_STATE', '当前状态不支持取消', 409);
  const t = getTask(req.params.id);
  ok(res, t);
});

apiRouter.post('/tasks/:id/retry', (req: Request, res: Response) => {
  const ok2 = getDownloadManager().retry(req.params.id);
  if (!ok2) return fail(res, 'INVALID_STATE', '当前状态不支持重试', 409);
  const t = getTask(req.params.id);
  ok(res, t);
});

apiRouter.post('/tasks/bulk-delete', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { ids?: unknown; status?: unknown; deleteFile?: unknown };
  const deleteFile = body.deleteFile === true;
  let targets: DownloadTask[] = [];
  if (Array.isArray(body.ids) && body.ids.length) {
    targets = body.ids
      .slice(0, 1000)
      .map((id) => getTask(String(id)))
      .filter((t): t is DownloadTask => !!t);
  } else if (
    typeof body.status === 'string' &&
    ['completed', 'failed', 'cancelled'].includes(body.status)
  ) {
    targets = getTasksByStatuses([body.status]);
  } else {
    return fail(res, 'INVALID_INPUT', '需要 ids 数组或 status 过滤条件');
  }
  let deleted = 0;
  for (const t of targets) {
    if (getDownloadManager().remove(t.id, deleteFile)) deleted++;
  }
  ok(res, { deleted, total: targets.length });
});

apiRouter.delete('/tasks/:id', (req: Request, res: Response) => {
  const deleteFile = req.query.deleteFile === 'true';
  const ok2 = getDownloadManager().remove(req.params.id, deleteFile);
  if (!ok2) return fail(res, 'NOT_FOUND', '任务不存在', 404);
  ok(res, { removed: true });
});

apiRouter.post('/tasks/:id/open-folder', (req: Request, res: Response) => {
  const t = getTask(req.params.id);
  if (!t || !t.filePath) return fail(res, 'NOT_FOUND', '文件不存在', 404);
  const dir = path.dirname(t.filePath);
  // Open the containing folder in the system file manager (best-effort)
  try {
    const { spawn } = require('child_process') as typeof import('child_process');
    if (os.platform() === 'win32') {
      spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref();
    } else if (os.platform() === 'darwin') {
      spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref();
    }
    ok(res, { path: t.filePath, dir, opened: true });
  } catch (err: any) {
    // Still return the path so the UI can fall back to copy
    ok(res, { path: t.filePath, dir, opened: false, error: err?.message });
  }
});

apiRouter.post('/tasks/:id/delete-file', (req: Request, res: Response) => {
  const t = getTask(req.params.id);
  if (!t || !t.filePath) return fail(res, 'NOT_FOUND', '文件不存在', 404);
  try {
    if (fs.existsSync(t.filePath)) fs.unlinkSync(t.filePath);
    ok(res, { deleted: true });
  } catch (err: any) {
    fail(res, 'DELETE_FAILED', err.message || '删除失败', 500);
  }
});

// --- Settings ---

apiRouter.get('/settings', (_req: Request, res: Response) => {
  ok(res, getAllSettings());
});

const QUALITY_VALUES: VideoQuality[] = ['2160p', '1440p', '1080p', '720p', '480p', '360p', '240p', 'best', 'audio'];
const FORMAT_VALUES: VideoFormat[] = ['mp4', 'webm', 'mkv', 'mp3', 'm4a'];
const THEME_VALUES = ['light', 'dark', 'system'];

function validNumber(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n);
}

apiRouter.put('/settings', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const mgr = getDownloadManager();

  // Validate all incoming values before persisting anything (atomic-ish)
  const updates: Partial<Settings> = {};
  if ('defaultQuality' in body) {
    if (!QUALITY_VALUES.includes(body.defaultQuality)) {
      return fail(res, 'INVALID_INPUT', `defaultQuality 必须是 ${QUALITY_VALUES.join('/')}`);
    }
    updates.defaultQuality = body.defaultQuality;
  }
  if ('defaultFormat' in body) {
    if (!FORMAT_VALUES.includes(body.defaultFormat)) {
      return fail(res, 'INVALID_INPUT', `defaultFormat 必须是 ${FORMAT_VALUES.join('/')}`);
    }
    updates.defaultFormat = body.defaultFormat;
  }
  if ('maxConcurrent' in body) {
    const n = validNumber(body.maxConcurrent, 1, 10);
    if (n === null) return fail(res, 'INVALID_INPUT', 'maxConcurrent 必须是 1-10 的整数');
    updates.maxConcurrent = n;
  }
  if ('defaultDownloadDir' in body) {
    const dir = body.defaultDownloadDir;
    if (typeof dir !== 'string' || !dir.trim()) {
      return fail(res, 'INVALID_INPUT', 'defaultDownloadDir 不能为空');
    }
    updates.defaultDownloadDir = dir.trim();
  }
  if ('maxDownloadSpeed' in body) {
    const n = validNumber(body.maxDownloadSpeed, 0, 1e12);
    if (n === null) return fail(res, 'INVALID_INPUT', 'maxDownloadSpeed 必须是 0 或正整数（字节/秒）');
    updates.maxDownloadSpeed = n;
  }
  if ('requestTimeout' in body) {
    const n = validNumber(body.requestTimeout, 1000, 600000);
    if (n === null) return fail(res, 'INVALID_INPUT', 'requestTimeout 必须是 1000-600000 毫秒');
    updates.requestTimeout = n;
  }
  if ('retryAttempts' in body) {
    const n = validNumber(body.retryAttempts, 0, 20);
    if (n === null) return fail(res, 'INVALID_INPUT', 'retryAttempts 必须是 0-20 的整数');
    updates.retryAttempts = n;
  }
  if ('notifyWebhook' in body) {
    const wh = String(body.notifyWebhook ?? '').trim();
    if (wh && !/^https?:\/\/.+/i.test(wh)) {
      return fail(res, 'INVALID_INPUT', 'notifyWebhook 必须是 http(s) URL 或留空');
    }
    updates.notifyWebhook = wh;
  }
  if ('notifyDesktop' in body) {
    if (body.notifyDesktop !== 'on' && body.notifyDesktop !== '') {
      return fail(res, 'INVALID_INPUT', 'notifyDesktop 必须是 "on" 或空字符串');
    }
    updates.notifyDesktop = body.notifyDesktop;
  }
  if ('filenameTemplate' in body) {
    const tpl = String(body.filenameTemplate ?? '').trim();
    if (!tpl || tpl.length > 300 || /[\\/]|^\.\.|\.\./.test(tpl)) {
      return fail(res, 'INVALID_INPUT', 'filenameTemplate 不能为空、不能包含路径分隔符或 ..');
    }
    updates.filenameTemplate = tpl;
  }
  if ('theme' in body) {
    if (!THEME_VALUES.includes(body.theme)) {
      return fail(res, 'INVALID_INPUT', 'theme 必须是 light/dark/system');
    }
    updates.theme = body.theme;
  }
  if ('proxyUrl' in body) {
    const p = body.proxyUrl;
    if (typeof p !== 'string') {
      return fail(res, 'INVALID_INPUT', 'proxyUrl 必须是字符串');
    }
    const trimmed = p.trim();
    if (trimmed) {
      if (!/^(https?|socks[45]h?):\/\/[^\s]+$/i.test(trimmed)) {
        return fail(
          res,
          'INVALID_INPUT',
          '代理地址必须以 http://、https://、socks4://、socks4a://、socks5:// 或 socks5h:// 开头'
        );
      }
      try {
        new URL(trimmed);
      } catch {
        return fail(res, 'INVALID_INPUT', '代理地址格式无效');
      }
    }
    updates.proxyUrl = trimmed; // empty string = disable proxy
  }

  for (const [k, v] of Object.entries(updates)) {
    setSetting(k as keyof Settings, v as any);
  }
  // Apply runtime effects
  if (updates.maxConcurrent !== undefined) {
    mgr.setMaxConcurrent(updates.maxConcurrent);
  }
  if (updates.defaultDownloadDir !== undefined) {
    mgr.setDownloadDir(updates.defaultDownloadDir);
  }
  ok(res, getAllSettings());
});

// --- Dashboard ---

apiRouter.get('/dashboard', (req: Request, res: Response) => {
  const days = Number(req.query.days);
  ok(res, getDashboardStats(Number.isFinite(days) ? days : 30));
});

// --- System info ---

let cachedAppVersion = '';
function getAppVersion(): string {
  if (cachedAppVersion) return cachedAppVersion;
  try {
    // Compiled layout: backend/dist/routes/index.js (and src/routes in dev)
    // → two levels up is backend/package.json
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8')
    );
    cachedAppVersion = pkg.version ?? 'unknown';
  } catch {
    cachedAppVersion = 'unknown';
  }
  return cachedAppVersion;
}

apiRouter.get('/system', (_req: Request, res: Response) => {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const platform = os.platform();
  const arch = os.arch();
  const cpus = os.cpus();
  const nodeVersion = process.version;
  const uptime = process.uptime();

  let diskFree = 0;
  let diskTotal = 0;
  const downloadDir = getDownloadManager().getDownloadDir();
  try {
    const disk = getDiskFree(ensureDownloadDir(downloadDir));
    diskFree = disk.free;
    diskTotal = disk.total;
  } catch {
    /* ignore */
  }

  ok(res, {
    appVersion: getAppVersion(),
    platform,
    arch,
    cpus: cpus.length,
    cpuModel: cpus[0]?.model ?? 'unknown',
    totalMem,
    freeMem,
    nodeVersion,
    uptime,
    diskFree,
    diskTotal,
    cwd: process.cwd(),
    downloadDir,
  });
});

// --- yt-dlp engine version / upgrade ---

// Native folder picker on the machine hosting the backend (local deployment).
apiRouter.post('/system/pick-directory', async (_req: Request, res: Response) => {
  try {
    const dir = await pickDirectory();
    ok(res, { path: dir }); // null = user cancelled
  } catch (err) {
    fail(res, 'PICK_FAILED', err instanceof Error ? err.message : '打开目录选择器失败', 500);
  }
});

// Thumbnail proxy: fetch overseas image CDNs server-side (direct, then via
// configured proxy), cache on disk, serve same-origin to the browser.
apiRouter.get('/thumb', async (req: Request, res: Response) => {
  try {
    const raw = String(req.query.url ?? '');
    if (!raw) throw new ThumbnailError('INVALID_INPUT', '缺少 url 参数');
    validateThumbUrl(raw);
    const proxy = (getAllSettings().proxyUrl || '').trim();
    const file = await getThumbnailFile(
      raw,
      path.resolve(process.cwd(), 'data/thumbnails'),
      proxy
    );
    res.setHeader('Content-Type', sniffContentType(file));
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.sendFile(file);
  } catch (err) {
    if (err instanceof ThumbnailError) return fail(res, err.code, err.message, err.status);
    fail(res, 'INTERNAL_ERROR', '缩略图服务异常', 500);
  }
});

apiRouter.get('/system/yt-dlp', async (_req: Request, res: Response) => {
  try {
    const version = await getYtdlpVersion();
    if (!version) {
      return fail(res, 'YT_DLP_UNAVAILABLE', '未检测到 yt-dlp（请安装或配置 YTDLP_PATH）');
    }
    ok(res, { version });
  } catch (err) {
    fail(res, 'INTERNAL_ERROR', err instanceof Error ? err.message : '获取版本失败');
  }
});

apiRouter.post('/system/yt-dlp/update', async (_req: Request, res: Response) => {
  // Guard: replacing the yt-dlp binary while it runs fails on Windows (file lock)
  if (getDownloadManager().hasActiveDownloads()) {
    return fail(res, 'ACTIVE_DOWNLOADS', '有任务正在下载，请等待完成或先暂停后再升级 yt-dlp', 409);
  }
  try {
    const result = await updateYtdlp();
    ok(res, result);
  } catch (err) {
    fail(res, 'UPDATE_FAILED', err instanceof Error ? err.message : '升级失败', 500);
  }
});