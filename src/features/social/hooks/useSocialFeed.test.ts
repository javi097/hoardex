import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import {
  SOCIAL_FEED_FOCUS_THROTTLE_MS,
  SOCIAL_FEED_POLL_INTERVAL_MS,
  useSocialFeed,
} from './useSocialFeed';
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

  it('clears feedEvents without querying Supabase when user is unauthenticated', async () => {
    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.feedEvents).toEqual([]);
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('includes own user.id alongside accepted friends and combines own and friends public activity', async () => {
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

    const mockProfilesIn = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'user-me',
          username: 'javi',
          display_name: 'Javi',
          avatar_url: null,
          bio: null,
        },
        {
          id: 'friend-1',
          username: 'alex',
          display_name: 'Alex',
          avatar_url: null,
          bio: null,
        },
      ],
      error: null,
    });

    mockItemsInSpy.mockResolvedValue({
      data: [
        {
          id: 'itm-own-1',
          user_id: 'user-me',
          collection_id: 'col-own-pub',
          title: 'Cyberpunk 2077',
          subtitle: null,
          release_year: 2020,
          cover_url: null,
          status_id: 'st-1',
          rating: 5,
          notes: 'Increíble.',
          meta: {},
          xp_awarded: true,
          review_xp_awarded: true,
          created_at: '2026-06-05T10:00:00Z',
          updated_at: '2026-06-05T18:00:00Z',
        },
        {
          id: 'itm-friend-1',
          user_id: 'friend-1',
          collection_id: 'col-friend-pub',
          title: 'Outer Wilds',
          subtitle: null,
          release_year: 2019,
          cover_url: null,
          status_id: 'st-1',
          rating: 5,
          notes: null,
          meta: {},
          xp_awarded: true,
          review_xp_awarded: false,
          created_at: '2026-06-04T10:00:00Z',
          updated_at: '2026-06-04T15:00:00Z',
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: mockProfilesIn,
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
                    id: 'col-own-pub',
                    user_id: 'user-me',
                    name: 'Mis RPG',
                    description: null,
                    icon: 'Gamepad2',
                    accent_color: '#6366f1',
                    provider: 'rawg',
                    statuses: [],
                    is_public: true,
                    created_at: '2026-01-01T00:00:00Z',
                    updated_at: '2026-01-01T00:00:00Z',
                  },
                  {
                    id: 'col-friend-pub',
                    user_id: 'friend-1',
                    name: 'Videojuegos',
                    description: null,
                    icon: 'Gamepad2',
                    accent_color: '#10b981',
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
      expect(result.current.feedEvents).toHaveLength(2);
    });

    expect(mockProfilesIn).toHaveBeenCalledWith('id', ['friend-1', 'user-me']);
    expect(result.current.feedEvents[0].author.id).toBe('user-me');
    expect(result.current.feedEvents[0].item?.title).toBe('Cyberpunk 2077');
    expect(result.current.feedEvents[1].author.id).toBe('friend-1');
    expect(result.current.feedEvents[1].item?.title).toBe('Outer Wilds');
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
      expect(result.current.feedEvents).toHaveLength(1);
    });

    expect(mockItemsInSpy).toHaveBeenCalledWith('collection_id', ['col-pub-1']);
    expect(result.current.feedEvents[0].type).toBe('item_completed');
    expect(result.current.feedEvents[0].item?.title).toBe('Outer Wilds');
    expect(
      result.current.feedEvents.some((e) => e.type === 'achievement_unlocked')
    ).toBe(false);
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

  it('fetches public community users alongside friends and places friends block before community block', async () => {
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
            in: vi.fn((_col: string, ids: string[]) => {
              if (ids.includes('comm-1')) {
                return {
                  eq: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'comm-1',
                        username: 'elena_pub',
                        display_name: 'Elena Pública',
                        avatar_url: null,
                        bio: null,
                      },
                    ],
                    error: null,
                  }),
                };
              }
              return Promise.resolve({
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
              });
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
                    id: 'col-friend-pub',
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
            eq: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'col-comm-pub',
                      user_id: 'comm-1',
                      name: 'Cine Comunidad',
                      description: null,
                      icon: 'Film',
                      accent_color: '#ec4899',
                      provider: 'tmdb',
                      statuses: [],
                      is_public: true,
                      created_at: '2026-01-01T00:00:00Z',
                      updated_at: '2026-06-20T00:00:00Z',
                    },
                  ],
                  error: null,
                }),
              })),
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
            in: vi.fn((_col: string, colIds: string[]) => {
              if (colIds.includes('col-comm-pub')) {
                return {
                  order: vi.fn(() => ({
                    limit: vi.fn().mockResolvedValue({
                      data: [
                        {
                          id: 'itm-comm-1',
                          user_id: 'comm-1',
                          collection_id: 'col-comm-pub',
                          title: 'Persona',
                          subtitle: null,
                          release_year: 1966,
                          cover_url: null,
                          status_id: 'st-1',
                          rating: 5,
                          notes: null,
                          meta: {},
                          xp_awarded: true,
                          review_xp_awarded: false,
                          created_at: '2026-06-20T12:00:00Z',
                          updated_at: '2026-06-20T12:00:00Z',
                        },
                      ],
                      error: null,
                    }),
                  })),
                };
              }
              return Promise.resolve({
                data: [
                  {
                    id: 'itm-friend-older',
                    user_id: 'friend-1',
                    collection_id: 'col-friend-pub',
                    title: 'Hollow Knight',
                    subtitle: null,
                    release_year: 2017,
                    cover_url: null,
                    status_id: 'st-1',
                    rating: 5,
                    notes: null,
                    meta: {},
                    xp_awarded: true,
                    review_xp_awarded: false,
                    created_at: '2026-06-01T10:00:00Z',
                    updated_at: '2026-06-01T10:00:00Z',
                  },
                ],
                error: null,
              });
            }),
          })),
        };
      }
      return {};
    });

    const { result } = renderHook(() => useSocialFeed());

    await waitFor(() => {
      expect(result.current.feedEvents).toHaveLength(2);
    });

    expect(result.current.feedEvents[0].item?.title).toBe('Hollow Knight');
    expect(result.current.feedEvents[0].audience).toBe('friend');
    expect(result.current.feedEvents[1].item?.title).toBe('Persona');
    expect(result.current.feedEvents[1].audience).toBe('community');
  });

  it('polls silently every 30s only when visible and refreshes on focus after throttle', async () => {
    vi.useFakeTimers();
    try {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });

      useSyncStore.getState().setUser(sampleUser);

      let profileCallCount = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === 'profiles') {
          profileCallCount += 1;
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'user-me',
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
        if (table === 'collections') {
          return {
            select: vi.fn(() => ({
              in: vi.fn(() => ({
                eq: vi.fn().mockResolvedValue({ data: [], error: null }),
              })),
              eq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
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
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        };
      });

      renderHook(() => useSocialFeed());

      // Carga inicial en montaje
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(profileCallCount).toBe(1);

      // Polling automático a los 30s con pestaña visible
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SOCIAL_FEED_POLL_INTERVAL_MS);
      });
      expect(profileCallCount).toBe(2);

      // Si la pestaña está oculta, el intervalo de 30s no realiza peticiones
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SOCIAL_FEED_POLL_INTERVAL_MS);
      });
      expect(profileCallCount).toBe(2);

      // Al volver visible y disparar focus tras pasar el throttle, refresca de inmediato
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SOCIAL_FEED_FOCUS_THROTTLE_MS + 100);
        window.dispatchEvent(new Event('focus'));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(profileCallCount).toBe(3);
    } finally {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      vi.useRealTimers();
    }
  });
});
