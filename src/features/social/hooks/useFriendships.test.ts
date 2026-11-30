import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { useFriendships } from './useFriendships';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useSocialStore } from '../store/social.store';
import { toast } from 'sonner';

let mockIsConfigured = true;
const mockFrom = vi.fn();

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
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('useFriendships hook', () => {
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

  const sampleFriendshipRow = {
    id: 'fr-1',
    requester_id: 'user-other',
    addressee_id: 'user-me',
    status: 'pending' as const,
    created_at: '2026-06-01T10:00:00Z',
    updated_at: '2026-06-01T10:00:00Z',
  };

  const sampleProfileRow = {
    id: 'user-other',
    username: 'other_user',
    display_name: 'Other User',
    avatar_url: 'https://example.com/other.jpg',
    bio: 'Fanático del rol',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured = true;
    useSyncStore.getState().resetSyncState();
    useSocialStore.getState().clearSocialState();
  });

  it('clears social store and avoids remote calls when user is null', async () => {
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-stale',
        requesterId: 'a',
        addresseeId: 'b',
        status: 'accepted',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ]);

    const { result } = renderHook(() => useFriendships());

    await waitFor(() => {
      expect(result.current.friendships).toEqual([]);
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fetches friendships once across multiple mounts and hydrates counterpart profiles', async () => {
    let friendshipQueries = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'friendships') {
        friendshipQueries += 1;
        return {
          select: vi.fn(() => ({
            or: vi.fn().mockResolvedValue({
              data: [sampleFriendshipRow],
              error: null,
            }),
          })),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [sampleProfileRow],
              error: null,
            }),
          })),
        };
      }
      return {};
    });

    useSyncStore.getState().setUser(sampleUser);

    const hook1 = renderHook(() => useFriendships());
    const hook2 = renderHook(() => useFriendships());

    await waitFor(() => {
      expect(hook1.result.current.friendships).toHaveLength(1);
    });

    expect(friendshipQueries).toBe(1);
    expect(hook2.result.current.friendships).toHaveLength(1);
    expect(hook1.result.current.pendingReceivedRequests).toHaveLength(1);
    expect(hook1.result.current.friendProfiles['user-other'].username).toBe(
      'other_user'
    );
  });

  it('searchUsers queries public and private profiles excluding current user and sanitizes query', async () => {
    const orMock = vi.fn(() => ({
      limit: vi.fn().mockResolvedValue({
        data: [
          sampleProfileRow,
          {
            id: 'user-private',
            username: 'private_other',
            display_name: 'Private Other',
            avatar_url: null,
            bio: 'Cuenta privada',
          },
        ],
        error: null,
      }),
    }));

    mockFrom.mockImplementation((table: string) => {
      if (table === 'friendships') {
        return {
          select: vi.fn(() => ({
            or: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            neq: vi.fn(() => ({
              or: orMock,
            })),
          })),
        };
      }
      return {};
    });

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useFriendships());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Búsqueda vacía no consulta
    const emptyRes = await result.current.searchUsers('   @@@ ');
    expect(emptyRes).toEqual([]);

    const results = await result.current.searchUsers(' @other_,() ');
    expect(orMock).toHaveBeenCalledWith(
      'username.ilike.%other%,display_name.ilike.%other%'
    );
    expect(results).toHaveLength(2);
    expect(results[0].username).toBe('other_user');
    expect(results[1].username).toBe('private_other');
  });

  it('sendFriendRequest creates pending request and handles 23505 cross-request collision (CL-01)', async () => {
    let insertAttempts = 0;

    mockFrom.mockImplementation((table: string) => {
      if (table === 'friendships') {
        return {
          select: vi.fn(() => ({
            or: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn().mockImplementation(async () => {
                insertAttempts += 1;
                if (insertAttempts === 1) {
                  return {
                    data: {
                      id: 'fr-new',
                      requester_id: 'user-me',
                      addressee_id: 'user-other',
                      status: 'pending',
                      created_at: '2026-06-05T10:00:00Z',
                      updated_at: '2026-06-05T10:00:00Z',
                    },
                    error: null,
                  };
                }
                return {
                  data: null,
                  error: { code: '23505', message: 'duplicate key value' },
                };
              }),
            })),
          })),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: sampleProfileRow,
                error: null,
              }),
            })),
          })),
        };
      }
      return {};
    });

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useFriendships());

    // Intento 1: éxito
    let res1: { success: boolean; error?: string } = { success: false };
    await act(async () => {
      res1 = await result.current.sendFriendRequest('user-other');
    });
    expect(res1.success).toBe(true);
    expect(result.current.pendingSentRequests).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith('Solicitud de amistad enviada');

    // Intento 2: colisión 23505
    let res2: { success: boolean; error?: string } = { success: true };
    await act(async () => {
      res2 = await result.current.sendFriendRequest('user-other');
    });
    expect(res2.success).toBe(false);
    expect(toast.info).toHaveBeenCalledWith(
      'Ya existe una solicitud o amistad activa con este coleccionista.'
    );
  });

  it('acceptFriendRequest updates status to accepted and removeFriendship deletes it', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'friendships') {
        return {
          select: vi.fn(() => ({
            or: vi.fn().mockResolvedValue({
              data: [sampleFriendshipRow],
              error: null,
            }),
          })),
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { ...sampleFriendshipRow, status: 'accepted' },
                    error: null,
                  }),
                })),
              })),
            })),
          })),
          delete: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ error: null }),
          })),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [sampleProfileRow],
              error: null,
            }),
          })),
        };
      }
      return {};
    });

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useFriendships());

    await waitFor(() => {
      expect(result.current.pendingReceivedRequests).toHaveLength(1);
    });

    await act(async () => {
      const acceptRes = await result.current.acceptFriendRequest('fr-1');
      expect(acceptRes.success).toBe(true);
    });
    expect(result.current.acceptedFriendIds).toEqual(['user-other']);
    expect(result.current.pendingReceivedRequests).toHaveLength(0);

    await act(async () => {
      const removeRes = await result.current.removeFriendship('fr-1');
      expect(removeRes.success).toBe(true);
    });
    expect(result.current.friendships).toHaveLength(0);
    expect(result.current.acceptedFriendIds).toEqual([]);
  });
});
