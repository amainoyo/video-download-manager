import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { api, thumbUrl } from '../api';
import { formatBytes, PLATFORM_NAMES, formatTime } from '../lib/utils';
import { StatusBadge } from '../components/StatusBadge';
import { ProgressBar } from '../components/ProgressBar';
import type { DashboardStats } from '../types';
import clsx from 'clsx';

function StatCard({
  title,
  value,
  hint,
  color = 'brand',
  icon,
}: {
  title: string;
  value: string | number;
  hint?: string;
  color?: 'brand' | 'emerald' | 'amber' | 'red' | 'slate';
  icon?: string;
}) {
  const colorMap = {
    brand: 'from-brand-500/10 to-brand-500/5 text-brand-600 dark:text-brand-300 border-brand-200 dark:border-brand-900',
    emerald: 'from-emerald-500/10 to-emerald-500/5 text-emerald-600 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900',
    amber: 'from-amber-500/10 to-amber-500/5 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-900',
    red: 'from-red-500/10 to-red-500/5 text-red-600 dark:text-red-300 border-red-200 dark:border-red-900',
    slate: 'from-slate-500/10 to-slate-500/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800',
  };
  return (
    <div className={clsx('card p-5 bg-gradient-to-br border', colorMap[color])}>
      <div className="flex items-start justify-between">
        <div className="text-sm font-medium opacity-80">{title}</div>
        {icon && <div className="text-xl opacity-70">{icon}</div>}
      </div>
      <div className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        {value}
      </div>
      {hint && <div className="mt-1 text-xs opacity-70">{hint}</div>}
    </div>
  );
}

