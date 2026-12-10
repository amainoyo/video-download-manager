import clsx from 'clsx';
import { useI18n } from '../i18n';

interface PaginationProps {
  /** 当前页（1 起） */
  page: number;
  /** 总页数 */
  pageCount: number;
  /** 总条数 */
  total: number;
  /** 每页条数 */
  pageSize: number;
  onChange: (page: number) => void;
}

/** 生成分页按钮序列，中间溢出部分用 'gap' 省略号占位 */
function pageItems(page: number, pageCount: number): (number | 'gap')[] {
  const pages = new Set<number>([1, pageCount, page - 1, page, page + 1]);
  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= pageCount)
    .sort((a, b) => a - b);
  const items: (number | 'gap')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) items.push('gap');
    items.push(p);
  });
  return items;
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onChange,
}: PaginationProps) {
  if (pageCount <= 1) return null;

  const { t } = useI18n();
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const btn =
    'min-w-[32px] h-8 px-2 rounded-lg text-xs font-medium transition flex items-center justify-center';
  const btnIdle =
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100 dark:disabled:hover:bg-slate-800';
  const btnActive = 'bg-brand-600 text-white cursor-default';

  return (
    <div className="flex items-center justify-between gap-3 flex-wrap px-1">
      <span className="text-xs text-slate-500 dark:text-slate-400">
        {t('his.pager', { a: from, b: to, n: total })}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          className={clsx(btn, btnIdle)}
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label={t('common.prev')}
        >
          ‹
        </button>
        {pageItems(page, pageCount).map((it, i) =>
          it === 'gap' ? (
            <span
              key={`gap-${i}`}
              className="text-xs text-slate-400 px-1 select-none"
            >
              …
            </span>
          ) : (
            <button
              key={it}
              className={clsx(btn, it === page ? btnActive : btnIdle)}
              disabled={it === page}
              onClick={() => onChange(it)}
            >
              {it}
            </button>
          )
        )}
        <button
          className={clsx(btn, btnIdle)}
          disabled={page >= pageCount}
          onClick={() => onChange(page + 1)}
          aria-label={t('common.next')}
        >
          ›
        </button>
      </div>
    </div>
  );
}
