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
      if (!quiet) toast('info', `当前 yt-dlp 版本：${r.version}`);
    } catch (e: any) {
      setYtdlpVersion(null);
      toast('error', e.message ?? '未检测到 yt-dlp');
    } finally {
      setYtdlpBusy(null);
    }
  };

  const upgradeYtdlp = async () => {
    setYtdlpBusy('update');
    try {
      const r = await api.updateYtdlp();
      setYtdlpVersion(r.current);
      if (r.updated) toast('success', `yt-dlp 升级成功：${r.previous} → ${r.current}`);
      else toast('info', `已是最新版本（${r.current ?? r.previous ?? '未知'}）`);
    } catch (e: any) {
      toast('error', e.message ?? '升级失败');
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
      toast('success', '设置已保存');
    } catch (err: any) {
      toast('error', err.message ?? '保存失败');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !draft) {
    return (
      <div className="card p-12 text-center text-slate-400">加载中...</div>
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
        <Row label="默认下载质量">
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
        <Row label="默认文件格式">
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
        <Row label="最大并发任务" hint="同时进行的最大下载任务数">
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
        <Row label="默认保存目录" hint="「更改...」将打开本机系统的文件夹选择框（需服务运行在本机）">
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
                  toast('error', e.message ?? '打开目录选择器失败');
                } finally {
                  setPickingDir(false);
                }
              }}
              disabled={pickingDir}
            >
              {pickingDir ? '等待选择...' : '更改...'}
            </button>
          </div>
        </Row>
        <Row label="文件名模板" hint="yt-dlp 输出文件名，可用 %(title)s %(id)s %(ext)s %(uploader)s 等字段；不能含路径符">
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
          label="最大下载速度"
          hint="0 表示不限速（字节/秒）"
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
        <Row label="请求超时时间" hint="毫秒">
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
        <Row label="自动重试次数">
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
        <Row label="网络代理" hint="留空 = 不使用代理">
          <input
            type="text"
            placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:1080"
            className="input max-w-md"
            value={draft.proxyUrl ?? ''}
            onChange={(e) => setDraft({ ...draft, proxyUrl: e.target.value })}
          />
        </Row>
        <p className="text-xs text-slate-500 dark:text-slate-400 px-5 pb-4 -mt-2">
          支持 http:// · https:// · socks4:// · socks5:// 等协议，保存后对解析与下载同时生效。
        </p>
      </Section>

      {/* Notifications */}
      <Section title={tr('set.secNotify')} icon="🔔">
        <Row label="桌面通知" hint="任务完成/失败时显示浏览器系统通知（需浏览器授权）">
          <button
            className={isDesktopOn() ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
            onClick={async () => {
              if (isDesktopOn()) {
                const okv = await setDesktopNotify(false);
                setDraft({ ...draft, notifyDesktop: '' });
                toast('info', '已关闭桌面通知');
                void okv;
              } else {
                const okv = await setDesktopNotify(true);
                if (okv) {
                  setDraft({ ...draft, notifyDesktop: 'on' });
                  toast('success', '已开启桌面通知（保存设置后其他设备也生效）');
                } else {
                  toast('error', '通知权限被拒绝，请在浏览器设置中允许');
                }
              }
            }}
          >
            {isDesktopOn() ? '🔔 已开启，点击关闭' : '🔕 点击开启'}
          </button>
        </Row>
        <Row label="Webhook 通知" hint="任务完成/失败时向该 URL POST JSON（兼容 ntfy.sh 等）">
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
        <Row label="主题模式">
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
                {t === 'light' ? '☀️ 浅色' : t === 'dark' ? '🌙 深色' : '💻 系统'}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      {/* Download engine (yt-dlp) */}
      <Section title={tr('set.secEngine')} icon="🧰">
        <Row label="yt-dlp 版本" hint="YouTube 等平台适配频繁更新，建议保持最新版">
          <div className="flex items-center gap-2">
            <span className="text-sm font-mono">{ytdlpVersion ?? '未检测到'}</span>
            <button
              className="btn-secondary text-xs !py-1.5 !px-3"
              onClick={() => checkYtdlp()}
              disabled={ytdlpBusy !== null}
            >
              {ytdlpBusy === 'check' ? '检查中...' : '检查版本'}
            </button>
            <button
              className="btn-primary text-xs !py-1.5 !px-3"
              onClick={upgradeYtdlp}
              disabled={ytdlpBusy !== null}
            >
              {ytdlpBusy === 'update' ? '升级中（约 1 分钟）...' : '⬆️ 升级到最新版'}
            </button>
          </div>
        </Row>
      </Section>

      {/* System */}
      <Section title={tr('set.secSystem')} icon="⚙️">
        <Row label="当前版本">
          <span className="text-sm font-mono">v{system?.appVersion ?? '…'}</span>
        </Row>
        <Row label="数据库状态">
          <SystemBadge ok label="已连接 (SQLite via sql.js)" />
        </Row>
        <Row label="下载目录">
          <code className="text-xs bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
            {system?.downloadDir ?? draft.defaultDownloadDir}
          </code>
        </Row>
        <Row label="磁盘剩余空间">
          {system && system.diskFree > 0 ? (
            <span className="text-sm">
              {formatBytes(system.diskFree)}
              <span className="text-slate-400 ml-1">
                / {formatBytes(system.diskTotal)}
              </span>
            </span>
          ) : (
            <span className="text-sm text-slate-500">暂不可用</span>
          )}
        </Row>
        <Row label="Node.js 版本">
          <span className="text-sm font-mono">{system?.nodeVersion ?? '-'}</span>
        </Row>
        <Row label="操作系统">
          <span className="text-sm">
            {system ? `${system.platform} (${system.arch})` : '-'}
          </span>
        </Row>
        <Row label="CPU 核心">
          <span className="text-sm">{system?.cpus ?? '-'} 核</span>
        </Row>
        <Row label="运行时间">
          <span className="text-sm">
            {system ? formatUptime(system.uptime) : '-'}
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

function formatUptime(s: number): string {
  const days = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days} 天 ${h} 小时`;
  if (h > 0) return `${h} 小时 ${m} 分钟`;
  return `${m} 分钟`;
}