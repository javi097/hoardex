import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt: () => Promise<void>;
}

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export type PwaPlatform = 'ios' | 'android' | 'desktop';

export interface UsePwaInstallReturn {
  platform: PwaPlatform;
  canInstall: boolean;
  canNativeInstall: boolean;
  isStandalone: boolean;
  isIosInstallable: boolean;
  showInstallGuide: boolean;
  openInstallGuide: () => void;
  closeInstallGuide: () => void;
  promptInstall: () => Promise<PwaInstallOutcome>;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;

  const isDisplayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  const navigatorWithStandalone = window.navigator as Navigator & {
    standalone?: boolean;
  };

  return Boolean(isDisplayStandalone || navigatorWithStandalone.standalone);
}

function detectPlatform(): PwaPlatform {
  if (typeof window === 'undefined' || typeof window.navigator === 'undefined') {
    return 'desktop';
  }

  const ua = window.navigator.userAgent ?? '';
  const isStandardIos = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    /Macintosh/i.test(ua) &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;

  if (isStandardIos || isIpadOs) {
    return 'ios';
  }

  if (/Android/i.test(ua)) {
    return 'android';
  }

  return 'desktop';
}

/**
 * Hook que captura `beforeinstallprompt` (Chrome/Edge), detecta la plataforma
 * (`ios`, `android`, `desktop`) para ofrecer la guía visual manual cuando no
 * hay prompt nativo y comprueba si la app ya se ejecuta como PWA instalada (`standalone`).
 */
export function usePwaInstall(): UsePwaInstallReturn {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    detectStandaloneMode()
  );
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const platform = detectPlatform();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowInstallGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsStandalone(true);
        setDeferredPrompt(null);
        setShowInstallGuide(false);
      }
    };

    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
    }

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleMediaChange);
      }
    };
  }, []);

  const openInstallGuide = useCallback(() => {
    setShowInstallGuide(true);
  }, []);

  const closeInstallGuide = useCallback(() => {
    setShowInstallGuide(false);
  }, []);

  const promptInstall = useCallback(async (): Promise<PwaInstallOutcome> => {
    if (!deferredPrompt) {
      return 'unavailable';
    }

    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      setIsStandalone(true);
      setShowInstallGuide(false);
    }
    return choice.outcome;
  }, [deferredPrompt]);

  const canNativeInstall = !isStandalone && deferredPrompt !== null;

  return {
    platform,
    canInstall: !isStandalone,
    canNativeInstall,
    isStandalone,
    isIosInstallable: !isStandalone && platform === 'ios',
    showInstallGuide,
    openInstallGuide,
    closeInstallGuide,
    promptInstall,
  };
}
