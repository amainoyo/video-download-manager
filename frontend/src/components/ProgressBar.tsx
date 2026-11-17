import clsx from 'clsx';

interface Props {
  value: number; // 0-100
  showLabel?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'brand' | 'success' | 'warning';
  className?: string;
}

export function ProgressBar({
  value,
  showLabel = false,
  size = 'md',
  variant = 'brand',
  className,
}: Props) {
  const clamped = Math.max(0, Math.min(100, value));
  const heightClass = size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-3' : 'h-2';

  const fillClass =
    variant === 'success'
      ? 'bg-emerald-500'
      : variant === 'warning'
      ? 'bg-amber-500'
      : 'bg-gradient-to-r from-brand-500 to-brand-600';

  return (
    <div className={clsx('flex items-center gap-2', className)}>
      <div className={clsx('flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800', heightClass)}>
        <div
          className={clsx('h-full rounded-full transition-all duration-300 relative', fillClass)}
          style={{ width: `${clamped}%` }}
        >
          {clamped > 0 && clamped < 100 && (
            <div className="absolute inset-0 progress-shimmer" />
          )}
        </div>
      </div>
      {showLabel && (
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums w-10 text-right">
          {Math.round(clamped)}%
        </span>
      )}
    </div>
  );
}