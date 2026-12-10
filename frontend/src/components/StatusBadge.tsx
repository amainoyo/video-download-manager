import { STATUS_STYLES } from '../lib/utils';
import { useI18n } from '../i18n';
import type { TaskStatus } from '../types';
import clsx from 'clsx';

export function StatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const { t } = useI18n();
  const isLive = status === 'downloading' || status === 'parsing';
  return (
    <span className={clsx('badge', STATUS_STYLES[status], className)}>
      {isLive && (
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
        </span>
      )}
      {t(`st.${status}`)}
    </span>
  );
}