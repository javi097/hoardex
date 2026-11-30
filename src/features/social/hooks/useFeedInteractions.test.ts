import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { useFeedInteractions } from './useFeedInteractions';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { useSocialStore } from '../store/social.store';
import type {
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';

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

const FRIEND_ALEX: UserSearchResult = {
  id: 'friend-alex',
  username: 'alex',
  displayName: 'Alex',
  avatarUrl: null,
  bio: null,
};

const SAMPLE_EVENTS: SocialFeedEvent[] = [
  {
    id: 'item:itm-1',
    type: 'item_completed',
    timestamp: '2026-11-30T10:00:00Z',
    author: FRIEND_ALEX,
    item: { id: 'itm-1', title: 'Hollow Knight' },
  },
  {
    id: 'achievement:friend-alex:first_item',
    type: 'achievement_unlocked',
    timestamp: '2026-11-29T10:00:00Z',
    author: FRIEND_ALEX,
    achievement: {
      id: 'first_item',
      title: 'Primer tesoro',
      description: 'Añade tu primer ítem',
      icon: 'PackagePlus',
      tier: 'bronze',
    },
  },
];

describe('useFeedInteractions hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured = true;
    useSyncStore.getState().resetSyncState();
    useProfileStore.getState().clearProfile();
    useSocialStore.getState().clearSocialState();
  });

  it('clears interactions without querying Supabase when unauthenticated or without events', async () => {
    const { result, unmount } = renderHook(() =>
      useFeedInteractions(SAMPLE_EVENTS)
    );

    await waitFor(() => {
      expect(result.current.interactionsByEvent).toEqual({});
    });
    expect(mockFrom).not.toHaveBeenCalled();
    unmount();

    act(() => {
      useSyncStore.getState().setUser(CURRENT_USER);
    });
    const { result: emptyResult } = renderHook(() => useFeedInteractions([]));

    await waitFor(() => {
      expect(emptyResult.current.interactionsByEvent).toEqual({});
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('loads batched likes/comments and fetches missing commenter profiles (CL-04)', async () => {
    useSyncStore.getState().setUser(CURRENT_USER);
    useSocialStore.getState().setFriendProfiles({
      'friend-alex': FRIEND_ALEX,
    });

    const mockProfilesIn = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'friend-marta',
          username: 'marta',
          display_name: 'Marta',
          avatar_url: 'https://example.com/marta.png',
          bio: null,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'feed_likes') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'like-1',
                  target_event_id: 'item:itm-1',
                  target_owner_id: 'friend-alex',
                  user_id: 'user-me',
                  created_at: '2026-11-30T11:00:00Z',
                },
              ],
              error: null,
            }),
          })),
        };
      }
      if (table === 'feed_comments') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'com-2',
                    target_event_id: 'item:itm-1',
                    target_owner_id: 'friend-alex',
                    user_id: 'friend-marta',
                    content: 'Obra maestra',
                    created_at: '2026-11-30T12:05:00Z',
                  },
                  {
                    id: 'com-1',
                    target_event_id: 'item:itm-1',
                    target_owner_id: 'friend-alex',
                    user_id: 'user-unknown',
                    content: '¡Qué buena partida!',
                    created_at: '2026-11-30T12:00:00Z',
                  },
                ],
                error: null,
              }),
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

    const { result } = renderHook(() => useFeedInteractions(SAMPLE_EVENTS));

    await waitFor(() => {
      expect(
        result.current.interactionsByEvent['item:itm-1']?.likeCount
      ).toBe(1);
    });

    expect(mockProfilesIn).toHaveBeenCalledWith('id', [
      'friend-marta',
      'user-unknown',
    ]);
    const itemInteractions = result.current.interactionsByEvent['item:itm-1'];
    expect(itemInteractions.likedByMe).toBe(true);
    expect(itemInteractions.comments).toHaveLength(2);
    // Orden ascendente y fallback seguro para user-unknown
    expect(itemInteractions.comments[0].id).toBe('com-1');
    expect(itemInteractions.comments[0].author?.displayName).toBe(
      'Coleccionista'
    );
    expect(itemInteractions.comments[1].id).toBe('com-2');
    expect(itemInteractions.comments[1].author?.username).toBe('marta');
  });

  it('applies optimistic toggleLike and reverts with toast.error if Supabase fails (RNF-01)', async () => {
    useSyncStore.getState().setUser(CURRENT_USER);
    useSocialStore.getState().setInteractionsByEvent({
      'item:itm-1': { likeCount: 2, likedByMe: false, comments: [] },
    });

    let rejectInsert: ((err: Error) => void) | null = null;
    const mockInsert = vi.fn(
      () =>
        new Promise<{ error: Error }>((resolve) => {
          rejectInsert = (err: Error) => resolve({ error: err });
        })
    );

    mockFrom.mockImplementation((table: string) => {
      if (table === 'feed_likes') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
          insert: mockInsert,
        };
      }
      if (table === 'feed_comments') {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({ data: [], error: null }),
            })),
          })),
        };
      }
      return {};
    });

    const { result } = renderHook(() => useFeedInteractions([]));

    // Restablecemos estado conocido tras el efecto vacío
    act(() => {
      useSocialStore.getState().setEventInteractions('item:itm-1', {
        likeCount: 2,
        likedByMe: false,
        comments: [],
      });
    });

    let togglePromise: Promise<void> | undefined;
    act(() => {
      togglePromise = result.current.toggleLike('item:itm-1', 'friend-alex');
    });

    // Actualización optimista inmediata antes de resolver Supabase
    expect(result.current.interactionsByEvent['item:itm-1']).toEqual({
      likeCount: 3,
      likedByMe: true,
      comments: [],
    });
    expect(result.current.pendingLikeIds.has('item:itm-1')).toBe(true);

    // Doble clic concurrente bloqueado (CL-03)
    await act(async () => {
      await result.current.toggleLike('item:itm-1', 'friend-alex');
    });
    expect(mockInsert).toHaveBeenCalledTimes(1);

    // Simular fallo remoto -> reversión defensiva + toast.error
    await act(async () => {
      rejectInsert?.(new Error('Network error'));
      await togglePromise;
    });

    expect(result.current.interactionsByEvent['item:itm-1']).toEqual({
      likeCount: 2,
      likedByMe: false,
      comments: [],
    });
    expect(result.current.pendingLikeIds.has('item:itm-1')).toBe(false);
    expect(mockToastError).toHaveBeenCalledWith(
      'No se pudo actualizar tu Me gusta'
    );
  });

  it('supports optimistic unlike via delete on feed_likes', async () => {
    useSyncStore.getState().setUser(CURRENT_USER);
    const mockEqUser = vi.fn().mockResolvedValue({ error: null });
    const mockEqEvent = vi.fn(() => ({ eq: mockEqUser }));
    const mockDelete = vi.fn(() => ({ eq: mockEqEvent }));

    mockFrom.mockImplementation((table: string) => {
      if (table === 'feed_likes') {
        return { delete: mockDelete };
      }
      return {};
    });

    const { result } = renderHook(() => useFeedInteractions([]));

    act(() => {
      useSocialStore.getState().setEventInteractions('item:itm-1', {
        likeCount: 1,
        likedByMe: true,
        comments: [],
      });
    });

    await act(async () => {
      await result.current.toggleLike('item:itm-1', 'friend-alex');
    });

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockEqEvent).toHaveBeenCalledWith('target_event_id', 'item:itm-1');
    expect(mockEqUser).toHaveBeenCalledWith('user_id', 'user-me');
    expect(result.current.interactionsByEvent['item:itm-1']).toEqual({
      likeCount: 0,
      likedByMe: false,
      comments: [],
    });
  });

  it('validates, adds and deletes comments with user profile and toast feedback (CL-01, CL-02)', async () => {
    useSyncStore.getState().setUser(CURRENT_USER);
    useProfileStore.getState().setProfile({
      id: 'user-me',
      username: 'javi',
      displayName: 'Javi',
      avatarUrl: null,
      bio: null,
      isPublic: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const mockSingle = vi.fn().mockResolvedValue({
      data: {
        id: 'com-new',
        target_event_id: 'item:itm-1',
        target_owner_id: 'friend-alex',
        user_id: 'user-me',
        content: '¡Totalmente de acuerdo!',
        created_at: '2026-11-30T15:00:00Z',
      },
      error: null,
    });
    const mockSelect = vi.fn(() => ({ single: mockSingle }));
    const mockInsert = vi.fn(() => ({ select: mockSelect }));

    const mockDeleteEqUser = vi.fn().mockResolvedValue({ error: null });
    const mockDeleteEqId = vi.fn(() => ({ eq: mockDeleteEqUser }));
    const mockDelete = vi.fn(() => ({ eq: mockDeleteEqId }));

    mockFrom.mockImplementation((table: string) => {
      if (table === 'feed_comments') {
        return {
          insert: mockInsert,
          delete: mockDelete,
        };
      }
      return {};
    });

    const { result } = renderHook(() => useFeedInteractions([]));

    // CL-01: vacío / espacios
    let emptyOk = true;
    await act(async () => {
      emptyOk = await result.current.addComment(
        'item:itm-1',
        'friend-alex',
        '   '
      );
    });
    expect(emptyOk).toBe(false);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith(
      'Escribe un comentario antes de publicar.'
    );

    // CL-02: > 280 caracteres
    let longOk = true;
    await act(async () => {
      longOk = await result.current.addComment(
        'item:itm-1',
        'friend-alex',
        'a'.repeat(281)
      );
    });
    expect(longOk).toBe(false);
    expect(mockInsert).not.toHaveBeenCalled();

    // Alta válida
    let addedOk = false;
    await act(async () => {
      addedOk = await result.current.addComment(
        'item:itm-1',
        'friend-alex',
        '  ¡Totalmente de acuerdo!  '
      );
    });
    expect(addedOk).toBe(true);
    expect(mockInsert).toHaveBeenCalledWith({
      target_event_id: 'item:itm-1',
      target_owner_id: 'friend-alex',
      user_id: 'user-me',
      content: '¡Totalmente de acuerdo!',
    });

    const commentsAfterAdd =
      result.current.interactionsByEvent['item:itm-1']?.comments ?? [];
    expect(commentsAfterAdd).toHaveLength(1);
    expect(commentsAfterAdd[0].author?.username).toBe('javi');

    // Borrado ágil con toast.success
    let deletedOk = false;
    await act(async () => {
      deletedOk = await result.current.deleteComment('item:itm-1', 'com-new');
    });
    expect(deletedOk).toBe(true);
    expect(mockDeleteEqId).toHaveBeenCalledWith('id', 'com-new');
    expect(mockDeleteEqUser).toHaveBeenCalledWith('user_id', 'user-me');
    expect(mockToastSuccess).toHaveBeenCalledWith('Comentario eliminado');
    expect(
      result.current.interactionsByEvent['item:itm-1']?.comments
    ).toEqual([]);
  });
});
