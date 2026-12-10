import { Routes, Route } from 'react-router-dom';
import { Layout } from './components/Layout';
import { useNotify } from './hooks/useNotify';
import { useI18n } from './i18n';
import { Home } from './pages/Home';
import { Downloads } from './pages/Downloads';
import { History } from './pages/History';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Settings';

export default function App() {
  useNotify(); // global desktop notifications (opt-in in Settings)
  const { t } = useI18n();
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/downloads" element={<Downloads />} />
        <Route path="/history" element={<History />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/settings" element={<Settings />} />
        <Route
          path="*"
          element={
            <div className="card p-12 text-center">
              <div className="text-5xl mb-3">🤔</div>
              <div className="font-medium">{t('common.notFound')}</div>
            </div>
          }
        />
      </Route>
    </Routes>
  );
}