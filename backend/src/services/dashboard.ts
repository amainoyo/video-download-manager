import { getDb } from './database';
import { listTasks } from './database';
import { DashboardStats, DailyDownload, Platform } from '../types';

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function queryCount(sql: string, params: (string | number)[] = []): number {
  const res = getDb().exec(sql, params);
  if (!res[0]) return 0;
  const cols = res[0].columns;
  const vals = res[0].values[0];
  for (let i = 0; i < cols.length; i++) {
    if (cols[i] === 'c') return Number(vals[i]) || 0;
  }
  return 0;
}

function querySum(sql: string, params: (string | number)[] = []): number {
  const res = getDb().exec(sql, params);
  if (!res[0]) return 0;
  const cols = res[0].columns;
  const vals = res[0].values[0];
  for (let i = 0; i < cols.length; i++) {
    if (cols[i] === 'bytes') return Number(vals[i]) || 0;
  }
  return 0;
}

export function getDashboardStats(days = 30): DashboardStats {
  const span = Math.min(365, Math.max(7, Math.round(days)));
  const todayStart = startOfToday();

  const todayTasks = queryCount(`SELECT COUNT(*) AS c FROM tasks WHERE created_at >= ?`, [todayStart]);
  const todayCompleted = queryCount(
    `SELECT COUNT(*) AS c FROM tasks WHERE created_at >= ? AND status = 'completed'`,
    [todayStart]
  );
  const todayDownloading = queryCount(
    `SELECT COUNT(*) AS c FROM tasks WHERE status IN ('downloading','parsing','waiting')`
  );
  const todayFailed = queryCount(
    `SELECT COUNT(*) AS c FROM tasks WHERE created_at >= ? AND status = 'failed'`,
    [todayStart]
  );
  const totalDownloaded = querySum(
    `SELECT COALESCE(SUM(total_bytes), 0) AS bytes FROM tasks WHERE status = 'completed'`
  );
  const totalTasks = queryCount(`SELECT COUNT(*) AS c FROM tasks`);
  const totalCompleted = queryCount(
    `SELECT COUNT(*) AS c FROM tasks WHERE status = 'completed'`
  );

  const successRate = totalTasks > 0 ? Math.round((totalCompleted / totalTasks) * 100) : 0;

  // Platform counts
  const platformRes = getDb().exec(
    `SELECT platform, COUNT(*) AS c FROM tasks WHERE status = 'completed' GROUP BY platform`
  );
  const platformCounts: Record<Platform, number> = {
    youtube: 0,
    bilibili: 0,
    vimeo: 0,
    x: 0,
    tiktok: 0,
    instagram: 0,
    unknown: 0,
  };
  if (platformRes[0]) {
    const cols = platformRes[0].columns;
    const idxP = cols.indexOf('platform');
    const idxC = cols.indexOf('c');
    for (const vals of platformRes[0].values) {
      const p = vals[idxP] as Platform;
      const c = Number(vals[idxC]);
      if (p in platformCounts) platformCounts[p] = c;
    }
  }

  // Recent tasks
  const recentTasks = listTasks({ limit: 8, orderBy: 'created_at', order: 'DESC' });

  // Daily downloads (last N days) — bucket by LOCAL date so today shows up.
  const since = Date.now() - span * 86400 * 1000;
  const localOffsetSec = -new Date().getTimezoneOffset() * 60;
  const localMod = (localOffsetSec >= 0 ? '+' : '-') +
    String(Math.floor(Math.abs(localOffsetSec) / 3600)).padStart(2, '0') + ':' +
    String(Math.abs(localOffsetSec) % 3600 / 60).padStart(2, '0');
  const dailyRes = getDb().exec(
    `SELECT
       strftime('%Y-%m-%d', created_at/1000, 'unixepoch', ?) AS date,
       COUNT(*) AS count,
       COALESCE(SUM(total_bytes), 0) AS bytes
     FROM tasks
     WHERE created_at >= ? AND status = 'completed'
     GROUP BY date
     ORDER BY date ASC`,
    [localMod, since]
  );
  const dailyMap = new Map<string, { count: number; bytes: number }>();
  if (dailyRes[0]) {
    const cols = dailyRes[0].columns;
    const idxD = cols.indexOf('date');
    const idxCount = cols.indexOf('count');
    const idxBytes = cols.indexOf('bytes');
    for (const v of dailyRes[0].values) {
      const d = String(v[idxD]);
      dailyMap.set(d, {
        count: Number(v[idxCount]) || 0,
        bytes: Number(v[idxBytes]) || 0,
      });
    }
  }

  const dailyDownloads: DailyDownload[] = [];
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(12, 0, 0, 0); // avoid DST/rounding edge cases
    d.setDate(d.getDate() - i);
    // Format in LOCAL date (not UTC) so keys match the SQL local bucketing
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const row = dailyMap.get(key);
    dailyDownloads.push({
      date: key,
      count: row?.count ?? 0,
      bytes: row?.bytes ?? 0,
    });
  }

  return {
    todayTasks,
    todayCompleted,
    todayDownloading,
    todayFailed,
    totalDownloaded,
    totalTasks,
    successRate,
    platformCounts,
    recentTasks,
    dailyDownloads,
  };
}