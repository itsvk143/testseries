'use client';

import { useEffect, useState, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { clearAccountHierarchyCache, requestPersistentStorage } from '@/lib/pollHierarchyDb';

export default function PwaManager() {
  const { data: session, status } = useSession();
  const [isOffline, setIsOffline] = useState(false);
  const [updateWaiting, setUpdateWaiting] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const prevEmailRef = useRef(null);

  // 1. Register Service Worker + listen for updates & background sync messages
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);

    const onOnline = () => {
      setIsOffline(false);
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        navigator.serviceWorker.ready
          .then((reg) => reg.sync?.register('polltest-hierarchy-sync'))
          .catch(() => {});
      }
    };
    const onOffline = () => setIsOffline(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          if (reg.waiting) {
            setUpdateWaiting(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateWaiting(newWorker);
              }
            });
          });
        })
        .catch(() => {});

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    }

    // Request persistent storage gracefully
    requestPersistentStorage().catch(() => {});

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  // 2. Isolate & clean user-scoped local caches on logout or account switch
  useEffect(() => {
    const currentEmail = session?.user?.email?.trim().toLowerCase() || null;

    if (status === 'unauthenticated' && prevEmailRef.current) {
      clearAccountHierarchyCache(prevEmailRef.current).catch(() => {});
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_CACHES' });
      }
      prevEmailRef.current = null;
      return;
    }

    if (status === 'authenticated' && currentEmail) {
      if (prevEmailRef.current && prevEmailRef.current !== currentEmail) {
        clearAccountHierarchyCache(prevEmailRef.current).catch(() => {});
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_CACHES' });
        }
      }
      prevEmailRef.current = currentEmail;
    }
  }, [status, session?.user?.email]);

  const handleApplyUpdate = () => {
    if (!updateWaiting) return;
    updateWaiting.postMessage({ type: 'SKIP_WAITING' });
    setUpdateWaiting(null);
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } catch {}
    setInstallPrompt(null);
  };

  return (
    <>
      {isOffline && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '16px',
            left: '16px',
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.95)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            color: '#fcd34d',
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '0.82rem',
            fontWeight: 600,
            boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
            maxWidth: 'calc(100vw - 32px)',
          }}
        >
          Offline Mode — Cached hierarchy available. Payments &amp; submissions require internet.
        </div>
      )}

      {updateWaiting && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            bottom: isOffline ? '64px' : '16px',
            right: '16px',
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.96)',
            border: '1px solid rgba(99, 102, 241, 0.5)',
            color: '#e0e7ff',
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
          }}
        >
          <span>New PollTest update ready</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            style={{
              background: '#6366f1',
              color: '#fff',
              border: 'none',
              borderRadius: '7px',
              padding: '5px 10px',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Update
          </button>
        </div>
      )}

      {installPrompt && !isOffline && !updateWaiting && (
        <div
          style={{
            position: 'fixed',
            bottom: '16px',
            right: '16px',
            zIndex: 9998,
            background: 'rgba(15, 23, 42, 0.94)',
            border: '1px solid rgba(168, 85, 247, 0.45)',
            color: '#e2e8f0',
            padding: '8px 12px',
            borderRadius: '10px',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.4)',
          }}
        >
          <span>Install PollTest App</span>
          <button
            type="button"
            onClick={handleInstall}
            style={{
              background: 'linear-gradient(135deg, #6366f1, #a855f7)',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 10px',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Install
          </button>
          <button
            type="button"
            aria-label="Dismiss install prompt"
            onClick={() => setInstallPrompt(null)}
            style={{
              background: 'transparent',
              color: '#94a3b8',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.9rem',
              padding: '0 4px',
            }}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
