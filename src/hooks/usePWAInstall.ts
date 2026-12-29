import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface RelatedApp {
  platform: string;
  url?: string;
}

const SESSION_LAUNCHED_PWA_KEY = 'luma_launched_as_own_pwa';
const SESSION_OPENED_EXTERNALLY_KEY = 'luma_opened_from_other_app';

function wasOpenedFromAnotherPath(): boolean {
  if (!document.referrer) return false;
  try {
    const refUrl = new URL(document.referrer);
    const currentUrl = new URL(window.location.href);
    // Different origin or a different app path on the same origin (e.g. m4dj.github.io/zbirka)
    if (refUrl.origin !== currentUrl.origin) return true;
    const currentDir = currentUrl.pathname.replace(/[^/]*$/, '');
    return !refUrl.pathname.startsWith(currentDir);
  } catch {
    return false;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [isInStandaloneHost, setIsInStandaloneHost] = useState(false);

  useEffect(() => {
    let cancelled = false;

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const fullscreenQuery = window.matchMedia('(display-mode: fullscreen)');
    const isStandaloneDisplay =
      standaloneQuery.matches ||
      fullscreenQuery.matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    // Detect explicit launch from Luma's own home-screen icon (?source=pwa)
    const params = new URLSearchParams(window.location.search);
    const hasPwaParam = params.get('source') === 'pwa';
    if (hasPwaParam) {
      try {
        sessionStorage.setItem(SESSION_LAUNCHED_PWA_KEY, '1');
        sessionStorage.removeItem(SESSION_OPENED_EXTERNALLY_KEY);
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }

    // Detect launch from another app (e.g. clicking Luma inside installed m4dj.github.io/zbirka)
    const referrerIsOtherApp = !hasPwaParam && wasOpenedFromAnotherPath();
    if (referrerIsOtherApp) {
      try {
        sessionStorage.setItem(SESSION_OPENED_EXTERNALLY_KEY, '1');
      } catch {
        // Ignore storage errors
      }
    }

    let launchedAsOwnPwa = hasPwaParam;
    let openedFromOtherApp = referrerIsOtherApp;
    try {
      if (sessionStorage.getItem(SESSION_LAUNCHED_PWA_KEY) === '1') {
        launchedAsOwnPwa = true;
      }
      if (sessionStorage.getItem(SESSION_OPENED_EXTERNALLY_KEY) === '1') {
        openedFromOtherApp = true;
      }
    } catch {
      // Ignore storage errors
    }

    // If opened inside another standalone app (like m4dj.github.io/zbirka), do NOT assume Luma is installed.
    const hostIsAnotherStandaloneApp = isStandaloneDisplay && openedFromOtherApp && !launchedAsOwnPwa;
    setIsInStandaloneHost(hostIsAnotherStandaloneApp);

    if (launchedAsOwnPwa || (isStandaloneDisplay && !openedFromOtherApp)) {
      setIsInstalled(true);
    } else {
      setIsInstalled(false);
    }

    // On Android Chrome, check whether Luma's own manifest is actually installed
    const navWithRelated = window.navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<RelatedApp[]>;
    };
    if (typeof navWithRelated.getInstalledRelatedApps === 'function') {
      navWithRelated
        .getInstalledRelatedApps()
        .then((apps) => {
          if (cancelled || !Array.isArray(apps)) return;
          if (apps.length > 0) {
            setIsInstalled(true);
            setDeferredPrompt(null);
          }
        })
        .catch(() => {
          // Silently ignore unsupported or cross-origin checks
        });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setIsInstalled(false);
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches && !openedFromOtherApp) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    standaloneQuery.addEventListener('change', onDisplayModeChange);

    return () => {
      cancelled = true;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      standaloneQuery.removeEventListener('change', onDisplayModeChange);
    };
  }, []);

  const install = async (): Promise<'installed' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return 'installed';
    }
    return 'dismissed';
  };

  return {
    isInstallable: !!deferredPrompt && !isInstalled,
    isInstalled,
    isIOS,
    isInIframe,
    isInStandaloneHost,
    install,
  };
}
