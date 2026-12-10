import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

/**
 * Minimal hand-rolled i18n: dictionary maps key → [zh, en].
 * Falls back to zh for missing keys. Language persists in localStorage.
 */

export type Lang = 'zh' | 'en';
const KEY = 'vdm:lang';

const DICT: Record<string, [string, string]> = {
  'app.name': ['在线视频下载管理器', 'Video Download Manager'],

  'nav.home': ['首页', 'Home'],
  'nav.downloads': ['下载任务', 'Downloads'],
  'nav.history': ['下载历史', 'History'],
  'nav.dashboard': ['数据看板', 'Dashboard'],
  'nav.settings': ['设置', 'Settings'],

  'common.cancel': ['取消', 'Cancel'],
  'common.delete': ['删除', 'Delete'],
  'common.loading': ['加载中...', 'Loading...'],
  'common.confirm': ['确认', 'Confirm'],

  'st.waiting': ['等待中', 'Queued'],
  'st.parsing': ['解析中', 'Parsing'],
  'st.downloading': ['下载中', 'Downloading'],
  'st.paused': ['已暂停', 'Paused'],
  'st.completed': ['已完成', 'Completed'],
  'st.failed': ['失败', 'Failed'],
  'st.cancelled': ['已取消', 'Cancelled'],

  'home.hero.title': ['统一管理网络视频下载', 'Manage online video downloads in one place'],
  'home.hero.sub': [
    '支持 YouTube · Bilibili · Vimeo · X · TikTok · Instagram 等公开视频资源。\n仅处理用户拥有下载权限的公开内容。',
    'Supports public videos from YouTube · Bilibili · Vimeo · X · TikTok · Instagram.\nOnly content you are allowed to download.',
  ],
  'home.input.placeholder': [
    '粘贴视频链接，例如 https://www.youtube.com/watch?v=...',
    'Paste a video link, e.g. https://www.youtube.com/watch?v=...',
  ],
  'home.parsing': ['解析中', 'Parsing'],
  'home.parse': ['解析视频', 'Parse'],
  'home.parsingPl': ['解析歌单中', 'Parsing playlist'],
  'home.parsePlaylist': ['解析歌单', 'Playlist'],
  'home.dragHint': ['也可以将视频链接拖拽到此区域', 'Tip: you can also drag a link here'],
  'home.quick1': ['批量下载', 'Batch downloads'],
  'home.quick1d': ['支持同时添加多个任务，并发数量可配置', 'Queue multiple tasks with configurable concurrency'],
  'home.quick2': ['断点续传', 'Resumable'],
  'home.quick2d': ['服务重启后自动恢复下载任务进度', 'Tasks resume automatically after service restart'],
  'home.quick3': ['数据安全', 'Privacy first'],
  'home.quick3d': ['仅下载公开资源，本地存储，隐私优先', 'Public content only, stored locally'],
  'home.preview': ['视频预览', 'Preview'],
  'home.addQueue': ['加入下载队列', 'Add to queue'],
  'home.adding': ['加入中...', 'Adding...'],
  'home.quality': ['视频质量', 'Quality'],
  'home.format': ['文件格式', 'Format'],
  'home.audioOnly': [' · 仅音频', ' · audio only'],
  'home.toast.noUrl': ['请粘贴视频链接', 'Please paste a video URL'],
  'home.toast.badUrl': ['链接格式不正确，请粘贴有效的视频 URL', 'Invalid link format'],
  'home.toast.queued': ['已加入下载队列', 'Added to download queue'],
  'home.plImport': ['歌单导入', 'Playlist import'],
  'home.plSelAll': ['全选', 'Select all'],
  'home.plSelNone': ['全不选', 'Select none'],
  'home.plAdd': ['加入选中 {n} 个', 'Add {n} selected'],
  'home.plHint': [
    '将以 {q} / {f} 加入下载队列；重复任务会自动跳过。',
    'Items will be queued as {q} / {f}; duplicates are skipped.',
  ],
  'home.plResult': ['已加入 {n} 个任务', 'Queued {n} tasks'],
  'home.plDup': ['，跳过重复 {n}', ', skipped {n} dupes'],
  'home.plFail': ['，失败 {n}', ', {n} failed'],

  'dl.title': ['下载任务', 'Downloads'],
  'dl.sub': ['所有下载任务的实时进度', 'Live progress of all download tasks'],
  'dl.empty': ['暂无任务', 'No tasks'],
  'dl.emptyHint': ['前往首页粘贴视频链接开始下载', 'Paste a video link on the Home page to start'],
  'dl.delTitle': ['删除任务', 'Delete task'],
  'dl.delKeepFile': ['仅删除任务', 'Keep file'],
  'dl.delWithFile': ['删除任务和文件', 'Delete file too'],
  'dl.delHint': ['请选择删除方式：仅删除任务会保留本地文件。', 'Choose: keep the downloaded file or delete it too.'],
  'dl.retryBadge': ['自动重试 #{n}', 'Auto-retry #{n}'],
  'dl.speed': ['速度', 'Speed'],
  'dl.downloaded': ['已下载', 'Done'],
  'dl.eta': ['剩余', 'Left'],
  'dl.pause': ['暂停', 'Pause'],
  'dl.resume': ['继续', 'Resume'],
  'dl.retry': ['重试', 'Retry'],
  'dl.openFolder': ['打开文件夹', 'Open folder'],
  'dl.copyPath': ['复制路径', 'Copy path'],
  'filter.all': ['全部', 'All'],
  'filter.downloading': ['进行中', 'Active'],
  'filter.completed': ['已完成', 'Completed'],
  'filter.failed': ['失败', 'Failed'],
  'filter.cancelled': ['已取消', 'Cancelled'],
  'dl.clearDone': ['清除已完成', 'Clear completed'],
  'dl.clearFailed': ['清除失败', 'Clear failed'],
  'dl.clearTitle': ['批量清除', 'Bulk clear'],
  'dl.clearConfirm': ['确认清除', 'Clear'],
  'dl.clearHint': [
    '确定要清除所有「{s}」任务吗？仅从列表移除记录，不会删除已下载的视频文件。',
    'Remove all "{s}" tasks from the list? Downloaded files are kept.',
  ],

  'his.title': ['下载历史', 'History'],
  'his.sub': ['搜索、筛选和清理历史下载记录', 'Search, filter and clean download history'],
  'his.search': ['搜索', 'Search'],
  'his.searchPh': ['按标题或 URL 搜索...', 'Search by title or URL...'],
  'his.allStatus': ['全部状态', 'All statuses'],
  'his.allPlatform': ['全部平台', 'All platforms'],
  'his.sort': ['排序：', 'Sort:'],
  'his.sortCreated': ['按创建时间', 'By created'],
  'his.sortCompleted': ['按完成时间', 'By completed'],
  'his.records': ['{n} 条记录', '{n} records'],
  'his.clearDone': ['清除已完成', 'Clear completed'],
  'his.clearFailed': ['清除失败', 'Clear failed'],
  'his.allCompleted': ['所有「已完成」任务', 'all "completed" tasks'],
  'his.allFailed': ['所有「失败」任务', 'all "failed" tasks'],
  'his.exportCsv': ['导出 CSV', 'Export CSV'],
  'his.exportJson': ['导出 JSON', 'Export JSON'],
  'his.colVideo': ['视频', 'Title'],
  'his.colPlatform': ['平台', 'Platform'],
  'his.colSize': ['大小', 'Size'],
  'his.colStatus': ['状态', 'Status'],
  'his.colTime': ['时间', 'Time'],
  'his.colActions': ['操作', 'Actions'],
  'his.empty': ['暂无记录', 'No records'],
  'his.createdLabel': ['创建：', 'Created: '],
  'his.doneLabel': ['完成：', 'Done: '],
  'his.deleteSel': ['删除选中 ({n})', 'Delete selected ({n})'],
  'his.delHistTitle': ['删除历史记录', 'Delete history entry'],
  'his.delRecordOnly': ['仅删除记录', 'Keep file'],
  'his.delRecordAndFile': ['删除记录和文件', 'Delete file too'],
  'his.delConfirm': ['确定要删除 "{title}" 吗？', 'Delete "{title}"?'],
  'his.bulkTitle': ['批量删除', 'Bulk delete'],
  'his.bulkConfirm': ['确认删除', 'Delete'],
  'his.bulkHint': ['确定要删除 {label} 吗？此操作不可撤销。', 'Delete {label}? This cannot be undone.'],
  'his.bulkWithFiles': ['同时删除已下载的视频文件', 'Also delete downloaded video files'],
  'his.pager': ['第 {a}-{b} 条，共 {n} 条', '{a}-{b} of {n}'],

  'dash.title': ['数据看板', 'Dashboard'],
  'dash.sub': ['实时数据统计与下载概览', 'Live statistics and download overview'],
  'dash.todayTasks': ['今日任务', 'Today'],
  'dash.todayDone': ['已完成', 'Done'],
  'dash.todayActive': ['下载中', 'Active'],
  'dash.todayFailed': ['失败', 'Failed'],
  'dash.totalBytes': ['累计下载', 'Total size'],
  'dash.totalTasks': ['累计任务', 'Total tasks'],
  'dash.successRate': ['总体成功率', 'Overall success rate'],
  'dash.successHint': ['基于全部 {n} 条任务记录', 'From {n} task records'],
  'dash.trend': ['最近 {n} 天下载趋势', '{n}-day download trend'],
  'dash.trendTotal': ['总计 {n} 个任务', '{n} tasks total'],
  'dash.dayUnit': ['{n}天', '{n}d'],

  'set.title': ['设置', 'Settings'],
  'set.sub': ['配置下载行为、外观与系统参数', 'Configure downloads, appearance and system options'],
  'set.secDownload': ['下载设置', 'Downloads'],
  'set.secNetwork': ['网络设置', 'Network'],
  'set.secNotify': ['通知设置', 'Notifications'],
  'set.secAppearance': ['外观', 'Appearance'],
  'set.secEngine': ['下载引擎', 'Engine'],
  'set.secSystem': ['系统', 'System'],
  'set.save': ['保存设置', 'Save settings'],
  'set.saving': ['保存中...', 'Saving...'],
  'set.discard': ['放弃修改', 'Discard'],
  'set.saved': ['设置已保存', 'Settings saved'],
  'set.theme': ['主题模式', 'Theme'],
  'set.themeLight': ['☀️ 浅色', '☀️ Light'],
  'set.themeDark': ['🌙 深色', '🌙 Dark'],
  'set.themeSystem': ['💻 系统', '💻 System'],

  'common.notFound': ['页面不存在', 'Page not found'],
  'common.prev': ['上一页', 'Previous page'],
  'common.next': ['下一页', 'Next page'],
  'theme.light': ['浅色模式', 'Light mode'],
  'theme.dark': ['深色模式', 'Dark mode'],
  'theme.system': ['跟随系统', 'System theme'],

  'dash.byPlatform': ['各平台下载量', 'Downloads by platform'],
  'dash.noDone': ['暂无完成的任务', 'No completed tasks yet'],
  'dash.recent': ['最近下载任务', 'Recent downloads'],
  'dash.noTasks': ['暂无任务', 'No tasks'],

  'his.deletedMsg': ['已删除 {n} 条记录', 'Deleted {n} records'],
  'his.inclFiles': ['（含文件）', ' incl. files'],
  'his.bulkFail': ['批量删除失败', 'Bulk delete failed'],
  'his.delFail': ['删除失败', 'Delete failed'],
  'his.taskFileDel': ['任务和文件已删除', 'Task and file deleted'],
  'his.delOk': ['已删除', 'Deleted'],
  'his.selN': ['选中的 {n} 条记录', '{n} selected records'],

  'dl.clearedN': ['已清除 {n} 条记录', 'Cleared {n} records'],
  'dl.clearFail': ['清除失败', 'Clear failed'],
  'dl.taskDeleted': ['任务已删除', 'Task deleted'],
  'dl.taskFileDeleted': ['任务和文件已删除', 'Task and file deleted'],
  'dl.pauseFail': ['暂停失败', 'Pause failed'],
  'dl.pausedToast': ['已暂停', 'Paused'],
  'dl.actFail': ['操作失败', 'Action failed'],
  'dl.queuedToast': ['已加入队列', 'Added to queue'],
  'dl.cancelFail': ['取消失败', 'Cancel failed'],
  'dl.cancelledToast': ['已取消', 'Cancelled'],
  'dl.folderPath': ['文件夹路径：{p}', 'Folder: {p}'],
  'dl.pathCopied': ['路径已复制', 'Path copied'],

  'home.parseFail': ['解析失败', 'Parse failed'],
  'home.enqueueFail': ['加入队列失败', 'Failed to enqueue'],
  'home.plNeedUrl': ['请先粘贴歌单/合集链接', 'Paste a playlist URL first'],
  'home.plParseFail': ['歌单解析失败', 'Playlist parse failed'],
  'home.plNeedSel': ['请至少选择一个条目', 'Select at least one item'],

  'set.loading': ['加载中...', 'Loading...'],
  'set.ytVersionToast': ['当前 yt-dlp 版本：{v}', 'yt-dlp version: {v}'],
  'set.ytNotFound': ['未检测到 yt-dlp', 'yt-dlp not detected'],
  'set.ytUpgraded': ['yt-dlp 升级成功：{a} → {b}', 'yt-dlp upgraded: {a} → {b}'],
  'set.ytLatest': ['已是最新版本（{v}）', 'Already up to date ({v})'],
  'set.ytUnknown': ['未知', 'unknown'],
  'set.ytUpdateFail': ['升级失败', 'Upgrade failed'],
  'set.saveFail': ['保存失败', 'Save failed'],
  'set.defQuality': ['默认下载质量', 'Default quality'],
  'set.defFormat': ['默认文件格式', 'Default format'],
  'set.maxConc': ['最大并发任务', 'Max concurrent tasks'],
  'set.maxConcHint': ['同时进行的最大下载任务数', 'Maximum downloads running at the same time'],
  'set.dir': ['默认保存目录', 'Default download folder'],
  'set.dirHint': ['「更改...」将打开本机系统的文件夹选择框（需服务运行在本机）', '"Change..." opens a native folder picker (requires the server on this machine)'],
  'set.pickFail': ['打开目录选择器失败', 'Failed to open folder picker'],
  'set.picking': ['等待选择...', 'Waiting...'],
  'set.change': ['更改...', 'Change...'],
  'set.tpl': ['文件名模板', 'Filename template'],
  'set.tplHint': ['yt-dlp 输出文件名，可用 %(title)s %(id)s %(ext)s %(uploader)s 等字段；不能含路径符', 'yt-dlp output filename; supports %(title)s %(id)s %(ext)s %(uploader)s etc. No path separators allowed'],
  'set.speed': ['最大下载速度', 'Max download speed'],
  'set.speedHint': ['0 表示不限速（字节/秒）', '0 = unlimited (bytes/sec)'],
  'set.timeout': ['请求超时时间', 'Request timeout'],
  'set.ms': ['毫秒', 'ms'],
  'set.retries': ['自动重试次数', 'Retry attempts'],
  'set.proxy': ['网络代理', 'Proxy'],
  'set.proxyHint': ['留空 = 不使用代理', 'Empty = no proxy'],
  'set.proxyNote': ['支持 http:// · https:// · socks4:// · socks5:// 等协议，保存后对解析与下载同时生效。', 'Supports http:// · https:// · socks4:// · socks5://; applies to parsing and downloading after saving.'],
  'set.desktop': ['桌面通知', 'Desktop notifications'],
  'set.desktopHint': ['任务完成/失败时显示浏览器系统通知（需浏览器授权）', 'Browser system notifications on task completion/failure (requires permission)'],
  'set.notifyOff': ['已关闭桌面通知', 'Desktop notifications off'],
  'set.notifyOn': ['已开启桌面通知（保存设置后其他设备也生效）', 'Desktop notifications enabled (saved settings apply on other devices too)'],
  'set.notifyDenied': ['通知权限被拒绝，请在浏览器设置中允许', 'Notification permission denied — allow it in browser settings'],
  'set.notifyOnBtn': ['🔔 已开启，点击关闭', '🔔 On — click to disable'],
  'set.notifyOffBtn': ['🔕 点击开启', '🔕 Click to enable'],
  'set.webhook': ['Webhook 通知', 'Webhook'],
  'set.webhookHint': ['任务完成/失败时向该 URL POST JSON（兼容 ntfy.sh 等）', 'POSTs JSON to this URL on completion/failure (ntfy.sh compatible)'],
  'set.ytRow': ['yt-dlp 版本', 'yt-dlp version'],
  'set.ytRowHint': ['YouTube 等平台适配频繁更新，建议保持最新版', 'Platform adapters update often — keep it current'],
  'set.ytNone': ['未检测到', 'Not detected'],
  'set.check': ['检查版本', 'Check version'],
  'set.checking': ['检查中...', 'Checking...'],
  'set.update': ['⬆️ 升级到最新版', '⬆️ Upgrade to latest'],
  'set.updating': ['升级中（约 1 分钟）...', 'Updating (~1 min)...'],
  'set.curVer': ['当前版本', 'App version'],
  'set.dbStatus': ['数据库状态', 'Database'],
  'set.dbOk': ['已连接 (SQLite via sql.js)', 'Connected (SQLite via sql.js)'],
  'set.dlDir': ['下载目录', 'Download folder'],
  'set.disk': ['磁盘剩余空间', 'Disk free'],
  'set.na': ['暂不可用', 'N/A'],
  'set.node': ['Node.js 版本', 'Node.js version'],
  'set.os': ['操作系统', 'OS'],
  'set.cpu': ['CPU 核心', 'CPU cores'],
  'set.cpuN': ['{n} 核', '{n} cores'],
  'set.uptime': ['运行时间', 'Uptime'],
  'set.upDays': ['{d} 天 {h} 小时', '{d}d {h}h'],
  'set.upHours': ['{h} 小时 {m} 分钟', '{h}h {m}m'],
  'set.upMinutes': ['{m} 分钟', '{m}m'],

  'err.DUPLICATE_TASK': ['该视频已在下载队列中，无需重复添加', 'This video is already in the download queue'],
  'err.DISK_FULL': ['目标磁盘空间不足', 'Not enough disk space'],
  'err.YT_DLP_UNAVAILABLE': ['未检测到 yt-dlp（请安装或配置 YTDLP_PATH）', 'yt-dlp unavailable (install it or set YTDLP_PATH)'],
  'err.PROCESS_ERROR': ['下载进程异常退出', 'Download process exited abnormally'],
  'err.FILE_WRITE_FAILED': ['无法写入文件', 'Failed to write file'],
  'err.CANCELLED': ['任务已被取消', 'Task was cancelled'],
  'err.DOWNLOAD_FAILED': ['下载失败', 'Download failed'],
  'err.INVALID_INPUT': ['输入不合法', 'Invalid input'],
  'err.UNSUPPORTED_PLATFORM': ['不支持的平台或不支持的链接', 'Unsupported platform or URL'],
  'err.PARSE_FAILED': ['视频信息解析失败', 'Failed to parse video info'],
  'err.AGE_RESTRICTED': ['该视频需要登录或年龄验证，无法下载', 'Login or age verification required — cannot download'],
  'err.VIDEO_UNAVAILABLE': ['视频不可访问（可能为私有、被删除或地区限制）', 'Video unavailable (private, removed or geo-blocked)'],
  'err.NOT_FOUND': ['视频不存在或已被删除', 'Video does not exist or was deleted'],
  'err.FORBIDDEN': ['服务器拒绝访问（403），视频可能受区域或权限限制', 'Server refused (403) — region or permission restricted'],
  'err.INVALID_JSON': ['请求体不是合法 JSON', 'Request body is not valid JSON'],
  'err.UNAUTHORIZED': ['缺少或无效的访问令牌（AUTH_TOKEN）', 'Missing or invalid access token (AUTH_TOKEN)'],
  'err.INTERNAL_ERROR': ['服务器内部错误', 'Internal server error'],
  'err.NETWORK_TIMEOUT': ['网络请求超时', 'Network timeout'],
  'err.NETWORK_ERROR': ['网络错误', 'Network error'],
  'err.autoRetry': ['自动重试 {n}/{max}（{s}s 后）：{msg}', 'Auto-retry {n}/{max} (in {s}s): {msg}'],
};

