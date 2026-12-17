'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Download, Share, X } from 'lucide-react';
import { getTutorialState, TUTORIAL_CHANGE_EVENT } from '@/utils/profileStorage';

const DISMISS_KEY = 'unfugly_pwa_dismissed_at';
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
const SHOW_DELAY_MS = 6000;

// Chromium fires this before showing its own install UI; it is not in the DOM lib typings.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  const iPadOs = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(ua) || iPadOs;
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

const subscribeNever = () => () => {};
const serverFalse = () => false;

/** iOS has no install prompt event, so the banner shows manual steps there instead. */
function canShowIosHint(): boolean {
  return isIos() && !isStandalone() && !recentlyDismissed();
}

// The tutorial status lives in the cached profile; both events mean it may have changed.
function subscribeTutorial(onChange: () => void): () => void {
  window.addEventListener(TUTORIAL_CHANGE_EVENT, onChange);
  window.addEventListener('unfuglyProfileUpdated', onChange);
  return () => {
    window.removeEventListener(TUTORIAL_CHANGE_EVENT, onChange);
    window.removeEventListener('unfuglyProfileUpdated', onChange);
  };
}

function tutorialSettled(): boolean {
  return getTutorialState().webapp !== 'not_done';
}

/**
 * Registers the offline service worker and shows a one-time, dismissible
 * "install the app" banner (native prompt on Chromium, instructions on iOS).
 */
export default function PwaManager() {
  const pathname = usePathname();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const iosHint = useSyncExternalStore(subscribeNever, canShowIosHint, serverFalse);
  const tutorialDone = useSyncExternalStore(subscribeTutorial, tutorialSettled, serverFalse);
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  // Service worker: production only, so dev hot-reload never fights a stale cache.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;

    // Kill switch: deploy with NEXT_PUBLIC_DISABLE_SW=1 to remove the worker and its caches from
    // every browser on its next online visit (page loads are network-first, so this code reaches them).
    if (process.env.NEXT_PUBLIC_DISABLE_SW === '1') {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .then(() => caches.keys())
        .then((names) => Promise.all(names.filter((n) => n.startsWith('unfugly-')).map((n) => caches.delete(n))))
        .catch(() => {});
      return;
    }

    const build = encodeURIComponent(process.env.NEXT_PUBLIC_BUILD_ID || 'dev');
    // Tell the worker which build assets this page loaded, so code-split chunks (sidebar, bottom
    // nav, tutorial) that are not listed in the HTML are available offline too.
    const reportLoadedAssets = () => {
      navigator.serviceWorker.ready
        .then((reg) => {
          const urls = Array.from(
            new Set(
              performance
                .getEntriesByType('resource')
                .map((e) => e.name)
                .filter((u) => u.includes('/_next/static/'))
            )
          );
          if (urls.length) reg.active?.postMessage({ type: 'CACHE_URLS', urls });
        })
        .catch(() => {});
    };
    const register = () =>
      navigator.serviceWorker
        .register(`/sw.js?v=${build}`, { scope: '/' })
        .then(() => window.setTimeout(reportLoadedAssets, 3000))
        .catch(() => {});
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);

  // Install eligibility. Chromium only fires `beforeinstallprompt` while the app is not
  // installed, so the event itself is the "can install" signal (it fires again after an uninstall).
  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const timer = window.setTimeout(() => setReady(true), SHOW_DELAY_MS);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  // Show only once there is something to offer, never on login, and not while the tutorial is pending.
  const visible =
    ready && !dismissed && (Boolean(deferred) || iosHint) && pathname !== '/login' && tutorialDone;

  const dismiss = useCallback(() => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
    setDismissed(true);
  }, []);

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome !== 'accepted') dismiss();
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Unfugly"
      className="fixed z-[55] left-3 right-3 bottom-[7.5rem] sm:left-auto sm:right-4 sm:w-[22rem] lg:bottom-6 lg:right-6 rounded-2xl border border-white/10 bg-[#1c1c1e]/95 backdrop-blur-2xl shadow-2xl p-4"
    >
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        className="absolute top-2.5 right-2.5 p-1 rounded-lg text-gray-500 hover:text-white hover:bg-white/5 transition"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex items-start gap-3 pr-5">
        <Image src="/icon-192.png" alt="" width={40} height={40} unoptimized className="w-10 h-10 rounded-xl shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-white leading-tight">Install Unfugly</p>
          {deferred ? (
            <p className="text-xs text-gray-400 mt-1">Add it to your home screen for one-tap access and offline viewing.</p>
          ) : (
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              Tap <Share className="inline w-3.5 h-3.5 -mt-0.5 text-brand-light" /> Share, then <b className="text-gray-200">Add to Home Screen</b>.
            </p>
          )}
        </div>
      </div>

      <div className="flex gap-2 mt-3">
        <button onClick={dismiss} className="flex-1 px-3 py-2 rounded-lg text-xs font-semibold text-gray-300 bg-white/5 hover:bg-white/10 transition-colors">
          Not now
        </button>
        {deferred && (
          <button onClick={install} className="flex-1 px-3 py-2 rounded-lg text-xs font-bold text-white bg-brand hover:bg-brand-dark transition-colors flex items-center justify-center gap-1.5">
            <Download className="w-3.5 h-3.5" />
            Install
          </button>
        )}
      </div>
    </div>
  );
}
