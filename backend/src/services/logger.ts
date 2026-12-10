import fs from 'fs';
import path from 'path';

/**
 * Lightweight rotating console tee: every console.log/warn/error additionally
 * appends to `LOG_DIR/app-YYYY-MM-DD.log` (daily file, old files pruned after
 * LOG_KEEP_DAYS days). Stdout output is unchanged, so Docker logs still work.
 */

const LOG_DIR = process.env.LOG_DIR || path.join(process.cwd(), 'data', 'logs');
const KEEP_DAYS = Math.max(1, Number(process.env.LOG_KEEP_DAYS ?? 14));

let currentDay = '';
let stream: fs.WriteStream | null = null;

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function pruneOldLogs(): void {
  try {
    const cutoff = Date.now() - KEEP_DAYS * 86400_000;
    for (const f of fs.readdirSync(LOG_DIR)) {
      if (!/^app-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
      const full = path.join(LOG_DIR, f);
      const dayPart = f.slice(4, 14);
      if (new Date(dayPart + 'T23:59:59').getTime() < cutoff) fs.unlinkSync(full);
    }
  } catch {
    /* best-effort */
  }
}

function getStream(): fs.WriteStream | null {
  const day = today();
  if (day !== currentDay || !stream) {
    try {
      stream?.end();
      fs.mkdirSync(LOG_DIR, { recursive: true });
      stream = fs.createWriteStream(path.join(LOG_DIR, `app-${day}.log`), { flags: 'a' });
      stream.on('error', () => {
        stream = null;
      });
      currentDay = day;
      pruneOldLogs();
    } catch {
      stream = null;
    }
  }
  return stream;
}

function fmt(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.stack ?? arg.message;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

export function initLogger(): void {
  const orig = {
    log: console.log.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };
  const tee =
    (kind: string, raw: (...args: unknown[]) => void) =>
    (...args: unknown[]) => {
      raw(...args);
      try {
        const s = getStream();
        if (s) s.write(`[${new Date().toISOString()}] [${kind}] ${args.map(fmt).join(' ')}\n`);
      } catch {
        /* never break the app because of logging */
      }
    };
  console.log = tee('log', orig.log);
  console.warn = tee('warn', orig.warn);
  console.error = tee('error', orig.error);
  console.log(`[logger] file logs → ${LOG_DIR} (keep ${KEEP_DAYS}d)`);
}
