import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import path from 'path';
import fs from 'fs';
import { DownloadTask, Settings } from '../types';

let SQL: SqlJsStatic | null = null;
let db: Database | null = null;
let dbFilePath: string = '';
let flushTimer: NodeJS.Timeout | null = null;
let dirty = false;

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (SQL) return SQL;
  // Resolve dist dir from node_modules location
  const distDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
  SQL = await initSqlJs({
    locateFile: (file: string) => path.join(distDir, file),
  });
  return SQL;
}

export async function initDatabase(dbPath: string): Promise<Database> {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const SqlLib = await loadSqlJs();

  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SqlLib.Database(buffer);
  } else {
    db = new SqlLib.Database();
  }

  dbFilePath = dbPath;

  db.run(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      platform TEXT NOT NULL,
      title TEXT NOT NULL,
      uploader TEXT,
      thumbnail TEXT,
      duration INTEGER,
      quality TEXT NOT NULL,
      format TEXT NOT NULL,
      status TEXT NOT NULL,
      progress REAL DEFAULT 0,
      speed REAL DEFAULT 0,
      downloaded_bytes INTEGER DEFAULT 0,
      total_bytes INTEGER DEFAULT 0,
      eta INTEGER DEFAULT 0,
      file_path TEXT,
      error_message TEXT,
      error_code TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      started_at INTEGER,
      completed_at INTEGER,
      retry_count INTEGER DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at);
    CREATE INDEX IF NOT EXISTS idx_tasks_platform ON tasks(platform);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Column migrations for pre-existing databases
  try {
    db.run('ALTER TABLE tasks ADD COLUMN retry_count INTEGER DEFAULT 0');
  } catch {
    /* column already exists */
  }

  // Default settings
  const defaults: Record<string, string> = {
    defaultQuality: '1080p',
    defaultFormat: 'mp4',
    maxConcurrent: '3',
    defaultDownloadDir: './downloads',
    maxDownloadSpeed: '0',
    requestTimeout: '30000',
    retryAttempts: '3',
    theme: 'system',
    // PROXY_URL env can seed the initial proxy; users then edit it in Settings
    proxyUrl: process.env.PROXY_URL ?? '',
    notifyWebhook: process.env.NOTIFY_WEBHOOK ?? '',
    notifyDesktop: '',
    filenameTemplate: '%(title)s [%(id)s].%(ext)s',
  };

  for (const [k, v] of Object.entries(defaults)) {
    db.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [k, v]);
  }

  flush();
  return db;
}

export function getDb(): Database {
  if (!db) throw new Error('Database not initialized');
  return db;
}

export function flush(): void {
  if (!db) return;
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (!db || !dirty) return;
    try {
      const data = db.export();
      fs.writeFileSync(dbFilePath, Buffer.from(data));
      dirty = false;
    } catch (err) {
      console.error('[db] flush failed:', err);
    }
  }, 200);
}

export function closeDatabase(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  flushSync();
  if (db) {
    db.close();
    db = null;
  }
}

function flushSync(): void {
  if (!db) return;
  try {
    const data = db.export();
    fs.writeFileSync(dbFilePath, Buffer.from(data));
    dirty = false;
  } catch (err) {
    console.error('[db] sync flush failed:', err);
  }
}

// --- Task CRUD ---

function rowToTask(row: any): DownloadTask {
  return {
    id: row.id,
    url: row.url,
    platform: row.platform,
    title: row.title,
    uploader: row.uploader,
    thumbnail: row.thumbnail,
    duration: row.duration,
    quality: row.quality,
    format: row.format,
    status: row.status,
    progress: row.progress ?? 0,
    speed: row.speed ?? 0,
    downloadedBytes: row.downloaded_bytes ?? 0,
    totalBytes: row.total_bytes ?? 0,
    eta: row.eta ?? 0,
    filePath: row.file_path,
    errorMessage: row.error_message,
    errorCode: row.error_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    retryCount: row.retry_count ?? 0,
  };
}

export function insertTask(task: DownloadTask): void {
  getDb().run(
    `INSERT INTO tasks (
      id, url, platform, title, uploader, thumbnail, duration,
      quality, format, status, progress, speed,
      downloaded_bytes, total_bytes, eta, file_path,
      error_message, error_code,
      created_at, updated_at, started_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      task.id,
      task.url,
      task.platform,
      task.title,
      task.uploader ?? null,
      task.thumbnail ?? null,
      task.duration ?? null,
      task.quality,
      task.format,
      task.status,
      task.progress,
      task.speed,
      task.downloadedBytes,
      task.totalBytes,
      task.eta,
      task.filePath ?? null,
      task.errorMessage ?? null,
      task.errorCode ?? null,
      task.createdAt,
      task.updatedAt,
      task.startedAt ?? null,
      task.completedAt ?? null,
    ]
  );
  flush();
}

const COL_MAP: Record<string, string> = {
  url: 'url',
  platform: 'platform',
  title: 'title',
  uploader: 'uploader',
  thumbnail: 'thumbnail',
  duration: 'duration',
  quality: 'quality',
  format: 'format',
  status: 'status',
  progress: 'progress',
  speed: 'speed',
  downloadedBytes: 'downloaded_bytes',
  totalBytes: 'total_bytes',
  eta: 'eta',
  filePath: 'file_path',
  errorMessage: 'error_message',
  errorCode: 'error_code',
  startedAt: 'started_at',
  completedAt: 'completed_at',
  retryCount: 'retry_count',
};

export function updateTask(
  id: string,
  patch: Partial<Omit<DownloadTask, 'id'>>
): void {
  const fields: string[] = [];
  const values: (string | number | null)[] = [];

  for (const [key, col] of Object.entries(COL_MAP)) {
    if (key in patch) {
      fields.push(`${col} = ?`);
      values.push(((patch as any)[key] ?? null) as string | number | null);
    }
  }

  fields.push('updated_at = ?');
  values.push(Date.now());

  values.push(id);
  getDb().run(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ?`, values);
  flush();
}

