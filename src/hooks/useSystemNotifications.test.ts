import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { SocialNotification } from '@/interfaces/social.interface';
import {
  getSystemNotifiedIdsStorageKey,
  SYSTEM_NOTIFICATION_ICON_PATH,
  useSystemNotifications,
} from './useSystemNotifications';

const SAMPLE_ACTOR = {
  id: 'actor-1',
  username: 'ana_books',
  displayName: 'Ana',
  avatarUrl: null,
  bio: null,
};

function makeNotification(
  id: string,
  overrides: Partial<SocialNotification> = {}
): SocialNotification {
  return {
    id,
    type: 'feed_like',
    actor: SAMPLE_ACTOR,
    targetEventId: 'item_completed:itm-1',
    targetLabel: 'Dune',
    createdAt: '2026-12-08T12:00:00Z',
    isUnread: true,
    ...overrides,
  };
}

describe('useSystemNotifications', () => {
  const originalNotification = globalThis.Notification;
  const originalServiceWorker = navigator.serviceWorker;

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile',
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: false,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({
        matches: false,
        media: '(display-mode: standalone)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: originalNotification,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: originalServiceWorker,
    });
  });

  it('requests browser permission on explicit user action and updates permission state', async () => {
    let currentPermission: NotificationPermission = 'default';
    const requestPermissionSpy = vi.fn(async () => {
      currentPermission = 'granted';
      return 'granted' as NotificationPermission;
    });

    class MockNotification {
      static get permission() {
        return currentPermission;
      }
      static requestPermission = requestPermissionSpy;
      onclick: (() => void) | null = null;
    }

    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: MockNotification,
    });

    const { result } = renderHook(() => useSystemNotifications());

    expect(result.current.permission).toBe('default');
    expect(result.current.canPromptEnable).toBe(true);
    expect(result.current.requiresIosInstall).toBe(false);

    let outcome: string = '';
    await act(async () => {
      outcome = await result.current.requestPermission();
    });

    expect(requestPermissionSpy).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('granted');
    expect(result.current.permission).toBe('granted');
    expect(result.current.canPromptEnable).toBe(false);
  });

  it('detects iOS requiring Home Screen install unless already running in standalone mode', () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    });
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: false,
    });

    const { result, unmount } = renderHook(() => useSystemNotifications());
    expect(result.current.isIos).toBe(true);
    expect(result.current.requiresIosInstall).toBe(true);
    expect(result.current.canPromptEnable).toBe(true);
    unmount();

    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: true,
    });

    const standaloneHook = renderHook(() => useSystemNotifications());
    expect(standaloneHook.result.current.isStandalone).toBe(true);
    expect(standaloneHook.result.current.requiresIosInstall).toBe(false);
  });

  it('dispatches unread notifications once via Service Worker without duplicating on re-render', async () => {
    const showNotificationSpy = vi.fn().mockResolvedValue(undefined);
    const mockRegistration = { showNotification: showNotificationSpy };

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: {},
        getRegistration: vi.fn().mockResolvedValue(mockRegistration),
        ready: Promise.resolve(mockRegistration),
      },
    });

    class MockNotification {
      static permission: NotificationPermission = 'granted';
      static requestPermission = vi.fn().mockResolvedValue('granted');
      onclick: (() => void) | null = null;
    }

    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: MockNotification,
    });

    const initialNotifications = [
      makeNotification('feed_like:1'),
      makeNotification('feed_comment:2', {
        type: 'feed_comment',
        commentPreview: 'Gran lectura',
        isUnread: false,
      }),
    ];

    const { rerender } = renderHook(
      ({ items }) =>
        useSystemNotifications({
          userId: 'user-me',
          notifications: items,
        }),
      { initialProps: { items: initialNotifications } }
    );

    await waitFor(() => {
      expect(showNotificationSpy).toHaveBeenCalledTimes(1);
    });

    expect(showNotificationSpy).toHaveBeenCalledWith(
      'Nuevo «Me gusta» en Hoardex',
      expect.objectContaining({
        body: 'A Ana le ha gustado tu actividad en Dune',
        icon: SYSTEM_NOTIFICATION_ICON_PATH,
        badge: SYSTEM_NOTIFICATION_ICON_PATH,
        tag: 'feed_like:1',
        data: { url: '/social?event=item_completed%3Aitm-1' },
      })
    );

    const persistedRaw = localStorage.getItem(
      getSystemNotifiedIdsStorageKey('user-me')
    );
    expect(persistedRaw).toContain('feed_like:1');

    // Re-render con las mismas notificaciones: no debe duplicar avisos
    rerender({ items: [...initialNotifications] });
    await act(async () => {
      await Promise.resolve();
    });
    expect(showNotificationSpy).toHaveBeenCalledTimes(1);

    // Una nueva notificación no leída sí se emite
    rerender({
      items: [
        ...initialNotifications,
        makeNotification('friend_request:3', {
          type: 'friend_request',
          isUnread: true,
        }),
      ],
    });

    await waitFor(() => {
      expect(showNotificationSpy).toHaveBeenCalledTimes(2);
    });
    expect(showNotificationSpy).toHaveBeenLastCalledWith(
      'Nueva solicitud de amistad',
      expect.objectContaining({
        tag: 'friend_request:3',
        data: { url: '/social' },
      })
    );
  });

  it('falls back to window.Notification constructor when Service Worker is unavailable', async () => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: undefined,
    });

    const constructorSpy = vi.fn();
    class MockNotification {
      static permission: NotificationPermission = 'granted';
      static requestPermission = vi.fn().mockResolvedValue('granted');
      onclick: (() => void) | null = null;
      constructor(title: string, options?: NotificationOptions) {
        constructorSpy(title, options);
      }
    }

    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: MockNotification,
    });

    renderHook(() =>
      useSystemNotifications({
        userId: 'user-fallback',
        notifications: [makeNotification('feed_like:fallback-1')],
      })
    );

    await waitFor(() => {
      expect(constructorSpy).toHaveBeenCalledTimes(1);
    });
    expect(constructorSpy).toHaveBeenCalledWith(
      'Nuevo «Me gusta» en Hoardex',
      expect.objectContaining({
        icon: '/icons/icon-192.png',
        tag: 'feed_like:fallback-1',
      })
    );
  });
});
