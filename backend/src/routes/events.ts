import { Router, Request, Response } from 'express';
import { getDownloadManager } from '../services/downloadManager';
import { DownloadTask } from '../types';

export const eventsRouter = Router();

eventsRouter.get('/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const mgr = getDownloadManager();
  // Each SSE connection registers listeners; allow many concurrent viewers
  mgr.setMaxListeners(0);
  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Initial ping
  send('connected', { time: Date.now() });

  const onUpdate = (task: DownloadTask) => send('task:update', task);
  const onProgress = (task: DownloadTask) => send('task:progress', task);

  mgr.on('task:update', onUpdate);
  mgr.on('task:progress', onProgress);

  const interval = setInterval(() => {
    res.write(`: ping ${Date.now()}\n\n`);
  }, 15000);

  req.on('close', () => {
    clearInterval(interval);
    mgr.off('task:update', onUpdate);
    mgr.off('task:progress', onProgress);
  });
});