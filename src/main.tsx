import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) =>
        Promise.all(
          regs
            .filter((r) => r.active?.scriptURL?.includes('dev-sw.js'))
            .map((r) => r.unregister())
        )
      )
      .catch(() => {});
  }

  let hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  const bootTimestamp = Date.now();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (refreshing) return;
    // Never interrupt iOS standalone cold launch with an abrupt mid-boot reload
    if (Date.now() - bootTimestamp < 4000) return;
    try {
      const lastSwReload = Number(sessionStorage.getItem('dear_sw_reload_ts') || '0');
      if (Date.now() - lastSwReload < 30000) return;
      sessionStorage.setItem('dear_sw_reload_ts', String(Date.now()));
    } catch {
      // ignore storage restrictions
    }
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      const reloadOnBlur = () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      };
      window.addEventListener('focusout', reloadOnBlur, { once: true });
      return;
    }
    refreshing = true;
    window.location.reload();
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
