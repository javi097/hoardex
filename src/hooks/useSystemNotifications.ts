import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { SocialNotification } from '@/interfaces/social.interface';

export type SystemNotificationPermission = NotificationPermission | 'unsupported';

export const SYSTEM_NOTIFIED_IDS_STORAGE_PREFIX =
  'hoardex_system_notified_ids_' as const;
export const SYSTEM_NOTIFICATION_ICON_PATH = '/icons/icon-192.png' as const;

const PERMISSION_SYNC_EVENT = 'hoardex-notification-permission-change';
const MAX_STORED_SYSTEM_NOTIFIED_IDS = 250;
const MAX_BURST_NOTIFICATIONS = 5;

export interface UseSystemNotificationsOptions {
  userId?: string | null;
  notifications?: readonly SocialNotification[];
}

export interface UseSystemNotificationsReturn {
  permission: SystemNotificationPermission;
  isSupported: boolean;
  isIos: boolean;
  isStandalone: boolean;
  requiresIosInstall: boolean;
  canPromptEnable: boolean;
  requestPermission: () => Promise<SystemNotificationPermission>;
}

export function getSystemNotifiedIdsStorageKey(userId: string): string {
  return `${SYSTEM_NOTIFIED_IDS_STORAGE_PREFIX}${userId}`;
}

function readStoredSystemNotifiedIds(userId: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getSystemNotifiedIdsStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string => typeof id === 'string' && id.length > 0
    );
  } catch {
    return [];
  }
}

function writeStoredSystemNotifiedIds(
  userId: string,
  ids: readonly string[]
): string[] {
  const deduped = Array.from(new Set(ids)).slice(-MAX_STORED_SYSTEM_NOTIFIED_IDS);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        getSystemNotifiedIdsStorageKey(userId),
        JSON.stringify(deduped)
      );
    }
  } catch {
    // Ignorar errores de acceso a almacenamiento restringido
  }
  return deduped;
}

function detectIosDevice(): boolean {
  if (typeof window === 'undefined' || typeof window.navigator === 'undefined') {
    return false;
  }
  const ua = window.navigator.userAgent ?? '';
  const isStandardIos = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    /Macintosh/i.test(ua) &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  return isStandardIos || isIpadOs;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const isDisplayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navWithStandalone = window.navigator as Navigator & {
    standalone?: boolean;
  };
  return Boolean(isDisplayStandalone || navWithStandalone.standalone);
}

function detectNotificationsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    typeof Notification.requestPermission === 'function'
  );
}

