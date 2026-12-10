import { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, thumbUrl } from '../api';
import { toast } from '../hooks/useToast';
import { useSettings } from '../hooks/useSettings';
import { useI18n, useErrText } from '../i18n';
import {
  PLATFORM_NAMES,
  PLATFORM_COLORS,
  formatBytes,
  formatDuration,
} from '../lib/utils';
import type { VideoInfo, VideoFormat, VideoQuality, PlaylistInfo } from '../types';
import { Modal } from '../components/Modal';
import clsx from 'clsx';

export function Home() {
  const navigate = useNavigate();
  const { t: tr } = useI18n();
  const errText = useErrText();
  const { settings } = useSettings();
  const [url, setUrl] = useState('');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [quality, setQuality] = useState<VideoQuality>('1080p');
  const [format, setFormat] = useState<VideoFormat>('mp4');
  const [creating, setCreating] = useState(false);

  // Playlist import
  const [playlist, setPlaylist] = useState<PlaylistInfo | null>(null);
  const [showPlaylist, setShowPlaylist] = useState(false);
  const [parsingPl, setParsingPl] = useState(false);
  const [addingPl, setAddingPl] = useState(false);
  const [plSel, setPlSel] = useState<Set<string>>(new Set());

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
        toast('error', tr('home.toast.noUrl'));
        return;
      }
      if (!validate(trimmed)) {
        toast('error', tr('home.toast.badUrl'));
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
        toast('error', errText(err, 'home.parseFail'));
      } finally {
        setParsing(false);
      }
    },
    [validate, settings, tr, errText]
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
      toast('success', tr('home.toast.queued'));
      setShowPreview(false);
      setInfo(null);
      setUrl('');
      navigate('/downloads');
    } catch (err: any) {
      toast('error', errText(err, 'home.enqueueFail'));
    } finally {
      setCreating(false);
    }
  };

  const parsePlaylistUrl = useCallback(async () => {
    const trimmed = url.trim();
    if (!trimmed || !validate(trimmed)) {
      toast('error', tr('home.plNeedUrl'));
      return;
    }
    setParsingPl(true);
    try {
      const data = await api.parsePlaylist(trimmed);
      setPlaylist(data);
      setPlSel(new Set(data.entries.map((e) => e.id)));
      setShowPlaylist(true);
    } catch (err: any) {
      toast('error', errText(err, 'home.plParseFail'));
    } finally {
      setParsingPl(false);
    }
  }, [url, validate, tr, errText]);

  const addPlaylistToQueue = async () => {
    if (!playlist) return;
    const entries = playlist.entries.filter((e) => plSel.has(e.id));
    if (!entries.length) {
      toast('error', tr('home.plNeedSel'));
      return;
    }
    setAddingPl(true);
    let ok = 0;
    let dup = 0;
    let fail = 0;
    try {
      for (const e of entries) {
        try {
          await api.createTask(e.url, quality, format);
          ok++;
        } catch (err: any) {
          if (err.code === 'DUPLICATE_TASK') dup++;
          else fail++;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      toast(
        'success',
        tr('home.plResult', { n: ok }) +
          (dup ? tr('home.plDup', { n: dup }) : '') +
          (fail ? tr('home.plFail', { n: fail }) : '')
      );
      setShowPlaylist(false);
      setPlaylist(null);
      navigate('/downloads');
    } finally {
      setAddingPl(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center space-y-3 pt-6 sm:pt-12">
        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight bg-gradient-to-br from-brand-600 to-brand-400 bg-clip-text text-transparent">
          {tr('home.hero.title')}
        </h2>
        <p className="text-slate-600 dark:text-slate-400 max-w-2xl mx-auto text-sm sm:text-base">
          {tr('home.hero.sub')
            .split('\n')
            .map((line, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {line}
              </span>
            ))}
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
                placeholder={tr('home.input.placeholder')}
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
                  {tr('home.parsing')}
                </>
              ) : (
                <>
                  <span>✨</span>
                  {tr('home.parse')}
                </>
              )}
            </button>
            <button
              type="button"
              disabled={parsingPl || parsing}
              onClick={parsePlaylistUrl}
              className="btn-secondary sm:!px-4"
            >
              {parsingPl ? (
                <>
                  <span className="animate-spin">⟳</span>
                  {tr('home.parsingPl')}
                </>
              ) : (
                <>
                  <span>📃</span>
                  {tr('home.parsePlaylist')}
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 px-2 py-1.5 flex items-center gap-1.5">
            <span>📥</span>
            {tr('home.dragHint')}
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
            { title: tr('home.quick1'), icon: '📋', desc: tr('home.quick1d') },
            { title: tr('home.quick2'), icon: '🔁', desc: tr('home.quick2d') },
            { title: tr('home.quick3'), icon: '🔒', desc: tr('home.quick3d') },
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
        title={tr('home.preview')}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setShowPreview(false)}>
              {tr('common.cancel')}
            </button>
            <button
              className="btn-primary"
              onClick={addToQueue}
              disabled={creating}
            >
              {creating ? tr('home.adding') : tr('home.addQueue')}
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
                <label className="label">{tr('home.quality')}</label>
                <select
                  className="input"
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as VideoQuality)}
                >
                  {info.formats.map((f, idx) => (
                    <option key={`${f.quality}-${f.format}-${idx}`} value={f.quality}>
                      {f.quality.toUpperCase()}
                      {f.filesize ? ` · ${formatBytes(f.filesize)}` : ''}
                      {f.hasVideo && f.hasAudio ? '' : f.hasAudio ? tr('home.audioOnly') : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">{tr('home.format')}</label>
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

      <Modal
        open={showPlaylist && !!playlist}
        onClose={() => setShowPlaylist(false)}
        title={`${tr('home.plImport')} - ${playlist?.title ?? ''}`}
        size="lg"
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() =>
                playlist &&
                setPlSel(
                  plSel.size === playlist.entries.length
                    ? new Set()
                    : new Set(playlist.entries.map((e) => e.id))
                )
              }
            >
              {playlist && plSel.size === playlist.entries.length ? tr('home.plSelNone') : tr('home.plSelAll')}
            </button>
            <button className="btn-secondary" onClick={() => setShowPlaylist(false)}>
              {tr('common.cancel')}
            </button>
            <button
              className="btn-primary"
              onClick={addPlaylistToQueue}
              disabled={addingPl || plSel.size === 0}
            >
              {addingPl ? tr('home.adding') : tr('home.plAdd', { n: plSel.size })}
            </button>
          </>
        }
      >
        <div className="text-xs text-slate-500 dark:text-slate-400 mb-2">
          {tr('home.plHint', { q: quality.toUpperCase(), f: format.toUpperCase() })}
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
          {playlist?.entries.map((e) => (
            <label
              key={e.id}
              className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <input
                type="checkbox"
                className="accent-brand-600 w-4 h-4 flex-shrink-0"
                checked={plSel.has(e.id)}
                onChange={() =>
                  setPlSel((prev) => {
                    const next = new Set(prev);
                    next.has(e.id) ? next.delete(e.id) : next.add(e.id);
                    return next;
                  })
                }
              />
              <span className="flex-1 min-w-0 truncate">{e.title}</span>
              {e.duration ? (
                <span className="text-xs text-slate-400 flex-shrink-0">
                  {formatDuration(e.duration)}
                </span>
              ) : null}
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}