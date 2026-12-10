import { useCallback, useEffect, useState } from 'react';
import { api, thumbUrl } from '../api';
import { toast } from '../hooks/useToast';
import { useI18n, useErrText } from '../i18n';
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

const STATUS_VALUES: ('' | TaskStatus)[] = ['', 'completed', 'failed', 'cancelled'];

const PLATFORM_VALUES: ('' | Platform)[] = [
  '',
  'youtube',
  'bilibili',
  'vimeo',
  'x',
  'tiktok',
  'instagram',
];

type SortKey = 'created' | 'completed';
const PAGE_SIZE = 10;

export function History() {
  const { t: tr } = useI18n();
  const errText = useErrText();
  const [items, setItems] = useState<DownloadTask[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<'' | TaskStatus>('');
  const [platform, setPlatform] = useState<'' | Platform>('');
  const [sortBy, setSortBy] = useState<SortKey>('created');
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<DownloadTask | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState<
    | { label: string; ids?: string[]; status?: string }
    | null
  >(null);
  const [bulkDeleteFile, setBulkDeleteFile] = useState(false);

  // selection is page-scoped; clear it whenever the visible page changes
  useEffect(() => {
    setSelected(new Set());
  }, [page, status, platform, debouncedSearch, sortBy]);

  const allSelected = items.length > 0 && items.every((t) => selected.has(t.id));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(items.map((t) => t.id)));
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const runBulkDelete = async () => {
    if (!bulkConfirm) return;
    try {
      const r = await api.bulkDelete({
        ids: bulkConfirm.ids,
        status: bulkConfirm.status,
        deleteFile: bulkDeleteFile,
      });
      toast('success', tr('his.deletedMsg', { n: r.deleted }) + (bulkDeleteFile ? tr('his.inclFiles') : ''));
    } catch (err: any) {
      toast('error', errText(err, 'his.bulkFail'));
    }
    setBulkConfirm(null);
    setBulkDeleteFile(false);
    setSelected(new Set());
    load();
  };

  // debounce search input → server query
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(id);
  }, [search]);

  // any filter/sort change resets to page 1
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, platform, sortBy]);

  const load = useCallback(async () => {
    try {
      const { items, total } = await api.listTasks({
        status: status || undefined,
        platform: platform || undefined,
        search: debouncedSearch || undefined,
        orderBy: sortBy === 'completed' ? 'completed_at' : 'created_at',
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      setItems(items);
      setTotal(total);
    } finally {
      setLoading(false);
    }
  }, [status, platform, debouncedSearch, sortBy, page]);

  useEffect(() => {
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, [load]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const cur = Math.min(page, pageCount);

  const handleRemove = async (task: DownloadTask, deleteFile = false) => {
    try {
      await api.remove(task.id, deleteFile);
      toast('success', deleteFile ? tr('his.taskFileDel') : tr('his.delOk'));
      load();
    } catch (err: any) {
      toast('error', errText(err, 'his.delFail'));
    }
    setConfirm(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{tr('his.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr('his.sub')}
        </p>
      </div>

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2">
          <label className="label">{tr('his.search')}</label>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('his.searchPh')}
            className="input"
          />
        </div>
        <div>
          <label className="label">{tr('his.colPlatform')}</label>
          <select
            className="input"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as '' | Platform)}
          >
            {PLATFORM_VALUES.map((v) => (
              <option key={v} value={v}>
                {v === '' ? tr('his.allPlatform') : PLATFORM_NAMES[v]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">{tr('his.colStatus')}</label>
          <select
            className="input"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | TaskStatus)}
          >
            {STATUS_VALUES.map((v) => (
              <option key={v} value={v}>
                {v === '' ? tr('his.allStatus') : tr(`st.${v}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <span>{tr('his.sort')}</span>
          <button
            className={clsx(
              'px-2.5 py-1 rounded-md text-xs',
              sortBy === 'created'
                ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
            onClick={() => setSortBy('created')}
          >
            {tr('his.sortCreated')}
          </button>
          <button
            className={clsx(
              'px-2.5 py-1 rounded-md text-xs',
              sortBy === 'completed'
                ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
            onClick={() => setSortBy('completed')}
          >
            {tr('his.sortCompleted')}
          </button>
          <span className="ml-auto text-xs">{tr('his.records', { n: total })}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          className="btn-secondary text-xs !py-1.5 !px-3"
          href={api.exportUrl('csv', { status: status || undefined, platform: platform || undefined, search: debouncedSearch || undefined })}
          download
        >
          📄 {tr('his.exportCsv')}
        </a>
        <a
          className="btn-secondary text-xs !py-1.5 !px-3"
          href={api.exportUrl('json', { status: status || undefined, platform: platform || undefined, search: debouncedSearch || undefined })}
          download
        >
          🗂 {tr('his.exportJson')}
        </a>
        <span className="flex-1" />
        <button
          className="btn-ghost text-xs !py-1.5 !px-3 text-red-600 dark:text-red-400"
          onClick={() => setBulkConfirm({ label: tr('his.allCompleted'), status: 'completed' })}
        >
          🧹 {tr('his.clearDone')}
        </button>
        <button
          className="btn-ghost text-xs !py-1.5 !px-3 text-red-600 dark:text-red-400"
          onClick={() => setBulkConfirm({ label: tr('filter.failed'), status: 'failed' })}
        >
          🧹 {tr('his.clearFailed')}
        </button>
        {selected.size > 0 && (
          <button
            className="btn-danger text-xs !py-1.5 !px-3"
            onClick={() =>
              setBulkConfirm({
                label: tr('his.selN', { n: selected.size }),
                ids: [...selected],
              })
            }
          >
            🗑 {tr('his.deleteSel', { n: selected.size })}
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    className="accent-brand-600 w-4 h-4"
                    checked={allSelected}
                    onChange={toggleAll}
                  />
                </th>
                <th className="text-left px-4 py-3">{tr('his.colVideo')}</th>
                <th className="text-left px-4 py-3">{tr('his.colPlatform')}</th>
                <th className="text-left px-4 py-3">{tr('his.colSize')}</th>
                <th className="text-left px-4 py-3">{tr('his.colStatus')}</th>
                <th className="text-left px-4 py-3">{tr('his.colTime')}</th>
                <th className="text-right px-4 py-3">{tr('his.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-400">
                    {tr('common.loading')}
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-400">
                    {tr('his.empty')}
                  </td>
                </tr>
              )}
              {items.map((t) => (
                <tr key={t.id} className="table-row">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      className="accent-brand-600 w-4 h-4"
                      checked={selected.has(t.id)}
                      onChange={() => toggleOne(t.id)}
                    />
                  </td>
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
                    <div>{tr('his.createdLabel')}{formatDate(t.createdAt)}</div>
                    {t.completedAt && <div>{tr('his.doneLabel')}{formatDate(t.completedAt)}</div>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      className="btn-ghost text-xs text-red-600 dark:text-red-400"
                      onClick={() => setConfirm(t)}
                    >
                      {tr('common.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((t) => (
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
                {tr('common.delete')}
              </button>
            </div>
          ))}
          {!loading && items.length === 0 && (
            <div className="text-center py-12 text-slate-400">{tr('his.empty')}</div>
          )}
        </div>
      </div>

      <Pagination
        page={cur}
        pageCount={pageCount}
        total={total}
        pageSize={PAGE_SIZE}
        onChange={(p) => {
          setPage(p);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={tr('his.delHistTitle')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setConfirm(null)}>
              {tr('common.cancel')}
            </button>
            <button
              className="btn-danger"
              onClick={() => confirm && handleRemove(confirm, false)}
            >
              {tr('his.delRecordOnly')}
            </button>
            <button
              className="btn-danger"
              onClick={() => confirm && handleRemove(confirm, true)}
            >
              {tr('his.delRecordAndFile')}
            </button>
          </>
        }
      >
        <p className="text-sm">
          {tr('his.delConfirm', { title: confirm?.title ?? '' })}
        </p>
      </Modal>

      <Modal
        open={!!bulkConfirm}
        onClose={() => setBulkConfirm(null)}
        title={tr('his.bulkTitle')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setBulkConfirm(null)}>
              {tr('common.cancel')}
            </button>
            <button className="btn-danger" onClick={runBulkDelete}>
              {tr('his.bulkConfirm')}
            </button>
          </>
        }
      >
        <p className="text-sm">
          {tr('his.bulkHint', { label: bulkConfirm?.label ?? '' })}
        </p>
        <label className="flex items-center gap-2 mt-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            className="accent-brand-600 w-4 h-4"
            checked={bulkDeleteFile}
            onChange={(e) => setBulkDeleteFile(e.target.checked)}
          />
          {tr('his.bulkWithFiles')}
        </label>
      </Modal>
    </div>
  );
}
