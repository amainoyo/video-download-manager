import { NavLink, Outlet } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { useI18n } from '../i18n';
import { useEffect, useState } from 'react';
import { ToastContainer } from './ToastContainer';
import clsx from 'clsx';

const navItems = [
  { to: '/', labelKey: 'nav.home', icon: '🏠' },
  { to: '/downloads', labelKey: 'nav.downloads', icon: '⬇️' },
  { to: '/history', labelKey: 'nav.history', icon: '🕘' },
  { to: '/dashboard', labelKey: 'nav.dashboard', icon: '📊' },
  { to: '/settings', labelKey: 'nav.settings', icon: '⚙️' },
];

function ThemeIcon({ theme }: { theme: 'light' | 'dark' | 'system' }) {
  if (theme === 'light') return '☀️';
  if (theme === 'dark') return '🌙';
  return '💻';
}

export function Layout() {
  const { theme, setTheme } = useTheme();
  const { t, lang, setLang } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handler = () => setMobileMenuOpen(false);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sidebar */}
      <aside
        className={clsx(
          'fixed lg:sticky inset-y-0 left-0 z-40 w-64 h-screen flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="px-6 h-14 flex items-center border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-white font-bold">
              ▶
            </div>
            <div>
              <div className="font-semibold text-sm">{t('app.name')}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">v{__APP_VERSION__}</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition',
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/25 dark:text-brand-200 dark:font-semibold dark:ring-1 dark:ring-inset dark:ring-brand-500/40'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                )
              }
            >
              <span className="text-base">{item.icon}</span>
              {t(item.labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="px-3 py-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
          <button
            onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
            className="w-full btn-ghost justify-start"
          >
            <span>🌐</span>
            <span className="text-sm">{lang === 'zh' ? 'English' : '中文'}</span>
          </button>
          <button
            onClick={() => {
              const order: ('light' | 'dark' | 'system')[] = ['light', 'dark', 'system'];
              const next = order[(order.indexOf(theme) + 1) % order.length];
              setTheme(next);
            }}
            className="w-full btn-ghost justify-start"
          >
            <span>{ThemeIcon({ theme })}</span>
            <span className="text-sm">
              {theme === 'light' ? t('theme.light') : theme === 'dark' ? t('theme.dark') : t('theme.system')}
            </span>
          </button>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-white/80 dark:bg-slate-900/80 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between px-4 sm:px-6 h-full">
            <button
              className="lg:hidden btn-ghost"
              onClick={() => setMobileMenuOpen(true)}
            >
              ☰
            </button>
            <h1 className="text-base sm:text-lg font-semibold truncate">
              {t('app.name')}
            </h1>
            <div className="flex items-center gap-2">
              <a
                href="https://github.com/yt-dlp/yt-dlp"
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex btn-ghost text-xs"
              >
                Powered by yt-dlp
              </a>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}