export function Dashboard() {
  const { t: tr, lang } = useI18n();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);

  const refresh = async () => {
    try {
      const data = await api.getDashboard(days);
      setStats(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  if (!stats) {
    return (
      <div className="space-y-4">
        <div className="text-2xl font-bold">Dashboard</div>
        <div className="card p-12 text-center text-slate-400">{tr('common.loading')}</div>
      </div>
    );
  }

  const platformTotal = Object.values(stats.platformCounts).reduce(
    (a, b) => a + b,
    0
  );

  const maxDaily = Math.max(1, ...stats.dailyDownloads.map((d) => d.count));
  const tickStep = days <= 7 ? 1 : days <= 31 ? 5 : 10;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{tr('dash.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr('dash.sub')}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatCard title={tr('dash.todayTasks')} value={stats.todayTasks} icon="📋" color="brand" />
        <StatCard title={tr('dash.todayDone')} value={stats.todayCompleted} icon="✅" color="emerald" />
        <StatCard title={tr('dash.todayActive')} value={stats.todayDownloading} icon="⬇️" color="brand" />
        <StatCard title={tr('dash.todayFailed')} value={stats.todayFailed} icon="❌" color="red" />
        <StatCard
          title={tr('dash.totalBytes')}
          value={formatBytes(stats.totalDownloaded)}
          icon="💾"
          color="brand"
        />
        <StatCard title={tr('dash.totalTasks')} value={stats.totalTasks} icon="📊" color="slate" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Success rate */}
        <div className="card p-5">
          <div className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">
            {tr('dash.successRate')}
          </div>
          <div>
            <div className="text-5xl font-bold bg-gradient-to-br from-emerald-500 to-emerald-700 bg-clip-text text-transparent">
              {stats.successRate}%
            </div>
            <div className="mt-4">
              <ProgressBar
                value={stats.successRate}
                variant={stats.successRate >= 80 ? 'success' : stats.successRate >= 50 ? 'warning' : 'brand'}
                size="lg"
              />
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {tr('dash.successHint', { n: stats.totalTasks })}
              </div>
            </div>
          </div>
        </div>

        {/* Daily chart */}
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {tr('dash.trend', { n: days })}
              </div>
              <div className="flex gap-1">
                {[7, 30, 90].map((n) => (
                  <button
                    key={n}
                    className={clsx(
                      'px-2 py-0.5 rounded text-[11px]',
                      days === n
                        ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                    onClick={() => setDays(n)}
                  >
                    {tr('dash.dayUnit', { n })}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr('dash.trendTotal', { n: stats.dailyDownloads.reduce((a, b) => a + b.count, 0) })}
            </div>
          </div>
          <div className="flex items-end gap-1.5 h-32">
            {stats.dailyDownloads.map((d) => {
              const h = Math.max(4, (d.count / maxDaily) * 100);
              return (
                <div
                  key={d.date}
                  className="flex-1 h-full flex flex-col items-center justify-end group relative"
                >
                  <div
                    className={clsx(
                      'w-full rounded-t transition-all',
                      d.count > 0
                        ? 'bg-gradient-to-t from-brand-600 to-brand-400 group-hover:from-brand-700 group-hover:to-brand-500'
                        : 'bg-slate-200 dark:bg-slate-800'
                    )}
                    style={{ height: `${h}%` }}
                  />
                  <div className="absolute -top-7 px-1.5 py-0.5 rounded text-[10px] bg-slate-900 dark:bg-slate-700 text-white opacity-0 group-hover:opacity-100 transition pointer-events-none whitespace-nowrap">
                    {d.date.slice(5)} · {d.count} · {formatBytes(d.bytes)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex gap-1.5 mt-1.5 text-[10px] text-slate-400">
            {stats.dailyDownloads.map((d, i) => (
              <div
                key={d.date}
                className="flex-1 text-center whitespace-nowrap"
              >
                {i % tickStep === 0 || i === stats.dailyDownloads.length - 1
                  ? d.date.slice(5)
                  : ''}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Platform pie */}
        <div className="card p-5">
          <div className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-4">
            {tr('dash.byPlatform')}
          </div>
          {platformTotal === 0 ? (
            <div className="text-center text-slate-400 py-8 text-sm">{tr('dash.noDone')}</div>
          ) : (
            <div className="space-y-2.5">
              {(['youtube', 'bilibili', 'vimeo', 'x', 'tiktok', 'instagram'] as const).map(
                (p) => {
                  const c = stats.platformCounts[p] ?? 0;
                  const pct = platformTotal > 0 ? (c / platformTotal) * 100 : 0;
                  if (c === 0) return null;
                  const colorMap: Record<string, string> = {
                    youtube: 'bg-red-500',
                    bilibili: 'bg-pink-500',
                    vimeo: 'bg-cyan-500',
                    x: 'bg-slate-900 dark:bg-slate-200',
                    tiktok: 'bg-slate-700 dark:bg-slate-300',
                    instagram: 'bg-gradient-to-r from-yellow-400 via-pink-500 to-purple-600',
                  };
                  return (
                    <div key={p}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="flex items-center gap-2">
                          <span className={clsx('h-2 w-2 rounded-full', colorMap[p])} />
                          {PLATFORM_NAMES[p]}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {c} · {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={clsx('h-full rounded-full', colorMap[p])}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </div>

        {/* Recent tasks */}
        <div className="card p-5 lg:col-span-2">
          <div className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">
            {tr('dash.recent')}
          </div>
          {stats.recentTasks.length === 0 ? (
            <div className="text-center text-slate-400 py-8 text-sm">{tr('dash.noTasks')}</div>
          ) : (
            <div className="space-y-2">
              {stats.recentTasks.slice(0, 6).map((t) => (
                <div key={t.id} className="flex items-center gap-3 py-1.5">
                  {t.thumbnail ? (
                    <img
                      src={thumbUrl(t.thumbnail)}
                      alt=""
                      className="w-12 h-8 object-cover rounded bg-slate-200 dark:bg-slate-800"
                      onError={(e) =>
                        ((e.target as HTMLImageElement).style.display = 'none')
                      }
                    />
                  ) : (
                    <div className="w-12 h-8 rounded bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs">
                      🎬
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{t.title}</div>
                    <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{PLATFORM_NAMES[t.platform]}</span>
                      <span>·</span>
                      <span>{formatTime(t.createdAt)}</span>
                    </div>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}