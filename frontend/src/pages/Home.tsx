import { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, thumbUrl } from '../api';
import { toast } from '../hooks/useToast';
import { useSettings } from '../hooks/useSettings';
import {
  PLATFORM_NAMES,
  PLATFORM_COLORS,
  formatBytes,
  formatDuration,
} from '../lib/utils';
import type { VideoInfo, VideoFormat, VideoQuality } from '../types';
import { Modal } from '../components/Modal';
import clsx from 'clsx';

export function Home() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [url, setUrl] = useState('');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [quality, setQuality] = useState<VideoQuality>('1080p');
  const [format, setFormat] = useState<VideoFormat>('mp4');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (settings) {
      setQuality(settings.defaultQuality);
      setFormat(settings.defaultFormat);
    }
  }, [settings]);

  const validate = useCallback((text: string) => {
    if (!text) return false;
    try {
      new URL(text);
      return true;
    } catch {
      return false;
    }
  }, []);

  const parseUrl = useCallback(
    async (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) {
        toast('error', '请粘贴视频链接');
        return;
      }
      if (!validate(trimmed)) {
        toast('error', '链接格式不正确，请粘贴有效的视频 URL');
        return;
      }
      setUrl(trimmed);
      setParsing(true);
      setInfo(null);
      try {
        const data = await api.parse(trimmed);
        setInfo(data);
        // Prefer the user's configured defaults if available for this video,
        // otherwise fall back to the highest quality.
        const matchQ = settings
          ? data.formats.find((f) => f.quality === settings.defaultQuality)
          : undefined;
        const first = matchQ ?? data.formats[0];
        if (first) {
          setQuality(first.quality);
          const matchF = data.formats.find(
            (f) => f.quality === first.quality && f.format === settings?.defaultFormat
          );
          setFormat((matchF ?? first).format);
        }
        setShowPreview(true);
      } catch (err: any) {
        toast('error', err.message ?? '解析失败');
      } finally {
        setParsing(false);
      }
    },
    [validate, settings]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const text = e.dataTransfer.getData('text');
      if (text) {
        setUrl(text);
        parseUrl(text);
      }
    },
    [parseUrl]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    parseUrl(url);
  };

  const addToQueue = async () => {
    if (!info) return;
    setCreating(true);
    try {
      await api.createTask(info.url, quality, format);
      toast('success', '已加入下载队列');
      setShowPreview(false);
      setInfo(null);
      setUrl('');
      navigate('/downloads');
    } catch (err: any) {
      toast('error', err.message ?? '加入队列失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center space-y-3 pt-6 sm:pt-12">
        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight bg-gradient-to-br from-brand-600 to-brand-400 bg-clip-text text-transparent">
          统一管理网络视频下载
        </h2>
        <p className="text-slate-600 dark:text-slate-400 max-w-2xl mx-auto text-sm sm:text-base">
          支持 YouTube · Bilibili · Vimeo · X · TikTok · Instagram 等公开视频资源。
          <br />
          仅处理用户拥有下载权限的公开内容。
        </p>
      </div>

      <div className="max-w-3xl mx-auto pt-4">
        <form
          onSubmit={handleSubmit}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={clsx(
            'card p-2 sm:p-3 transition-all',
            dragging && 'ring-2 ring-brand-500 border-brand-500'
          )}
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="粘贴视频链接，例如 https://www.youtube.com/watch?v=..."
                className="input sm:!py-3.5"
                disabled={parsing}
              />
            </div>
            <button
              type="submit"
              disabled={parsing}
              className="btn-primary sm:!px-6"
            >
              {parsing ? (
                <>
                  <span className="animate-spin">⟳</span>
                  解析中
                </>
              ) : (
                <>
                  <span>✨</span>
                  解析视频
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 px-2 py-1.5 flex items-center gap-1.5">
            <span>📥</span>
            也可以将视频链接拖拽到此区域
          </p>
        </form>

        {/* Supported platforms */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          {(['youtube', 'bilibili', 'vimeo', 'x', 'tiktok', 'instagram'] as const).map(
            (p) => (
              <span
                key={p}
                className="badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                <span className={clsx('h-1.5 w-1.5 rounded-full', PLATFORM_COLORS[p])} />
                {PLATFORM_NAMES[p]}
              </span>
            )
          )}
        </div>

        {/* Recent quick help */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              title: '批量下载',
              icon: '📋',
              desc: '支持同时添加多个任务，并发数量可配置',
            },
            {
              title: '断点续传',
              icon: '🔁',
              desc: '服务重启后自动恢复下载任务进度',
            },
            {
              title: '数据安全',
              icon: '🔒',
              desc: '仅下载公开资源，本地存储，隐私优先',
            },
          ].map((f) => (
            <div key={f.title} className="card p-4">
              <div className="text-2xl mb-2">{f.icon}</div>
              <div className="font-semibold text-sm">{f.title}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {f.desc}
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal
        open={showPreview && !!info}
        onClose={() => setShowPreview(false)}
        title="视频预览"
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setShowPreview(false)}>
              取消
            </button>
            <button
              className="btn-primary"
              onClick={addToQueue}
              disabled={creating}
            >
              {creating ? '加入中...' : '加入下载队列'}
            </button>
          </>
        }
      >
        {info && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="w-full sm:w-48 flex-shrink-0">
                {info.thumbnail ? (
                  <img
                    src={thumbUrl(info.thumbnail)}
                    alt={info.title}
                    className="w-full aspect-video object-cover rounded-xl bg-slate-200 dark:bg-slate-800"
                    onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
                  />
                ) : (
                  <div className="w-full aspect-video rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-3xl">
                    🎬
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-lg leading-snug">{info.title}</h3>
                <div className="flex flex-wrap gap-2 mt-2">
                  <span
                    className={clsx(
                      'badge text-white',
                      PLATFORM_COLORS[info.platform]
                    )}
                  >
                    {PLATFORM_NAMES[info.platform]}
                  </span>
                  {info.duration > 0 && (
                    <span className="badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      ⏱️ {formatDuration(info.duration)}
                    </span>
                  )}
                  <span className="badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    👤 {info.uploader}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className="label">视频质量</label>
                <select
                  className="input"
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as VideoQuality)}
                >
                  {info.formats.map((f, idx) => (
                    <option key={`${f.quality}-${f.format}-${idx}`} value={f.quality}>
                      {f.quality.toUpperCase()}
                      {f.filesize ? ` · ${formatBytes(f.filesize)}` : ''}
                      {f.hasVideo && f.hasAudio ? '' : f.hasAudio ? ' · 仅音频' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">文件格式</label>
                <select
                  className="input"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as VideoFormat)}
                >
                  {Array.from(new Set(info.formats.map((f) => f.format))).map((f) => (
                    <option key={f} value={f}>
                      {f.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}