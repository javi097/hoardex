import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { useSocialFeed } from './useSocialFeed';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useSocialStore } from '../store/social.store';

let mockIsConfigured = true;
const mockFrom = vi.fn();
const mockItemsInSpy = vi.fn();

vi.mock('@/lib/supabase', () => ({
  get isSupabaseConfigured() {
    return mockIsConfigured;
  },
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

describe('useSocialFeed hook', () => {
  const sampleUser: User = {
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

  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured = true;
    useSyncStore.getState().resetSyncState();
    useSocialStore.getState().clearSocialState();
  });

  it('clears feedEvents without querying Supabase when there are no accepted friends', async () => {
    useSyncStore.getState().setUser(sampleUser);
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-pending',
        requesterId: 'user-me',
        addresseeId: 'user-2',
        status: 'pending',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
    ]);

    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.feedEvents).toEqual([]);
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fetches public collections first and filters items strictly by publicCollectionIds', async () => {
    useSyncStore.getState().setUser(sampleUser);
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-1',
        requesterId: 'user-me',
        addresseeId: 'friend-1',
        status: 'accepted',
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
    ]);

    mockItemsInSpy.mockResolvedValue({
      data: [
        {
          id: 'itm-pub-1',
          user_id: 'friend-1',
          collection_id: 'col-pub-1',
          title: 'Outer Wilds',
          subtitle: null,
          release_year: 2019,
          cover_url: 'https://example.com/ow.jpg',
          status_id: 'st-1',
          rating: 5,
          notes: 'Inolvidable.',
          meta: {},
          xp_awarded: true,
          review_xp_awarded: true,
          created_at: '2026-06-01T10:00:00Z',
          updated_at: '2026-06-04T15:00:00Z',
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'friend-1',
                  username: 'alex',
                  display_name: 'Alex',
                  avatar_url: null,
                  bio: null,
                },
              ],
              error: null,
            }),
          })),
        };
      }
      if (table === 'collections') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'col-pub-1',
                    user_id: 'friend-1',
                    name: 'Videojuegos',
                    description: null,
                    icon: 'Gamepad2',
                    accent_color: '#6366f1',
                    provider: 'rawg',
                    statuses: [],
                    is_public: true,
                    created_at: '2026-01-01T00:00:00Z',
                    updated_at: '2026-01-01T00:00:00Z',
                  },
                ],
                error: null,
              }),
            })),
          })),
        };
      }
      if (table === 'gamification_state') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  user_id: 'friend-1',
                  unlocked_achievements: [
                    {
                      achievementId: 'first_item',
                      unlockedAt: '2026-06-02T12:00:00Z',
                    },
                  ],
                },
              ],
              error: null,
            }),
          })),
        };
      }
      if (table === 'items') {
        return {
          select: vi.fn(() => ({
            in: mockItemsInSpy,
          })),
        };
      }
      return {};
    });

    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.feedEvents).toHaveLength(2);
    });

    expect(mockItemsInSpy).toHaveBeenCalledWith('collection_id', ['col-pub-1']);
    expect(result.current.feedEvents[0].type).toBe('item_completed');
    expect(result.current.feedEvents[0].item?.title).toBe('Outer Wilds');
    expect(result.current.feedEvents[1].type).toBe('achievement_unlocked');
    expect(result.current.error).toBeNull();
  });

  it('skips querying items when friends have zero public collections', async () => {
    useSyncStore.getState().setUser(sampleUser);
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-1',
        requesterId: 'user-me',
        addresseeId: 'friend-1',
        status: 'accepted',
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
    ]);

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'friend-1',
                  username: 'alex',
                  display_name: 'Alex',
                  avatar_url: null,
                  bio: null,
                },
              ],
              error: null,
            }),
          })),
        };
      }
      if (table === 'collections') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            })),
          })),
        };
      }
      if (table === 'gamification_state') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        };
      }
      if (table === 'items') {
        return {
          select: vi.fn(() => ({
            in: mockItemsInSpy,
          })),
        };
      }
      return {};
    });

    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockItemsInSpy).not.toHaveBeenCalled();
    expect(result.current.feedEvents).toEqual([]);
  });

  it('captures network or Supabase query errors cleanly without leaving loading stuck', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    useSyncStore.getState().setUser(sampleUser);
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-1',
        requesterId: 'user-me',
        addresseeId: 'friend-1',
        status: 'accepted',
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
    ]);

    mockFrom.mockImplementation((table: string) => {
      if (table === 'collections') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: null,
            error: { message: 'permission denied for table profiles' },
          }),
        })),
      };
    });

    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.error).toBe('permission denied for table profiles');
    });
    expect(result.current.isLoading).toBe(false);
    consoleSpy.mockRestore();
  });

  it('includes activity from accepted friends with private profiles while keeping collections filtered by is_public', async () => {
    const profileEqSpy = vi.fn();
    const collectionEqSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'col-pub-priv-prof',
          user_id: 'friend-private',
          name: 'Lecturas',
          description: null,
          icon: 'BookOpen',
          accent_color: '#10b981',
          provider: 'openLibrary',
          statuses: [],
          is_public: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
      error: null,
    });

    useSyncStore.getState().setUser(sampleUser);
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-priv',
        requesterId: 'user-me',
        addresseeId: 'friend-private',
        status: 'accepted',
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      },
    ]);

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'friend-private',
                  username: 'priv_friend',
                  display_name: 'Amigo Privado',
                  avatar_url: null,
                  bio: 'Cuenta privada',
                },
              ],
              error: null,
            }),
            eq: profileEqSpy,
          })),
        };
      }
      if (table === 'collections') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: collectionEqSpy,
            })),
          })),
        };
      }
      if (table === 'gamification_state') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        };
      }
      if (table === 'items') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'itm-priv-friend',
                  user_id: 'friend-private',
                  collection_id: 'col-pub-priv-prof',
                  title: 'Dune',
                  subtitle: null,
                  release_year: 1965,
                  cover_url: null,
                  status_id: 'st-1',
                  rating: 5,
                  notes: null,
                  meta: {},
                  xp_awarded: true,
                  review_xp_awarded: false,
                  created_at: '2026-06-01T10:00:00Z',
                  updated_at: '2026-06-03T10:00:00Z',
                },
              ],
              error: null,
            }),
          })),
        };
      }
      return {};
    });

    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.feedEvents).toHaveLength(1);
    });

    expect(profileEqSpy).not.toHaveBeenCalled();
    expect(collectionEqSpy).toHaveBeenCalledWith('is_public', true);
    expect(result.current.feedEvents[0].author.username).toBe('priv_friend');
    expect(result.current.feedEvents[0].item?.title).toBe('Dune');
  });
});
