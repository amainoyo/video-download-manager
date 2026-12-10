import { useEffect, useState } from 'react';
import { useSettings } from '../hooks/useSettings';
import { useTheme } from '../hooks/useTheme';
import { isDesktopNotifyOn as isDesktopOn, setDesktopNotify } from '../hooks/useNotify';
import { useI18n } from '../i18n';
import { api } from '../api';
import { toast } from '../hooks/useToast';
import { formatBytes } from '../lib/utils';
import type { SystemInfo, VideoFormat, VideoQuality } from '../types';

const QUALITY_OPTIONS: VideoQuality[] = [
  'best',
  '2160p',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
  '240p',
  'audio',
];

const FORMAT_OPTIONS: VideoFormat[] = ['mp4', 'webm', 'mkv', 'mp3', 'm4a'];

const CONCURRENT_OPTIONS = [1, 2, 3, 5, 10];

export function Settings() {
  const { t: tr } = useI18n();
  const { settings, update, loading } = useSettings();
  const { theme, setTheme } = useTheme();
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [system, setSystem] = useState<SystemInfo | null>(null);

  // yt-dlp engine version & one-click upgrade
  const [ytdlpVersion, setYtdlpVersion] = useState<string | null>(null);
  const [ytdlpBusy, setYtdlpBusy] = useState<'check' | 'update' | null>(null);
  const [pickingDir, setPickingDir] = useState(false);

  const checkYtdlp = async (quiet = false) => {
    setYtdlpBusy('check');
    try {
      const r = await api.getYtdlpVersion();
      setYtdlpVersion(r.version);
      if (!quiet) toast('info', tr('set.ytVersionToast', { v: r.version }));
    } catch (e: any) {
      setYtdlpVersion(null);
      toast('error', e.message ?? tr('set.ytNotFound'));
    } finally {
      setYtdlpBusy(null);
    }
  };

  const upgradeYtdlp = async () => {
    setYtdlpBusy('update');
    try {
      const r = await api.updateYtdlp();
      setYtdlpVersion(r.current);
      if (r.updated)
        toast(
          'success',
          tr('set.ytUpgraded', {
            a: r.previous ?? tr('set.ytUnknown'),
            b: r.current ?? tr('set.ytUnknown'),
          })
        );
      else
        toast(
          'info',
          tr('set.ytLatest', { v: r.current ?? r.previous ?? tr('set.ytUnknown') })
        );
    } catch (e: any) {
      toast('error', e.message ?? tr('set.ytUpdateFail'));
    } finally {
      setYtdlpBusy(null);
    }
  };

  useEffect(() => {
    checkYtdlp(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setDraft(settings);
    // NOTE: do NOT call setTheme(settings.theme) here — the sidebar toggle owns
    // the local theme (localStorage). Overriding it on every settings load caused
    // the UI to snap back to the last saved value.
  }, [settings]);

  useEffect(() => {
    api.getSystem().then(setSystem).catch(() => undefined);
  }, []);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await update(draft);
      toast('success', tr('set.saved'));
    } catch (err: any) {
      toast('error', err.message ?? tr('set.saveFail'));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !draft) {
    return (
      <div className="card p-12 text-center text-slate-400">{tr('set.loading')}</div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{tr('set.title')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr('set.sub')}
        </p>
      </div>

      {/* Download */}
      <Section title={tr('set.secDownload')} icon="⬇️">
        <Row label={tr('set.defQuality')}>
          <select
            className="input max-w-xs"
            value={draft.defaultQuality}
            onChange={(e) =>
              setDraft({ ...draft, defaultQuality: e.target.value as VideoQuality })
            }
          >
            {QUALITY_OPTIONS.map((q) => (
              <option key={q} value={q}>
                {q.toUpperCase()}
              </option>
            ))}
          </select>
        </Row>
        <Row label={tr('set.defFormat')}>
          <select
            className="input max-w-xs"
            value={draft.defaultFormat}
            onChange={(e) =>
              setDraft({ ...draft, defaultFormat: e.target.value as VideoFormat })
            }
          >
            {FORMAT_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {f.toUpperCase()}
              </option>
            ))}
          </select>
        </Row>
        <Row label={tr('set.maxConc')} hint={tr('set.maxConcHint')}>
          <select
            className="input max-w-xs"
            value={draft.maxConcurrent}
            onChange={(e) =>
              setDraft({ ...draft, maxConcurrent: Number(e.target.value) })
            }
          >
            {CONCURRENT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>
        <Row label={tr('set.dir')} hint={tr('set.dirHint')}>
          <div className="flex items-center gap-2 max-w-md">
            <input
              className="input flex-1"
              value={draft.defaultDownloadDir}
              onChange={(e) => setDraft({ ...draft, defaultDownloadDir: e.target.value })}
              placeholder="./downloads"
            />
            <button
              className="btn-secondary text-sm whitespace-nowrap"
              onClick={async () => {
                setPickingDir(true);
                try {
                  const r = await api.pickDirectory();
                  if (r.path) setDraft({ ...draft, defaultDownloadDir: r.path });
                } catch (e: any) {
                  toast('error', e.message ?? tr('set.pickFail'));
                } finally {
                  setPickingDir(false);
                }
              }}
              disabled={pickingDir}
            >
              {pickingDir ? tr('set.picking') : tr('set.change')}
            </button>
          </div>
        </Row>
        <Row label={tr('set.tpl')} hint={tr('set.tplHint')}>
          <input
            type="text"
            className="input max-w-md font-mono text-xs"
            value={draft.filenameTemplate ?? ''}
            onChange={(e) => setDraft({ ...draft, filenameTemplate: e.target.value })}
            placeholder="%(title)s [%(id)s].%(ext)s"
          />
        </Row>
      </Section>

      {/* Network */}
      <Section title={tr('set.secNetwork')} icon="🌐">
        <Row
          label={tr('set.speed')}
          hint={tr('set.speedHint')}
        >
          <input
            type="number"
            min={0}
            step={1024}
            className="input max-w-xs"
            value={draft.maxDownloadSpeed}
            onChange={(e) =>
              setDraft({ ...draft, maxDownloadSpeed: Number(e.target.value) || 0 })
            }
          />
          <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
            = {formatBytes(draft.maxDownloadSpeed)}/s
          </span>
        </Row>
        <Row label={tr('set.timeout')} hint={tr('set.ms')}>
          <input
            type="number"
            min={5000}
            step={1000}
            className="input max-w-xs"
            value={draft.requestTimeout}
            onChange={(e) =>
              setDraft({ ...draft, requestTimeout: Number(e.target.value) || 30000 })
            }
          />
        </Row>
        <Row label={tr('set.retries')}>
          <input
            type="number"
            min={0}
            max={10}
            className="input max-w-xs"
            value={draft.retryAttempts}
            onChange={(e) =>
              setDraft({ ...draft, retryAttempts: Number(e.target.value) || 0 })
            }
          />
        </Row>
        <Row label={tr('set.proxy')} hint={tr('set.proxyHint')}>
          <input
            type="text"
            placeholder="http://127.0.0.1:7890 / socks5://127.0.0.1:1080"
            className="input max-w-md"
            value={draft.proxyUrl ?? ''}
            onChange={(e) => setDraft({ ...draft, proxyUrl: e.target.value })}
          />
        </Row>
        <p className="text-xs text-slate-500 dark:text-slate-400 px-5 pb-4 -mt-2">
          {tr('set.proxyNote')}
        </p>
      </Section>

      {/* Notifications */}
      <Section title={tr('set.secNotify')} icon="🔔">
        <Row label={tr('set.desktop')} hint={tr('set.desktopHint')}>
          <button
            className={isDesktopOn() ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
            onClick={async () => {
              if (isDesktopOn()) {
                const okv = await setDesktopNotify(false);
                setDraft({ ...draft, notifyDesktop: '' });
                toast('info', tr('set.notifyOff'));
                void okv;
              } else {
                const okv = await setDesktopNotify(true);
                if (okv) {
                  setDraft({ ...draft, notifyDesktop: 'on' });
                  toast('success', tr('set.notifyOn'));
                } else {
                  toast('error', tr('set.notifyDenied'));
                }
              }
            }}
          >
            {isDesktopOn() ? tr('set.notifyOnBtn') : tr('set.notifyOffBtn')}
          </button>
        </Row>
        <Row label={tr('set.webhook')} hint={tr('set.webhookHint')}>
          <input
            type="text"
            placeholder="https://ntfy.sh/your-topic"
            className="input max-w-md"
            value={draft.notifyWebhook ?? ''}
            onChange={(e) => setDraft({ ...draft, notifyWebhook: e.target.value })}
          />
        </Row>
      </Section>

      {/* Appearance */}
      <Section title={tr('set.secAppearance')} icon="🎨">
        <Row label={tr('set.theme')}>
          <div className="flex gap-2">
            {(['light', 'dark', 'system'] as const).map((t) => (
              <button
                key={t}
                className={
                  theme === t
                    ? 'btn-primary text-sm'
                    : 'btn-secondary text-sm'
                }
                onClick={() => {
                  setTheme(t);
                  setDraft({ ...draft, theme: t });
                }}
              >
                {t === 'light' ? tr('set.themeLight') : t === 'dark' ? tr('set.themeDark') : tr('set.themeSystem')}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      {/* Download engine (yt-dlp) */}
      <Section title={tr('set.secEngine')} icon="🧰">
        <Row label={tr('set.ytRow')} hint={tr('set.ytRowHint')}>
          <div className="flex items-center gap-2">
            <span className="text-sm font-mono">{ytdlpVersion ?? tr('set.ytNone')}</span>
            <button
              className="btn-secondary text-xs !py-1.5 !px-3"
              onClick={() => checkYtdlp()}
              disabled={ytdlpBusy !== null}
            >
              {ytdlpBusy === 'check' ? tr('set.checking') : tr('set.check')}
            </button>
            <button
              className="btn-primary text-xs !py-1.5 !px-3"
              onClick={upgradeYtdlp}
              disabled={ytdlpBusy !== null}
            >
              {ytdlpBusy === 'update' ? tr('set.updating') : tr('set.update')}
            </button>
          </div>
        </Row>
      </Section>

      {/* System */}
      <Section title={tr('set.secSystem')} icon="⚙️">
        <Row label={tr('set.curVer')}>
          <span className="text-sm font-mono">v{system?.appVersion ?? '…'}</span>
        </Row>
        <Row label={tr('set.dbStatus')}>
          <SystemBadge ok label={tr('set.dbOk')} />
        </Row>
        <Row label={tr('set.dlDir')}>
          <code className="text-xs bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
            {system?.downloadDir ?? draft.defaultDownloadDir}
          </code>
        </Row>
        <Row label={tr('set.disk')}>
          {system && system.diskFree > 0 ? (
            <span className="text-sm">
              {formatBytes(system.diskFree)}
              <span className="text-slate-400 ml-1">
                / {formatBytes(system.diskTotal)}
              </span>
            </span>
          ) : (
            <span className="text-sm text-slate-500">{tr('set.na')}</span>
          )}
        </Row>
        <Row label={tr('set.node')}>
          <span className="text-sm font-mono">{system?.nodeVersion ?? '-'}</span>
        </Row>
        <Row label={tr('set.os')}>
          <span className="text-sm">
            {system ? `${system.platform} (${system.arch})` : '-'}
          </span>
        </Row>
        <Row label={tr('set.cpu')}>
          <span className="text-sm">
            {system ? tr('set.cpuN', { n: system.cpus }) : '-'}
          </span>
        </Row>
        <Row label={tr('set.uptime')}>
          <span className="text-sm">
            {system ? formatUptime(system.uptime, tr) : '-'}
          </span>
        </Row>
      </Section>

      <div className="flex justify-end gap-2 sticky bottom-4">
        <button
          className="btn-secondary"
          onClick={() => setDraft(settings)}
          disabled={saving}
        >
          {tr('set.discard')}
        </button>
        <button className="btn-primary" onClick={save} disabled={saving}>
          {saving ? tr('set.saving') : tr('set.save')}
        </button>
      </div>
    </div>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card p-5">
      <div className="text-base font-semibold mb-4 flex items-center gap-2">
        {icon && <span className="text-lg opacity-70">{icon}</span>}
        {title}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {children}
      </div>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 items-start">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{hint}</div>}
      </div>
      <div className="sm:col-span-2">{children}</div>
    </div>
  );
}

function SystemBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span
        className={
          ok
            ? 'h-2 w-2 rounded-full bg-emerald-500 animate-pulse'
            : 'h-2 w-2 rounded-full bg-red-500'
        }
      />
      {label}
    </span>
  );
}

function formatUptime(s: number, tr: (k: string, vars?: Record<string, string | number>) => string): string {
  const days = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (days > 0) return tr('set.upDays', { d: days, h });
  if (h > 0) return tr('set.upHours', { h, m });
  return tr('set.upMinutes', { m });
}