export function getTask(id: string): DownloadTask | null {
  const result = getDb().exec('SELECT * FROM tasks WHERE id = ?', [id]);
  if (!result[0]) return null;
  const cols = result[0].columns;
  const row: any = {};
  for (let i = 0; i < cols.length; i++) row[cols[i]] = result[0].values[0][i];
  return rowToTask(row);
}

export function deleteTask(id: string): void {
  getDb().run('DELETE FROM tasks WHERE id = ?', [id]);
  flush();
}

export interface ListTaskOptions {
  status?: string;
  platform?: string;
  search?: string;
  orderBy?: 'created_at' | 'updated_at' | 'completed_at';
  order?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
}

function execQuery(sql: string, params: (string | number)[]): any[] {
  const result = getDb().exec(sql, params);
  if (!result[0]) return [];
  const cols = result[0].columns;
  return result[0].values.map((values) => {
    const row: any = {};
    for (let i = 0; i < cols.length; i++) row[cols[i]] = values[i];
    return row;
  });
}

export function listTasks(opts: ListTaskOptions = {}): DownloadTask[] {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (opts.status) {
    where.push('status = ?');
    params.push(opts.status);
  }
  if (opts.platform) {
    where.push('platform = ?');
    params.push(opts.platform);
  }
  if (opts.search) {
    where.push('(title LIKE ? OR url LIKE ?)');
    params.push(`%${opts.search}%`, `%${opts.search}%`);
  }

  const orderBy = opts.orderBy ?? 'created_at';
  const order = opts.order ?? 'DESC';
  const limit = opts.limit ?? 100;
  const offset = opts.offset ?? 0;

  // Whitelist order columns/direction (they are interpolated, not bound)
  const ALLOWED_ORDER_BY = ['created_at', 'updated_at', 'completed_at'];
  const safeOrderBy = ALLOWED_ORDER_BY.includes(orderBy) ? orderBy : 'created_at';
  const safeOrder = order === 'ASC' ? 'ASC' : 'DESC';

  const sql = `
    SELECT * FROM tasks
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${safeOrderBy} ${safeOrder}
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);
  return execQuery(sql, params).map(rowToTask);
}

export function countTasks(filter?: {
  status?: string;
  platform?: string;
  search?: string;
}): number {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filter?.status) {
    where.push('status = ?');
    params.push(filter.status);
  }
  if (filter?.platform) {
    where.push('platform = ?');
    params.push(filter.platform);
  }
  if (filter?.search) {
    where.push('(title LIKE ? OR url LIKE ?)');
    params.push(`%${filter.search}%`, `%${filter.search}%`);
  }
  const sql = `SELECT COUNT(*) AS c FROM tasks ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const rows = execQuery(sql, params);
  return rows[0]?.c ?? 0;
}

export function getTasksByStatuses(statuses: string[]): DownloadTask[] {
  if (statuses.length === 0) return [];
  const placeholders = statuses.map(() => '?').join(',');
  return execQuery(
    `SELECT * FROM tasks WHERE status IN (${placeholders})`,
    statuses
  ).map(rowToTask);
}

// --- Settings ---

export function getSetting<K extends keyof Settings>(key: K): Settings[K] {
  const rows = execQuery('SELECT value FROM settings WHERE key = ?', [key]);
  if (!rows[0]) return '' as any;
  const value = rows[0].value;
  switch (key) {
    case 'maxConcurrent':
    case 'requestTimeout':
    case 'retryAttempts':
    case 'maxDownloadSpeed':
      return Number(value) as Settings[K];
    default:
      return value as Settings[K];
  }
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  getDb().run(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    [key, String(value)]
  );
  flush();
}

export function getAllSettings(): Settings {
  return {
    defaultQuality: getSetting('defaultQuality'),
    defaultFormat: getSetting('defaultFormat'),
    maxConcurrent: getSetting('maxConcurrent'),
    defaultDownloadDir: getSetting('defaultDownloadDir'),
    maxDownloadSpeed: getSetting('maxDownloadSpeed'),
    requestTimeout: getSetting('requestTimeout'),
    retryAttempts: getSetting('retryAttempts'),
    notifyWebhook: getSetting('notifyWebhook'),
    notifyDesktop: getSetting('notifyDesktop'),
    filenameTemplate: getSetting('filenameTemplate'),
    theme: getSetting('theme'),
    proxyUrl: getSetting('proxyUrl'),
  };
}