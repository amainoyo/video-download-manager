import { useEffect, useMemo, useState } from 'react';
import { api, thumbUrl } from '../api';
import { toast } from '../hooks/useToast';
import {
  PLATFORM_NAMES,
  PLATFORM_COLORS,
  formatBytes,
  formatDate,
} from '../lib/utils';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import type { DownloadTask, Platform, TaskStatus } from '../types';
import clsx from 'clsx';

const PAGE_SIZE = 10;

const STATUS_OPTIONS: { value: '' | TaskStatus; label: string }[] = [
  { value: '', label: '全部状态' },
  { value: 'completed', label: '已完成' },
  { value: 'failed', label: '失败' },
  { value: 'cancelled', label: '已取消' },
];

const PLATFORM_OPTIONS: { value: '' | Platform; label: string }[] = [
  { value: '', label: '全部平台' },
  ...(['youtube', 'bilibili', 'vimeo', 'x', 'tiktok', 'instagram'] as const).map(
    (p) => ({ value: p, label: PLATFORM_NAMES[p] })
  ),
];

type SortKey = 'created' | 'completed';

export function History() {
  const [items, setItems] = useState<DownloadTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | TaskStatus>('');
  const [platform, setPlatform] = useState<'' | Platform>('');
  const [sortBy, setSortBy] = useState<SortKey>('created');
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<DownloadTask | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const { items } = await api.listTasks({ limit: 500 });
      setItems(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    let list = items;
    if (status) list = list.filter((t) => t.status === status);
    if (platform) list = list.filter((t) => t.platform === platform);
    if (search) {
      const s = search.toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(s) ||
          t.url.toLowerCase().includes(s)
      );
    }
    return list.sort((a, b) => {
      const av = sortBy === 'completed' ? (a.completedAt ?? a.createdAt) : a.createdAt;
      const bv = sortBy === 'completed' ? (b.completedAt ?? b.createdAt) : b.createdAt;
      return bv - av;
    });
  }, [items, status, platform, search, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pageCount);
  const pageRows = filtered.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const handleRemove = async (task: DownloadTask, deleteFile = false) => {
    try {
      await api.remove(task.id, deleteFile);
      toast('success', deleteFile ? '任务和文件已删除' : '已删除');
      refresh();
    } catch (err: any) {
      toast('error', err.message ?? '删除失败');
    }
    setConfirm(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">下载历史</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          搜索、筛选和清理历史下载记录
        </p>
      </div>

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2">
          <label className="label">搜索</label>
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="按标题或 URL 搜索..."
            className="input"
          />
        </div>
        <div>
          <label className="label">平台</label>
          <select
            className="input"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value as '' | Platform);
              setPage(1);
            }}
          >
            {PLATFORM_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">状态</label>
          <select
            className="input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as '' | TaskStatus);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <span>排序：</span>
          <button
            className={clsx(
              'px-2.5 py-1 rounded-md text-xs',
              sortBy === 'created'
                ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
            onClick={() => {
              setSortBy('created');
              setPage(1);
            }}
          >
            按创建时间
          </button>
          <button
            className={clsx(
              'px-2.5 py-1 rounded-md text-xs',
              sortBy === 'completed'
                ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
            onClick={() => {
              setSortBy('completed');
              setPage(1);
            }}
          >
            按完成时间
          </button>
          <span className="ml-auto text-xs">{filtered.length} 条记录</span>
        </div>
      </div>

      <div className="card overflow-hidden">
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left px-4 py-3">视频</th>
                <th className="text-left px-4 py-3">平台</th>
                <th className="text-left px-4 py-3">大小</th>
                <th className="text-left px-4 py-3">状态</th>
                <th className="text-left px-4 py-3">时间</th>
                <th className="text-right px-4 py-3">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-400">
                    加载中...
                  </td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-400">
                    暂无记录
                  </td>
                </tr>
              )}
              {pageRows.map((t) => (
                <tr key={t.id} className="table-row">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {t.thumbnail ? (
                        <img
                          src={thumbUrl(t.thumbnail)}
                          alt={t.title}
                          className="w-16 h-9 object-cover rounded bg-slate-200 dark:bg-slate-800"
                          onError={(e) =>
                            ((e.target as HTMLImageElement).style.display = 'none')
                          }
                        />
                      ) : (
                        <div className="w-16 h-9 rounded bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs">
                          🎬
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-sm truncate max-w-xs" title={t.title}>
                          {t.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs" title={t.filePath ?? t.url}>
                          {t.filePath ?? t.url}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={clsx('badge text-white', PLATFORM_COLORS[t.platform])}
                    >
                      {PLATFORM_NAMES[t.platform]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {formatBytes(t.totalBytes || 0)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                    <div>创建：{formatDate(t.createdAt)}</div>
                    {t.completedAt && <div>完成：{formatDate(t.completedAt)}</div>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      className="btn-ghost text-xs text-red-600 dark:text-red-400"
                      onClick={() => setConfirm(t)}
                    >
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {pageRows.map((t) => (
            <div key={t.id} className="p-3 flex gap-3">
              {t.thumbnail ? (
                <img
                  src={thumbUrl(t.thumbnail)}
                  alt=""
                  className="w-20 h-12 object-cover rounded bg-slate-200 dark:bg-slate-800"
                />
              ) : (
                <div className="w-20 h-12 rounded bg-slate-200 dark:bg-slate-800 flex items-center justify-center">
                  🎬
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{t.title}</div>
                <div className="flex flex-wrap gap-1 mt-1">
                  <span className={clsx('badge text-white text-[10px]', PLATFORM_COLORS[t.platform])}>
                    {PLATFORM_NAMES[t.platform]}
                  </span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  {formatBytes(t.totalBytes || 0)} · {formatDate(t.createdAt)}
                </div>
              </div>
              <button
                className="text-red-500 text-xs"
                onClick={() => setConfirm(t)}
              >
                删除
              </button>
            </div>
          ))}
          {!loading && filtered.length === 0 && (
            <div className="text-center py-12 text-slate-400">暂无记录</div>
          )}
        </div>
      </div>

      <Pagination
        page={cur}
        pageCount={pageCount}
        total={filtered.length}
        pageSize={PAGE_SIZE}
        onChange={(p) => {
          setPage(p);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="删除历史记录"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setConfirm(null)}>
              取消
            </button>
            <button
              className="btn-danger"
              onClick={() => confirm && handleRemove(confirm, false)}
            >
              仅删除记录
            </button>
            <button
              className="btn-danger"
              onClick={() => confirm && handleRemove(confirm, true)}
            >
              删除记录和文件
            </button>
          </>
        }
      >
        <p className="text-sm">
          确定要删除 "<strong>{confirm?.title}</strong>" 吗？
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          「仅删除记录」仅从历史中移除，<strong>不会</strong>影响实际视频文件。
        </p>
      </Modal>
    </div>
  );
}