import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AdminDashboard} from './components/AdminDashboard.tsx';
import './index.css';

const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
const isAdminRoute = pathname === '/admin';

if (!isAdminRoute && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('/sw.js', {scope: '/', updateViaCache: 'none'})
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch(() => {
        // Ignore service worker registration errors in restricted iframe contexts
      });
  });
}

createRoot(document.getElementById('root')!).render(
  isAdminRoute ? <AdminDashboard /> : <App />
);

