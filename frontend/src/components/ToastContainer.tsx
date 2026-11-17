import { useToasts } from '../hooks/useToast';
import clsx from 'clsx';

export function ToastContainer() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={clsx(
            'pointer-events-auto card px-4 py-3 flex items-center gap-3 min-w-[260px] max-w-md animate-slide-up',
            t.type === 'error' && 'border-red-200 dark:border-red-900',
            t.type === 'success' && 'border-emerald-200 dark:border-emerald-900'
          )}
        >
          <span
            className={clsx(
              'h-2 w-2 rounded-full flex-shrink-0',
              t.type === 'error'
                ? 'bg-red-500'
                : t.type === 'success'
                ? 'bg-emerald-500'
                : 'bg-brand-500'
            )}
          />
          <span className="text-sm flex-1">{t.message}</span>
          <button
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs"
            onClick={() => dismiss(t.id)}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}