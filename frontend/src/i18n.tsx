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