function readCurrentPermission(): SystemNotificationPermission {
  if (!detectNotificationsSupported()) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Construye título, cuerpo amigable y ruta destino en Hoardex para cada notificación social.
 */
export function formatSystemNotificationPayload(
  notification: SocialNotification
): { title: string; body: string; url: string } {
  const targetSuffix = notification.targetLabel
    ? ` en ${notification.targetLabel}`
    : '';
  const eventUrl = notification.targetEventId
    ? `/social?event=${encodeURIComponent(notification.targetEventId)}`
    : '/social';

  switch (notification.type) {
    case 'friend_request':
      return {
        title: 'Nueva solicitud de amistad',
        body: `${notification.actor.displayName} (@${notification.actor.username}) te ha enviado una solicitud de amistad`,
        url: '/social',
      };
    case 'feed_like':
      return {
        title: 'Nuevo «Me gusta» en Hoardex',
        body: `A ${notification.actor.displayName} le ha gustado tu actividad${targetSuffix}`,
        url: eventUrl,
      };
    case 'feed_comment': {
      const preview = notification.commentPreview?.trim();
      return {
        title: 'Nuevo comentario en Hoardex',
        body: preview
          ? `${notification.actor.displayName} comentó${targetSuffix}: «${preview}»`
          : `${notification.actor.displayName} comentó${targetSuffix}`,
        url: eventUrl,
      };
    }
  }
}

/**
 * Envía una notificación nativa del sistema priorizando `ServiceWorkerRegistration.showNotification`
 * (necesario en Android/iOS PWA) con respaldo directo a `new Notification(...)`.
 */
export async function dispatchSystemNotification(
  notification: SocialNotification
): Promise<boolean> {
  if (
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }

  const { title, body, url } = formatSystemNotificationPayload(notification);
  const notificationOptions: NotificationOptions = {
    body,
    icon: SYSTEM_NOTIFICATION_ICON_PATH,
    badge: SYSTEM_NOTIFICATION_ICON_PATH,
    tag: notification.id,
    data: { url },
  };

  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
      let registration: ServiceWorkerRegistration | undefined;

      if (typeof navigator.serviceWorker.getRegistration === 'function') {
        registration = await navigator.serviceWorker.getRegistration();
      }

      if (
        !registration &&
        navigator.serviceWorker.ready &&
        (typeof navigator.serviceWorker.getRegistration !== 'function' ||
          Boolean(navigator.serviceWorker.controller))
      ) {
        registration = await navigator.serviceWorker.ready;
      }

      if (
        registration &&
        typeof registration.showNotification === 'function'
      ) {
        await registration.showNotification(title, notificationOptions);
        return true;
      }
    }
  } catch {
    // Si falla Service Worker, probamos el constructor Notification directo
  }

  try {
    const instance = new Notification(title, notificationOptions);
    instance.onclick = () => {
      if (typeof window !== 'undefined') {
        window.focus();
        window.location.assign(url);
      }
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Hook para solicitar permisos explícitos de notificaciones nativas del sistema
 * (Android/Chromium e iOS/iPadOS PWA) y emitir avisos sin duplicados ante
 * nuevas notificaciones sociales no leídas.
 */
export function useSystemNotifications(
  options?: UseSystemNotificationsOptions
): UseSystemNotificationsReturn {
  const userId = options?.userId ?? null;
  const notifications = options?.notifications;

  const [permission, setPermission] = useState<SystemNotificationPermission>(
    () => readCurrentPermission()
  );
  const seenIdsByUserRef = useRef<{ userId: string | null; ids: Set<string> }>({
    userId: null,
    ids: new Set(),
  });

  const isIos = detectIosDevice();
  const isStandalone = detectStandaloneMode();
  const isSupported = detectNotificationsSupported();
  const requiresIosInstall = isIos && !isStandalone;
  const canPromptEnable =
    requiresIosInstall || (isSupported && permission === 'default');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleSyncPermission = () => {
      setPermission(readCurrentPermission());
    };

    window.addEventListener(PERMISSION_SYNC_EVENT, handleSyncPermission);
    window.addEventListener('focus', handleSyncPermission);
    return () => {
      window.removeEventListener(PERMISSION_SYNC_EVENT, handleSyncPermission);
      window.removeEventListener('focus', handleSyncPermission);
    };
  }, []);

  const requestPermission =
    useCallback(async (): Promise<SystemNotificationPermission> => {
      if (requiresIosInstall) {
        toast.info(
          'En iPhone y iPad primero añade Hoardex a tu pantalla de inicio para activar las notificaciones.'
        );
        return 'unsupported';
      }

      if (!detectNotificationsSupported()) {
        toast.info('Tu navegador no admite notificaciones nativas del sistema.');
        return 'unsupported';
      }

      try {
        const nextPermission = await Notification.requestPermission();
        setPermission(nextPermission);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event(PERMISSION_SYNC_EVENT));
        }

        if (nextPermission === 'granted') {
          toast.success('Notificaciones del móvil activadas.');
        } else if (nextPermission === 'denied') {
          toast.info(
            'Has bloqueado las notificaciones. Puedes activarlas desde los ajustes de tu navegador.'
          );
        }

        return nextPermission;
      } catch {
        return readCurrentPermission();
      }
    }, [requiresIosInstall]);

  useEffect(() => {
    if (!userId || !notifications || permission !== 'granted') {
      return;
    }

    if (seenIdsByUserRef.current.userId !== userId) {
      seenIdsByUserRef.current = {
        userId,
        ids: new Set(readStoredSystemNotifiedIds(userId)),
      };
    }

    const seenSet = seenIdsByUserRef.current.ids;
    const freshUnread = notifications.filter(
      (entry) => entry.isUnread && !seenSet.has(entry.id)
    );

    if (freshUnread.length === 0) {
      return;
    }

    for (const entry of freshUnread) {
      seenSet.add(entry.id);
    }
    const persisted = writeStoredSystemNotifiedIds(
      userId,
      Array.from(seenSet)
    );
    seenIdsByUserRef.current = { userId, ids: new Set(persisted) };

    for (const entry of freshUnread.slice(0, MAX_BURST_NOTIFICATIONS)) {
      void dispatchSystemNotification(entry);
    }
  }, [userId, notifications, permission]);

  return {
    permission,
    isSupported,
    isIos,
    isStandalone,
    requiresIosInstall,
    canPromptEnable,
    requestPermission,
  };
}
