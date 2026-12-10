import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

import { initDatabase, getAllSettings, closeDatabase } from './services/database';
import { initLogger } from './services/logger';
import { getDownloadManager } from './services/downloadManager';
import { apiRouter } from './routes';
import { eventsRouter } from './routes/events';

initLogger();

const PORT = parseInt(process.env.PORT ?? '4000', 10);
// Default to loopback only; set HOST=0.0.0.0 to expose on the LAN (e.g. Docker)
const HOST = process.env.HOST ?? '127.0.0.1';
const DB_PATH = process.env.DATABASE_PATH ?? path.resolve(process.cwd(), 'data/app.db');

const app = express();

// Body parsing with size limits
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// JSON parse error handler
app.use((
  err: Error & { type?: string; status?: number },
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      ok: false,
      error: { code: 'INVALID_JSON', message: '请求体不是合法 JSON' },
    });
  }
  next(err);
});

// CORS
const corsOrigin = process.env.CORS_ORIGIN ?? '*';
app.use(
  cors({
    origin: corsOrigin === '*' ? true : corsOrigin,
    credentials: false,
  })
);

// Request logger (lightweight)
app.use((req: Request, _res: Response, next: NextFunction) => {
  if (req.path !== '/health') {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  }
  next();
});

// Health check
app.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, ts: Date.now() });
});

// Deep health probe: yt-dlp availability + download-disk free space (cached 30s)
let healthCache: { ts: number; data: unknown } | null = null;
app.get('/health/detail', async (_req: Request, res: Response) => {
  if (healthCache && Date.now() - healthCache.ts < 30_000) {
    return res.json(healthCache.data);
  }
  const { getYtdlpVersion, getDiskFree } = await import('./services/videoService');
  const dlDir = (getAllSettings().defaultDownloadDir || './downloads').trim();
  const yt = await getYtdlpVersion().catch(() => null);
  const disk = getDiskFree(dlDir);
  const data = {
    ok: true,
    ts: Date.now(),
    checks: {
      ytDlp: { ok: !!yt, version: yt ?? null },
      disk: {
        ok: disk.free < 0 || disk.free > 500 * 1048576, // warn under 500 MB
        dir: path.resolve(dlDir),
        freeBytes: disk.free,
      },
      db: fs.existsSync(DB_PATH),
      uptimeSec: Math.round(process.uptime()),
    },
  };
  healthCache = { ts: Date.now(), data };
  res.json(data);
});

// Optional bearer-token auth for the API (enable with AUTH_TOKEN env var)
const AUTH_TOKEN = (process.env.AUTH_TOKEN ?? '').trim();
if (AUTH_TOKEN) {
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const headerToken = header && header.startsWith('Bearer ') ? header.slice(7) : '';
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    // SSE (EventSource) cannot send headers, so query token is accepted too
    if (headerToken === AUTH_TOKEN || queryToken === AUTH_TOKEN) return next();
    res.status(401).json({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: '缺少或无效的访问令牌（AUTH_TOKEN）' },
    });
  });
  console.log('[security] AUTH_TOKEN enabled — API requests require a token');
}

// API routes
app.use('/api', apiRouter);
app.use('/api', eventsRouter);

// Serve built frontend if available
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  // SPA fallback - serve index.html for any GET that doesn't start with /api or /health
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api') || req.path === '/health') return next();
    res.sendFile(path.join(frontendDist, 'index.html'), (err) => {
      if (err) next();
    });
  });
  console.log(`[static] serving frontend from ${frontendDist}`);
}

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
});

// Centralized error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] unhandled error:', err);
  // In production, don't leak internal error details to clients
  const isProd = process.env.NODE_ENV === 'production';
  res.status(500).json({
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: isProd ? '服务器内部错误' : (err.message ?? 'Internal error'),
    },
  });
});

async function main() {
  // Initialize database
  await initDatabase(DB_PATH);
  console.log(`[db] initialized at ${DB_PATH}`);

  // Apply settings to manager
  const settings = getAllSettings();
  const manager = getDownloadManager();
  manager.setDownloadDir(settings.defaultDownloadDir);
  manager.setMaxConcurrent(settings.maxConcurrent);

  // Recover any in-flight tasks
  manager.recoverOnStartup();
  console.log(`[queue] max concurrent: ${manager.getMaxConcurrent()}, dir: ${manager.getDownloadDir()}`);

  app.listen(PORT, HOST, () => {
    console.log(`[server] listening on http://${HOST}:${PORT}`);
    console.log(`[server] env: ${process.env.NODE_ENV ?? 'development'}`);
  });
}

main().catch((err) => {
  console.error('[server] startup failed:', err);
  process.exit(1);
});

// Graceful shutdown
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('[server] shutting down...');
  try {
    getDownloadManager().shutdown();
    closeDatabase();
    console.log('[db] flushed and closed');
  } catch (err) {
    console.error('[server] shutdown error:', err);
  }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);