interface I18nValue {
  lang: Lang;
  t: (key: string, vars?: Record<string, string | number>) => string;
  setLang: (l: Lang) => void;
}

const Ctx = createContext<I18nValue>({
  lang: 'zh',
  t: (k) => DICT[k]?.[0] ?? k,
  setLang: () => undefined,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() =>
    localStorage.getItem(KEY) === 'en' ? 'en' : 'zh'
  );
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(KEY, l);
    setLangState(l);
    document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
  }, []);
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const entry = DICT[key];
      let s = entry ? entry[lang === 'en' ? 1 : 0] : key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      }
      return s;
    },
    [lang]
  );
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  }, [lang]);
  return <Ctx.Provider value={{ lang, t, setLang }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  return useContext(Ctx);
}

/**
 * For API errors: in English mode use the dictionary text keyed by err.code
 * when available, otherwise fall back to the original message (backend zh).
 */
export function useErrText() {
  const { t, lang } = useI18n();
  return useCallback(
    (err: any, fallbackKey?: string): string => {
      if (lang === 'en' && err?.code) {
        const key = `err.${err.code}`;
        const s = t(key);
        if (s !== key) return s;
      }
      if (err?.message) return err.message;
      return fallbackKey ? t(fallbackKey) : '';
    },
    [t, lang]
  );
}

const RETRY_RE = /^自动重试 (\d+)\/(\d+)（(\d+)s 后）：(.*)$/;
const CODE_PREFIX_RE = /^([A-Z][A-Z0-9_]{2,})[：:]\s*/;

function mapCodePrefix(msg: string, t: (k: string) => string): string {
  const cm = CODE_PREFIX_RE.exec(msg);
  if (cm) {
    const key = `err.${cm[1]}`;
    const s = t(key);
    if (s !== key) return s;
  }
  return msg;
}

/** Localize a stored task errorMessage string (handles the auto-retry prefix). */
export function useLocalizeError() {
  const { t, lang } = useI18n();
  return useCallback(
    (raw: string | undefined | null): string => {
      if (!raw || lang !== 'en') return raw ?? '';
      const m = RETRY_RE.exec(raw);
      if (m) {
        return t('err.autoRetry', { n: m[1], max: m[2], s: m[3], msg: mapCodePrefix(m[4], t) });
      }
      return mapCodePrefix(raw, t);
    },
    [t, lang]
  );
}
