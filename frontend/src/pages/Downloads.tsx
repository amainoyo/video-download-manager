import { useMemo, useState } from 'react';
import { useTasks } from '../hooks/useTasks';
import { api, thumbUrl } from '../api';
import { toast } from '../hooks/useToast';
import {
  PLATFORM_NAMES,
  PLATFORM_COLORS,
  formatBytes,
  formatSpeed,
  formatEta,
  formatTime,
} from '../lib/utils';
import { StatusBadge } from '../components/StatusBadge';
import { ProgressBar } from '../components/ProgressBar';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { useI18n, useLocalizeError, useErrText } from '../i18n';
import type { DownloadTask, TaskStatus } from '../types';
import clsx from 'clsx';

const PAGE_SIZE = 10;

const FILTERS: ('all' | TaskStatus)[] = [
  'all',
  'downloading',
  'waiting',
  'paused',
  'failed',
];

export function Downloads() {
  const { t: tr } = useI18n();
  const errText = useErrText();
  const { tasks, refresh, remove, upsert } = useTasks();
  const [filter, setFilter] = useState<'all' | TaskStatus>('all');
  const [page, setPage] = useState(1);
  const [confirmRemove, setConfirmRemove] = useState<DownloadTask | null>(null);
  const [bulkClear, setBulkClear] = useState<'completed' | 'failed' | null>(null);

  const runBulkClear = async () => {
    if (!bulkClear) return;
    try {
      const r = await api.bulkDelete({ status: bulkClear });
      toast('success', tr('dl.clearedN', { n: r.deleted }));
      refresh();
    } catch (err: any) {
      toast('error', errText(err, 'dl.clearFail'));
    }
    setBulkClear(null);
  };

  const filtered = useMemo(() => {
    if (filter === 'all') return tasks;
    return tasks.filter((t) =>
      filter === 'downloading'
        ? t.status === 'downloading' || t.status === 'parsing'
        : t.status === filter
    );
  }, [tasks, filter]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: tasks.length };
    for (const t of tasks) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [tasks]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pageCount);
  const pageRows = filtered.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const handleAction = async (
    fn: () => Promise<DownloadTask | { removed: true } | undefined>,
    errorMsg: string,
    successMsg?: string
  ) => {
    try {
      const result = await fn();
      if (successMsg) toast('success', successMsg);
      if (result && 'id' in result) upsert(result);
      refresh();
    } catch (err: any) {
      toast('error', err.message ?? errorMsg);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{tr('dl.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr('dl.sub')}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 items-center">
          {(counts.completed ?? 0) > 0 && (
            <button
              className="btn-ghost text-xs !py-1.5 !px-3 text-red-600 dark:text-red-400"
              onClick={() => setBulkClear('completed')}
            >
              🧹 {tr('dl.clearDone')}
            </button>
          )}
          {(counts.failed ?? 0) > 0 && (
            <button
              className="btn-ghost text-xs !py-1.5 !px-3 text-red-600 dark:text-red-400"
              onClick={() => setBulkClear('failed')}
            >
              🧹 {tr('dl.clearFailed')}
            </button>
          )}
          {FILTERS.map((fv) => (
            <button
              key={fv}
              onClick={() => {
                setFilter(fv);
                setPage(1);
              }}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition',
                filter === fv
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              )}
            >
              {fv === 'all' ? tr('filter.all') : tr(`st.${fv}`)}
              <span className="ml-1.5 opacity-70">
                {fv === 'all'
                  ? counts.all ?? 0
                  : fv === 'downloading'
                  ? (counts.downloading ?? 0) + (counts.parsing ?? 0)
                  : counts[fv] ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 && (
          <div className="card p-12 text-center">
            <div className="text-5xl mb-3">📭</div>
            <div className="font-medium">{tr('dl.empty')}</div>
            <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {tr('dl.emptyHint')}
            </div>
          </div>
        )}
        {pageRows.map((t) => (
          <TaskRow
            key={t.id}
            task={t}
            onAction={handleAction}
            onRemove={() => setConfirmRemove(t)}
          />
        ))}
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
        open={!!confirmRemove}
        onClose={() => setConfirmRemove(null)}
        title={tr('dl.delTitle')}
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setConfirmRemove(null)}
            >
              {tr('common.cancel')}
            </button>
            <button
              className="btn-danger"
              onClick={async () => {
                if (!confirmRemove) return;
                try {
                  await api.remove(confirmRemove.id);
                  remove(confirmRemove.id);
                  toast('success', tr('dl.taskDeleted'));
                } catch (err: any) {
                  toast('error', errText(err, 'his.delFail'));
                }
                setConfirmRemove(null);
              }}
            >
              {tr('dl.delKeepFile')}
            </button>
            <button
              className="btn-danger"
              onClick={async () => {
                if (!confirmRemove) return;
                try {
                  await api.remove(confirmRemove.id, true);
                  remove(confirmRemove.id);
                  toast('success', tr('dl.taskFileDeleted'));
                } catch (err: any) {
                  toast('error', errText(err, 'his.delFail'));
                }
                setConfirmRemove(null);
              }}
            >
              {tr('dl.delWithFile')}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {tr('dl.delHint')}
        </p>
      </Modal>

      <Modal
        open={!!bulkClear}
        onClose={() => setBulkClear(null)}
        title={tr('dl.clearTitle')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setBulkClear(null)}>
              {tr('common.cancel')}
            </button>
            <button className="btn-danger" onClick={runBulkClear}>
              {tr('dl.clearConfirm')}
            </button>
          </>
        }
      >
        <p className="text-sm">
          {tr('dl.clearHint', {
            s: bulkClear === 'completed' ? tr('st.completed') : tr('st.failed'),
          })}
        </p>
      </Modal>
    </div>
  );
}

function TaskRow({
  task,
  onAction,
  onRemove,
}: {
  task: DownloadTask;
  onAction: (
    fn: () => Promise<DownloadTask | { removed: true } | undefined>,
    errorMsg: string,
    successMsg?: string
  ) => void;
  onRemove: () => void;
}) {
  const isLive = task.status === 'downloading' || task.status === 'parsing';
  const { t: tr } = useI18n();
  const locErr = useLocalizeError();
  return (
    <div className="card p-4 sm:p-5 animate-fade-in">
      <div className="flex gap-4">
        <div className="w-32 sm:w-44 flex-shrink-0">
          {task.thumbnail ? (
            <img
              src={thumbUrl(task.thumbnail)}
              alt={task.title}
              className="w-full aspect-video object-cover rounded-xl bg-slate-200 dark:bg-slate-800"
              onError={(e) =>
                ((e.target as HTMLImageElement).style.display = 'none')
              }
            />
          ) : (
            <div className="w-full aspect-video rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-3xl">
              🎬
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-semibold text-base leading-snug truncate" title={task.title}>
                {task.title}
              </h3>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span
                  className={clsx('badge text-white', PLATFORM_COLORS[task.platform])}
                >
                  {PLATFORM_NAMES[task.platform]}
                </span>
                <StatusBadge status={task.status} />
                {(task.retryCount ?? 0) > 0 && task.status === 'waiting' && (
                  <span
                    className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                    title={task.errorMessage}
                  >
                    ↻ {tr('dl.retryBadge', { n: task.retryCount ?? 0 })}
                  </span>
                )}
                <span className="badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {task.quality.toUpperCase()}
                </span>
                <span className="badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {task.format.toUpperCase()}
                </span>
                {task.totalBytes > 0 && (
                  <span className="badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {formatBytes(task.totalBytes)}
                  </span>
                )}
              </div>
            </div>
            <span className="text-xs text-slate-400 whitespace-nowrap">
              {formatTime(task.createdAt)}
            </span>
          </div>

          <div className="mt-3">
            <ProgressBar
              value={task.progress}
              variant={
                task.status === 'completed'
                  ? 'success'
                  : task.status === 'failed'
                  ? 'warning'
                  : 'brand'
              }
              showLabel
            />
          </div>

          {isLive && (
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span>
                <span className="text-slate-400">{tr('dl.speed')}</span>{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatSpeed(task.speed)}
                </span>
              </span>
              <span>
                <span className="text-slate-400">{tr('dl.downloaded')}</span>{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatBytes(task.downloadedBytes)}
                </span>
              </span>
              <span>
                <span className="text-slate-400">{tr('dl.eta')}</span>{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatEta(task.eta)}
                </span>
              </span>
            </div>
          )}

          {task.status === 'failed' && task.errorMessage && (
            <div className="mt-2 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">
              ⚠️ {locErr(task.errorMessage)}
            </div>
          )}

          {task.filePath && task.status === 'completed' && (
            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate" title={task.filePath}>
              📁 {task.filePath}
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {task.status === 'downloading' || task.status === 'parsing' || task.status === 'waiting' ? (
              <button
                className="btn-secondary text-xs !py-1.5 !px-3"
                onClick={() => onAction(() => api.pause(task.id), tr('dl.pauseFail'), tr('dl.pausedToast'))}
              >
                ⏸️ {tr('dl.pause')}
              </button>
            ) : null}
            {(task.status === 'paused' || task.status === 'failed' || task.status === 'cancelled') && (
              <button
                className="btn-primary text-xs !py-1.5 !px-3"
                onClick={() =>
                  onAction(
                    () =>
                      task.status === 'failed' || task.status === 'cancelled'
                        ? api.retry(task.id)
                        : api.resume(task.id),
                    tr('dl.actFail'),
                    tr('dl.queuedToast')
                  )
                }
              >
                ▶️ {task.status === 'failed' || task.status === 'cancelled' ? tr('dl.retry') : tr('dl.resume')}
              </button>
            )}
            {task.status !== 'completed' && (
              <button
                className="btn-ghost text-xs !py-1.5 !px-3"
                onClick={() => onAction(() => api.cancel(task.id), tr('dl.cancelFail'), tr('dl.cancelledToast'))}
              >
                ❌ {tr('common.cancel')}
              </button>
            )}
            {task.filePath && (
              <>
                <button
                  className="btn-ghost text-xs !py-1.5 !px-3"
                  onClick={async () => {
                    try {
                      const r = await api.openFolder(task.id);
                      if (!r.opened) toast('info', tr('dl.folderPath', { p: r.dir }));
                    } catch {
                      toast('info', tr('dl.folderPath', { p: task.filePath!.replace(/\\[^\\]*$/, '') }));
                    }
                  }}
                >
                  📂 {tr('dl.openFolder')}
                </button>
                <button
                  className="btn-ghost text-xs !py-1.5 !px-3"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(task.filePath!)
                      .then(() => toast('success', tr('dl.pathCopied')))
                      .catch(() => toast('info', task.filePath!));
                  }}
                >
                  📋 {tr('dl.copyPath')}
                </button>
              </>
            )}
            <button
              className="btn-ghost text-xs !py-1.5 !px-3 ml-auto text-red-600 dark:text-red-400"
              onClick={onRemove}
            >
              🗑 {tr('common.delete')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}