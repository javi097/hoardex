import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { NotificationsMenu } from './NotificationsMenu';
import type { User } from '@supabase/supabase-js';
import type { SocialNotification } from '@/interfaces/social.interface';

let mockUser: User | null = null;
let mockIsConfigured = true;
let mockNotifications: SocialNotification[] = [];
let mockUnreadCount = 0;
const mockMarkAllAsRead = vi.fn();
const mockRefreshNotifications = vi.fn().mockResolvedValue(undefined);

vi.mock('@/features/sync/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    isSupabaseConfigured: mockIsConfigured,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../hooks/useSocialNotifications', () => ({
  useSocialNotifications: () => ({
    notifications: mockNotifications,
    unreadCount: mockUnreadCount,
    isLoading: false,
    markAllAsRead: mockMarkAllAsRead,
    refreshNotifications: mockRefreshNotifications,
    loadEventComments: vi.fn().mockResolvedValue([]),
    replyToEvent: vi.fn().mockResolvedValue(null),
  }),
}));

const SAMPLE_USER: User = {
  id: 'user-me',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
  email: 'me@hoardex.app',
  phone: '',
  role: 'authenticated',
  updated_at: '2026-01-01T00:00:00Z',
};

const ACTOR_JAVI = {
  id: 'user-javi',
  username: 'javi',
  displayName: 'Javi',
  avatarUrl: null,
  bio: null,
};

function renderMenu() {
  return render(
    <MemoryRouter>
      <NotificationsMenu />
    </MemoryRouter>
  );
}

describe('NotificationsMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = SAMPLE_USER;
    mockIsConfigured = true;
    mockNotifications = [];
    mockUnreadCount = 0;
  });

  it('renders nothing when unauthenticated', () => {
    mockUser = null;
    const { container } = renderMenu();
    expect(container.firstChild).toBeNull();
  });

  it('renders bell trigger with unread badge, calls markAllAsRead and hides thread link on feed_like', () => {
    mockUnreadCount = 2;
    mockNotifications = [
      {
        id: 'friend_request:fr-1',
        type: 'friend_request',
        actor: ACTOR_JAVI,
        createdAt: new Date().toISOString(),
        isUnread: true,
      },
      {
        id: 'feed_like:l-1',
        type: 'feed_like',
        actor: ACTOR_JAVI,
        targetEventId: 'item_completed:itm-1',
        targetLabel: 'Cyberpunk 2077',
        createdAt: new Date().toISOString(),
        isUnread: true,
      },
    ];

    renderMenu();

    const badge = screen.getByTestId('notifications-unread-badge');
    expect(badge.textContent).toBe('2');

    const trigger = screen.getByRole('button', {
      name: /Notificaciones \(2 sin leer\)/i,
    });
    fireEvent.click(trigger);

    expect(mockMarkAllAsRead).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/te ha enviado una solicitud de amistad/i)
    ).toBeDefined();
    expect(
      screen.getByText(/le ha gustado tu actividad en Cyberpunk 2077/i)
    ).toBeDefined();
    expect(screen.getByRole('link', { name: /Ver solicitudes/i })).toBeDefined();

    // feed_like no muestra botón ni enlace "Ver hilo"
    expect(screen.queryByRole('link', { name: /Ver hilo/i })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('renders feed_comment with direct /social?event=... link and closes popover on click without inline reply form', () => {
    mockNotifications = [
      {
        id: 'feed_comment:c-1',
        type: 'feed_comment',
        actor: ACTOR_JAVI,
        targetEventId: 'item_completed:itm-cp',
        targetLabel: 'Cyberpunk 2077',
        commentPreview: 'hola',
        createdAt: new Date().toISOString(),
        isUnread: false,
      },
    ];

    renderMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    expect(
      screen.getByText(/comentó en Cyberpunk 2077: «hola»/i)
    ).toBeDefined();
    expect(screen.queryByRole('textbox')).toBeNull();

    const threadLink = screen.getByRole('link', { name: 'Ver hilo' });
    expect(threadLink.getAttribute('href')).toBe(
      '/social?event=item_completed%3Aitm-cp'
    );

    fireEvent.click(threadLink);
    expect(
      screen.queryByRole('region', { name: 'Notificaciones sociales' })
    ).toBeNull();
  });

  it('shows all unread notifications with red dots and caps previously read notifications at 3 in muted state', () => {
    mockUnreadCount = 2;
    mockNotifications = [
      {
        id: 'feed_like:unread-1',
        type: 'feed_like',
        actor: ACTOR_JAVI,
        targetEventId: 'item_completed:u1',
        targetLabel: 'Unread Uno',
        createdAt: '2026-12-04T12:00:00Z',
        isUnread: true,
      },
      {
        id: 'feed_like:unread-2',
        type: 'feed_like',
        actor: ACTOR_JAVI,
        targetEventId: 'item_completed:u2',
        targetLabel: 'Unread Dos',
        createdAt: '2026-12-04T11:50:00Z',
        isUnread: true,
      },
      ...Array.from({ length: 5 }, (_, idx) => ({
        id: `feed_like:read-${idx + 1}`,
        type: 'feed_like' as const,
        actor: ACTOR_JAVI,
        targetEventId: `item_completed:r${idx + 1}`,
        targetLabel: `Leida ${idx + 1}`,
        createdAt: `2026-12-03T1${idx}:00:00Z`,
        isUnread: false,
      })),
    ];

    renderMenu();
    fireEvent.click(
      screen.getByRole('button', { name: /Notificaciones \(2 sin leer\)/i })
    );

    expect(screen.getAllByTestId('notification-unread-dot')).toHaveLength(2);
    expect(screen.getByText(/Unread Uno/i)).toBeDefined();
    expect(screen.getByText(/Unread Dos/i)).toBeDefined();
    expect(screen.getByText(/Leida 1/i)).toBeDefined();
    expect(screen.getByText(/Leida 3/i)).toBeDefined();
    expect(screen.queryByText(/Leida 4/i)).toBeNull();
    expect(screen.queryByText(/Leida 5/i)).toBeNull();
  });

  it('shows Activar notificaciones en el móvil banner when permission is default and requests permission on click', () => {
    const originalNotification = globalThis.Notification;
    const requestPermissionSpy = vi.fn().mockResolvedValue('granted');

    class MockNotification {
      static permission: NotificationPermission = 'default';
      static requestPermission = requestPermissionSpy;
    }

    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: MockNotification,
    });

    try {
      renderMenu();
      fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));

      const enableBtn = screen.getByRole('button', {
        name: /Activar notificaciones en el móvil/i,
      });
      expect(enableBtn).toBeDefined();

      fireEvent.click(enableBtn);
      expect(requestPermissionSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        value: originalNotification,
      });
    }
  });
});
