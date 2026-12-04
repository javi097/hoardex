import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import {
  getNotificationsLastSeenKey,
  getReadNotificationsStorageKey,
  useSocialNotifications,
} from './useSocialNotifications';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { useSocialStore } from '../store/social.store';

let mockIsConfigured = true;
const mockFrom = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock('@/lib/supabase', () => ({
  get isSupabaseConfigured() {
    return mockIsConfigured;
  },
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

const CURRENT_USER: User = {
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

describe('useSocialNotifications hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured = true;
    localStorage.clear();
    useSyncStore.getState().resetSyncState();
    useCollectionsStore.setState({ collections: [] });
    useItemsStore.setState({ items: [] });
    useProfileStore.getState().clearProfile();
    useSocialStore.getState().clearSocialState();
  });

  it('returns empty notifications without querying when user is unauthenticated', async () => {
    const { result } = renderHook(() => useSocialNotifications());

    await waitFor(() => {
      expect(result.current.notifications).toEqual([]);
      expect(result.current.unreadCount).toBe(0);
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fetches likes/comments in parallel, resolves missing actor profiles and marks all as read', async () => {
    useSyncStore.getState().setUser(CURRENT_USER);
    useItemsStore.setState({
      items: [
        {
          id: 'itm-cp',
          collectionId: 'col-1',
          title: 'Cyberpunk 2077',
          statusId: 'st-1',
          meta: {},
          xpAwarded: true,
          createdAt: '2026-11-01T10:00:00Z',
          updatedAt: '2026-11-02T10:00:00Z',
        },
      ],
    });
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-1',
        requesterId: 'user-marta',
        addresseeId: 'user-me',
        status: 'pending',
        createdAt: '2026-12-01T09:00:00Z',
        updatedAt: '2026-12-01T09:00:00Z',
      },
    ]);

    const mockProfilesIn = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'user-javi',
          username: 'javi',
          display_name: 'Javi',
          avatar_url: null,
          bio: null,
        },
        {
          id: 'user-marta',
          username: 'marta',
          display_name: 'Marta',
          avatar_url: null,
          bio: null,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'feed_likes') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'like-1',
                        target_event_id: 'item_completed:itm-cp',
                        target_owner_id: 'user-me',
                        user_id: 'user-javi',
                        created_at: '2026-12-01T10:00:00Z',
                      },
                    ],
                    error: null,
                  }),
                })),
              })),
            })),
          })),
        };
      }

      if (table === 'feed_comments') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'com-1',
                        target_event_id: 'item_completed:itm-cp',
                        target_owner_id: 'user-me',
                        user_id: 'user-javi',
                        content: 'hola',
                        created_at: '2026-12-01T11:00:00Z',
                      },
                    ],
                    error: null,
                  }),
                })),
              })),
            })),
          })),
        };
      }

      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: mockProfilesIn,
          })),
        };
      }

      return {};
    });

    const { result } = renderHook(() => useSocialNotifications());

    await waitFor(() => {
      expect(result.current.notifications).toHaveLength(3);
    });

    expect(mockProfilesIn).toHaveBeenCalledWith('id', [
      'user-javi',
      'user-marta',
    ]);
    expect(result.current.unreadCount).toBe(3);
    expect(result.current.notifications[0].type).toBe('feed_comment');
    expect(result.current.notifications[0].targetLabel).toBe('Cyberpunk 2077');
    expect(result.current.notifications[0].commentPreview).toBe('hola');
    expect(result.current.notifications[0].actor.displayName).toBe('Javi');

    expect(result.current.notifications[1].type).toBe('feed_like');
    expect(result.current.notifications[2].type).toBe('friend_request');
    expect(result.current.notifications[2].actor.displayName).toBe('Marta');

    act(() => {
      result.current.markAllAsRead();
    });

    expect(result.current.unreadCount).toBe(0);
    expect(
      localStorage.getItem(getNotificationsLastSeenKey('user-me'))
    ).not.toBeNull();

    const storedReadIds = JSON.parse(
      localStorage.getItem(getReadNotificationsStorageKey('user-me')) ?? '[]'
    ) as string[];
    expect(storedReadIds).toContain('feed_comment:com-1');
    expect(storedReadIds).toContain('feed_like:like-1');
    expect(storedReadIds).toContain('friend_request:fr-1');

    // Simular cierre de sesión y vuelta al día siguiente: las notificaciones vistas siguen leídas
    localStorage.removeItem(getNotificationsLastSeenKey('user-me'));
    useSyncStore.getState().setUser(null);
    useSyncStore.getState().setUser(CURRENT_USER);

    const { result: nextDayResult } = renderHook(() => useSocialNotifications());
    await waitFor(() => {
      expect(nextDayResult.current.notifications).toHaveLength(3);
    });
    expect(nextDayResult.current.unreadCount).toBe(0);
    expect(
      nextDayResult.current.notifications.every((n) => n.isUnread === false)
    ).toBe(true);
  });

  it('loads event comments and submits quick reply on own publication', async () => {
    useSyncStore.getState().setUser(CURRENT_USER);
    useProfileStore.getState().setProfile({
      id: 'user-me',
      username: 'elena',
      displayName: 'Elena',
      avatarUrl: null,
      bio: null,
      isPublic: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const mockInsertSingle = vi.fn().mockResolvedValue({
      data: {
        id: 'com-reply-1',
        target_event_id: 'item_completed:itm-cp',
        target_owner_id: 'user-me',
        user_id: 'user-me',
        content: '¡Gracias Javi!',
        created_at: '2026-12-01T12:00:00Z',
      },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'feed_likes') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              neq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
            })),
          })),
        };
      }
      if (table === 'feed_comments') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((col: string) => {
              if (col === 'target_owner_id') {
                return {
                  neq: vi.fn(() => ({
                    order: vi.fn(() => ({
                      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                    })),
                  })),
                };
              }
              return {
                order: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'com-1',
                      target_event_id: 'item_completed:itm-cp',
                      target_owner_id: 'user-me',
                      user_id: 'user-javi',
                      content: 'hola',
                      created_at: '2026-12-01T11:00:00Z',
                    },
                  ],
                  error: null,
                }),
              };
            }),
          })),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: mockInsertSingle,
            })),
          })),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'user-javi',
                  username: 'javi',
                  display_name: 'Javi',
                  avatar_url: null,
                  bio: null,
                },
              ],
              error: null,
            }),
          })),
        };
      }
      return {};
    });

    const { result } = renderHook(() => useSocialNotifications());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    let threadComments: Awaited<
      ReturnType<typeof result.current.loadEventComments>
    > = [];
    await act(async () => {
      threadComments = await result.current.loadEventComments(
        'item_completed:itm-cp'
      );
    });
    expect(threadComments).toHaveLength(1);
    expect(threadComments[0].author?.displayName).toBe('Javi');

    let replyResult = null;
    await act(async () => {
      replyResult = await result.current.replyToEvent(
        'item_completed:itm-cp',
        '  ¡Gracias Javi!  '
      );
    });

    expect(replyResult).not.toBeNull();
    expect(mockToastSuccess).toHaveBeenCalledWith('Respuesta publicada');
  });
});
