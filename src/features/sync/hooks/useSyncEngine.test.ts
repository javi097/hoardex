import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import {
  LAST_SYNCED_USER_STORAGE_KEY,
  triggerPublicItemSyncNow,
  useSyncEngine,
} from './useSyncEngine';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import type {
  CollectionRow,
  GamificationStateRow,
  ItemRow,
} from '@/interfaces/sync.interface';
import type { Collection } from '@/interfaces/collection.interface';

// Mocks de Supabase y notificaciones
const mockToastWarning = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    warning: (...args: unknown[]) => mockToastWarning(...args),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

let mockDbCollections: CollectionRow[] = [];
let mockDbItems: ItemRow[] = [];
let mockDbGamification: GamificationStateRow | null = null;
let mockDbProfileCosmetics: Record<string, unknown> | null = null;
let mockAuthUpdateCalls: Array<Record<string, unknown>> = [];
let mockProfileUpdateCalls: Array<Record<string, unknown>> = [];
let mockProfileUpdateMissingColumnError = false;
let mockCollectionUpsertMissingIsPublic = false;
let mockThrowErrorOnQuery = false;
let mockGamificationPermissionError = false;
let mockItemsUpsertErrorMessage: string | null = null;
let mockRealtimeThrow = false;
const mockExistingChannels: Array<{ topic: string }> = [];
const mockCreatedChannelNames: string[] = [];
const mockRemovedChannels: unknown[] = [];

const collectionsDeleted: string[][] = [];
const itemsDeleted: string[][] = [];
const itemsDeletedByCollection: string[][] = [];
const collectionsUpserted: CollectionRow[][] = [];
const itemsUpserted: ItemRow[][] = [];
const gamificationUpserted: GamificationStateRow[] = [];
const selectEqFilters: Array<{ table: string; column: string; value: string }> =
  [];

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getUser: async () => ({
        data: { user: useSyncStore.getState().user },
        error: null,
      }),
      updateUser: async (payload: { data?: Record<string, unknown> }) => {
        if (payload?.data) mockAuthUpdateCalls.push(payload.data);
        return { data: { user: useSyncStore.getState().user }, error: null };
      },
    },
    getChannels: () => mockExistingChannels,
    removeChannel: (ch: unknown) => {
      mockRemovedChannels.push(ch);
      return Promise.resolve('ok');
    },
    channel: (name: string) => {
      mockCreatedChannelNames.push(name);
      const fakeChannel = {
        topic: `realtime:${name}`,
        on: () => {
          if (mockRealtimeThrow) {
            throw new Error(
              `cannot add 'postgres_changes' callbacks for 'realtime:${name}' after 'subscribe()'`
            );
          }
          return fakeChannel;
        },
        subscribe: () => fakeChannel,
      };
      return fakeChannel;
    },
    from: (table: string) => {
      let mode: 'select' | 'delete' = 'select';
      let inColumn: string | null = null;
      let inIds: string[] = [];
      let filterUserId: string | null = null;

      interface QueryBuilder {
        select: () => QueryBuilder;
        delete: () => QueryBuilder;
        in: (column: string, values: string[]) => QueryBuilder;
        eq: (column: string, value: string) => QueryBuilder;
        maybeSingle: () => Promise<{
          data: GamificationStateRow | Record<string, unknown> | null;
          error: Error | null;
        }>;
        update: (payload: Record<string, unknown>) => {
          eq: () => Promise<{
            error: { code?: string; message: string } | null;
          }>;
        };
        upsert: (rows: unknown) => Promise<{ error: Error | null }>;
        then: <TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            | ((value: { data: unknown; error: Error | null }) => TResult1)
            | null,
          onrejected?: ((reason: unknown) => TResult2) | null
        ) => Promise<TResult1 | TResult2>;
      }

      const builder: QueryBuilder = {
        select: () => {
          mode = 'select';
          return builder;
        },
        delete: () => {
          mode = 'delete';
          return builder;
        },
        in: (col: string, values: string[]) => {
          inColumn = col;
          inIds = values;
          return builder;
        },
        eq: (column: string, value: string) => {
          if (mode === 'select') {
            selectEqFilters.push({ table, column, value });
          }
          if (column === 'user_id') {
            filterUserId = value;
          }
          return builder;
        },
        maybeSingle: async () => {
          if (mockThrowErrorOnQuery) {
            return {
              data: null,
              error: new Error('Network error on gamification'),
            };
          }
          if (table === 'gamification_state' && mockGamificationPermissionError) {
            return {
              data: null,
              error: Object.assign(
                new Error('permission denied for table gamification_state'),
                { code: '42501' }
              ),
            };
          }
          if (table === 'profiles') {
            return { data: mockDbProfileCosmetics, error: null };
          }
          if (table !== 'gamification_state') {
            return { data: null, error: null };
          }
          const matchingGam =
            mockDbGamification &&
            (!filterUserId || mockDbGamification.user_id === filterUserId)
              ? mockDbGamification
              : null;
          return { data: matchingGam, error: null };
        },
        update: (payload: Record<string, unknown>) => ({
          eq: async () => {
            mockProfileUpdateCalls.push(payload);
            if (mockProfileUpdateMissingColumnError) {
              return {
                error: {
                  code: '42703',
                  message: 'column "equipped_frame_id" does not exist',
                },
              };
            }
            return { error: null };
          },
        }),
        upsert: async (rows: unknown) => {
          if (mockThrowErrorOnQuery) {
            return { error: new Error('Network error on upsert') };
          }
          if (table === 'items' && mockItemsUpsertErrorMessage) {
            return { error: new Error(mockItemsUpsertErrorMessage) };
          }
          if (table === 'collections' && mockCollectionUpsertMissingIsPublic) {
            return {
              error: Object.assign(
                new Error('Could not find the "is_public" column of "collections"'),
                { code: 'PGRST204' }
              ),
            };
          }
          if (table === 'collections') {
            collectionsUpserted.push(rows as CollectionRow[]);
          } else if (table === 'items') {
            itemsUpserted.push(rows as ItemRow[]);
          } else if (table === 'gamification_state') {
            if (mockGamificationPermissionError) {
              return {
                error: Object.assign(
                  new Error('permission denied for table gamification_state'),
                  { code: '42501' }
                ),
              };
            }
            gamificationUpserted.push(rows as GamificationStateRow);
          }
          return { error: null };
        },
        then: (onfulfilled) => {
          if (mockThrowErrorOnQuery) {
            const res = {
              data: null,
              error: new Error('Network error on query'),
            };
            return Promise.resolve(onfulfilled ? onfulfilled(res) : (res as unknown as never));
          }
          if (mode === 'delete') {
            if (table === 'collections') {
              collectionsDeleted.push(inIds);
              const deletedSet = new Set(inIds);
              mockDbCollections = mockDbCollections.filter(
                (col) => !deletedSet.has(col.id)
              );
            }
            if (table === 'items') {
              const deletedSet = new Set(inIds);
              if (inColumn === 'collection_id') {
                itemsDeletedByCollection.push(inIds);
                mockDbItems = mockDbItems.filter(
                  (item) => !deletedSet.has(item.collection_id)
                );
              } else {
                itemsDeleted.push(inIds);
                mockDbItems = mockDbItems.filter(
                  (item) => !deletedSet.has(item.id)
                );
              }
            }
            const res = { data: null, error: null };
            return Promise.resolve(onfulfilled ? onfulfilled(res) : (res as unknown as never));
          }
          if (table === 'collections') {
            const filteredCols = filterUserId
              ? mockDbCollections.filter((c) => c.user_id === filterUserId)
              : mockDbCollections;
            const res = { data: filteredCols, error: null };
            return Promise.resolve(onfulfilled ? onfulfilled(res) : (res as unknown as never));
          }
          if (table === 'items') {
            const filteredItems = filterUserId
              ? mockDbItems.filter((i) => i.user_id === filterUserId)
              : mockDbItems;
            const res = { data: filteredItems, error: null };
            return Promise.resolve(onfulfilled ? onfulfilled(res) : (res as unknown as never));
          }
          const res = { data: null, error: null };
          return Promise.resolve(onfulfilled ? onfulfilled(res) : (res as unknown as never));
        },
      };

      return builder;
    },
  },
}));

const sampleUser: User = {
  id: 'user-456',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
  email: 'collector@hoardex.app',
  phone: '',
  role: 'authenticated',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('useSyncEngine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockThrowErrorOnQuery = false;
    mockGamificationPermissionError = false;
    mockDbCollections = [];
    mockDbItems = [];
    mockDbGamification = null;
    collectionsDeleted.length = 0;
    itemsDeleted.length = 0;
    collectionsUpserted.length = 0;
    itemsUpserted.length = 0;
    gamificationUpserted.length = 0;
    selectEqFilters.length = 0;

    useSyncStore.getState().resetSyncState();
    useCollectionsStore.setState({ collections: [] });
    useItemsStore.setState({ items: [] });
    useGamificationStore.getState().resetGamification();
    localStorage.removeItem(LAST_SYNCED_USER_STORAGE_KEY);
  });

  it('does not trigger sync when user is null (guest / local mode)', async () => {
    const { result } = renderHook(() => useSyncEngine());

    expect(result.current.syncStatus).toBe('local');

    await act(async () => {
      await result.current.syncNow();
    });

    expect(result.current.syncStatus).toBe('local');
    expect(collectionsUpserted).toHaveLength(0);
  });

  it('runs initial bidirectional reconciliation when user logs in', async () => {
    // Datos locales iniciales
    const localCollection: Collection = {
      id: 'col-local-1',
      name: 'Mis Juegos',
      icon: 'Gamepad2',
      accentColor: '#6366f1',
      provider: 'rawg',
      statuses: [
        { id: 'st-1', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'st-2', label: 'Completado', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    useCollectionsStore.setState({ collections: [localCollection] });

    // Datos remotos en Supabase
    const remoteCollectionRow: CollectionRow = {
      id: 'col-remote-2',
      user_id: 'user-456',
      name: 'Mis Libros',
      description: null,
      icon: 'BookOpen',
      accent_color: '#10b981',
      provider: 'openLibrary',
      statuses: [],
      created_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    };
    mockDbCollections = [remoteCollectionRow];

    useSyncStore.getState().setUser(sampleUser);

    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    // Debe conciliar ambas colecciones en el store local
    const currentCols = useCollectionsStore.getState().collections;
    expect(currentCols).toHaveLength(2);
    expect(currentCols.map((c) => c.id)).toContain('col-local-1');
    expect(currentCols.map((c) => c.id)).toContain('col-remote-2');

    // Debe haber hecho upsert de las colecciones consolidadas
    expect(collectionsUpserted.length).toBeGreaterThan(0);
    expect(useSyncStore.getState().syncStatus).toBe('synced');
    expect(useSyncStore.getState().lastSyncedAt).not.toBeNull();
  });

  it('processes pending deletion IDs in Supabase and clears pending queue', async () => {
    useSyncStore.getState().setUser(sampleUser);
    useSyncStore.getState().trackDeletedCollection('col-del-1');
    useSyncStore.getState().trackDeletedItem('it-del-1');

    expect(useSyncStore.getState().pendingDeletionIds.collectionIds).toEqual([
      'col-del-1',
    ]);
    expect(useSyncStore.getState().pendingDeletionIds.itemIds).toEqual([
      'it-del-1',
    ]);

    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    expect(collectionsDeleted).toEqual([['col-del-1']]);
    expect(itemsDeleted).toEqual([['it-del-1']]);
    expect(
      useSyncStore.getState().pendingDeletionIds.collectionIds
    ).toHaveLength(0);
    expect(useSyncStore.getState().pendingDeletionIds.itemIds).toHaveLength(0);
  });

  it('debounces mutations (1500 ms) before synchronizing changes', async () => {
    vi.useFakeTimers();

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useSyncEngine());

    // Dejar que termine el ciclo de reconciliación inicial y el timeout de hidratación (100 ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    collectionsUpserted.length = 0;

    // Mutar una colección en local
    act(() => {
      useCollectionsStore.getState().addCollection({
        id: 'col-new',
        name: 'Figuras',
        icon: 'Sparkles',
        accentColor: '#ec4899',
        provider: 'manual',
        statuses: [],
        createdAt: '2026-01-03T00:00:00Z',
      });
    });

    // Avanzar 1000 ms: aún no debe haberse disparado la sincronización
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(collectionsUpserted).toHaveLength(0);

    // Avanzar 500 ms más (total 1500 ms): debe ejecutarse la subida
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(collectionsUpserted.length).toBeGreaterThan(0);
    expect(result.current.syncStatus).toBe('synced');

    vi.useRealTimers();
  });

  it('re-syncs automatically on window focus event when user is authenticated', async () => {
    useSyncStore.getState().setUser(sampleUser);
    renderHook(() => useSyncEngine());

    await act(async () => {
      await Promise.resolve();
    });
    collectionsUpserted.length = 0;

    // Simular evento focus en window
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    });

    expect(useSyncStore.getState().syncStatus).toBe('synced');
  });

  it('captures errors gracefully and marks syncStatus = error on network failure', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockThrowErrorOnQuery = true;
    useSyncStore.getState().setUser(sampleUser);

    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    expect(result.current.syncStatus).toBe('error');
    expect(result.current.syncError).toBe('Network error on query');
    // Los datos locales siguen íntegros sin mutaciones corruptas
    expect(useCollectionsStore.getState().collections).toEqual([]);
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('reconciles gamification state between local and remote', async () => {
    useSyncStore.getState().setUser(sampleUser);

    // Gamificación local: 100 XP, 1 reto cobrado
    useGamificationStore.setState({
      totalXp: 100,
      streak: {
        currentStreak: 2,
        longestStreak: 2,
        lastActivityDate: '2026-01-02',
        isActiveToday: false,
      },
      unlockedAchievements: [
        { achievementId: 'first_item', unlockedAt: '2026-01-01T10:00:00Z' },
      ],
      claimedChallengeIds: ['challenge-local-1'],
      rewardedCollectionIds: [],
      xpHistory: [],
    });

    // Gamificación remota: 150 XP, otro reto cobrado
    mockDbGamification = {
      user_id: 'user-456',
      total_xp: 150,
      streak: {
        currentStreak: 4,
        longestStreak: 5,
        lastActivityDate: '2026-01-03',
        isActiveToday: true,
      },
      unlocked_achievements: [
        { achievementId: 'first_item', unlockedAt: '2026-01-01T12:00:00Z' },
        { achievementId: 'master_collector', unlockedAt: '2026-01-02T10:00:00Z' },
      ],
      claimed_challenge_ids: ['challenge-remote-2'],
      rewarded_collection_ids: ['col-rewarded-1'],
      xp_history: [],
      updated_at: '2026-01-03T00:00:00Z',
    };

    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    // Verificar estado consolidado en gamification store local
    const consolidated = useGamificationStore.getState();
    expect(consolidated.totalXp).toBe(150); // Math.max(100, 150)
    expect(consolidated.streak.currentStreak).toBe(4);
    expect(consolidated.claimedChallengeIds).toContain('challenge-local-1');
    expect(consolidated.claimedChallengeIds).toContain('challenge-remote-2');
    expect(consolidated.rewardedCollectionIds).toContain('col-rewarded-1');
    expect(consolidated.unlockedAchievements).toHaveLength(2);

    // Debe haber subido el estado consolidado a Supabase
    expect(gamificationUpserted.length).toBeGreaterThan(0);
    const lastUpsert = gamificationUpserted[gamificationUpserted.length - 1];
    expect(lastUpsert.total_xp).toBe(150);
  });

  it('isolates local catalog and gamification stores when switching to a different account', async () => {
    // Simulamos que previamente se sincronizó otra cuenta en este navegador
    localStorage.setItem(LAST_SYNCED_USER_STORAGE_KEY, 'previous-user-999');

    // Datos residuales de la cuenta anterior en los stores locales
    useCollectionsStore.setState({
      collections: [
        {
          id: 'col-previous-user',
          name: 'Colección Ajena',
          icon: 'Gamepad2',
          accentColor: '#ef4444',
          provider: 'manual',
          statuses: [],
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    useItemsStore.setState({
      items: [
        {
          id: 'itm-previous-user',
          collectionId: 'col-previous-user',
          title: 'Ítem Ajeno',
          statusId: 'st-1',
          meta: {},
          xpAwarded: true,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    useGamificationStore.setState({ totalXp: 900 });

    // Datos remotos de la nueva cuenta (user-456)
    mockDbCollections = [
      {
        id: 'col-new-user',
        user_id: 'user-456',
        name: 'Libros de Javi',
        description: null,
        icon: 'BookOpen',
        accent_color: '#10b981',
        provider: 'openLibrary',
        statuses: [],
        is_public: true,
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
    ];
    mockDbItems = [];
    mockDbGamification = null;

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    // Los datos de la cuenta anterior fueron limpiados antes de hidratar/subir
    const cols = useCollectionsStore.getState().collections;
    expect(cols).toHaveLength(1);
    expect(cols[0].id).toBe('col-new-user');
    expect(useItemsStore.getState().items).toEqual([]);
    expect(useGamificationStore.getState().totalXp).toBe(0);

    // No se subió la colección ajena a la nueva cuenta
    const uploadedColIds = collectionsUpserted.flat().map((c) => c.id);
    expect(uploadedColIds).not.toContain('col-previous-user');
    expect(localStorage.getItem(LAST_SYNCED_USER_STORAGE_KEY)).toBe(
      'user-456'
    );
  });

  it('filters collections, items and gamification_state SELECT queries explicitly by current user_id', async () => {
    mockDbCollections = [
      {
        id: 'col-own',
        user_id: 'user-456',
        name: 'Mi Colección',
        description: null,
        icon: 'Gamepad2',
        accent_color: '#6366f1',
        provider: 'manual',
        statuses: [],
        is_public: true,
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
      {
        id: 'col-friend',
        user_id: 'friend-999',
        name: 'Colección Pública Amigo',
        description: null,
        icon: 'BookOpen',
        accent_color: '#10b981',
        provider: 'openLibrary',
        statuses: [],
        is_public: true,
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
    ];
    mockDbItems = [
      {
        id: 'itm-own',
        user_id: 'user-456',
        collection_id: 'col-own',
        title: 'Mi Ítem',
        subtitle: null,
        release_year: null,
        cover_url: null,
        status_id: 'st-1',
        rating: null,
        notes: null,
        meta: {},
        xp_awarded: false,
        review_xp_awarded: false,
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
      {
        id: 'itm-friend',
        user_id: 'friend-999',
        collection_id: 'col-friend',
        title: 'Ítem Amigo',
        subtitle: null,
        release_year: null,
        cover_url: null,
        status_id: 'st-1',
        rating: null,
        notes: null,
        meta: {},
        xp_awarded: false,
        review_xp_awarded: false,
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
    ];

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    expect(selectEqFilters).toContainEqual({
      table: 'collections',
      column: 'user_id',
      value: 'user-456',
    });
    expect(selectEqFilters).toContainEqual({
      table: 'items',
      column: 'user_id',
      value: 'user-456',
    });
    expect(selectEqFilters).toContainEqual({
      table: 'gamification_state',
      column: 'user_id',
      value: 'user-456',
    });

    expect(useCollectionsStore.getState().collections.map((c) => c.id)).toEqual([
      'col-own',
    ]);
    expect(useItemsStore.getState().items.map((i) => i.id)).toEqual([
      'itm-own',
    ]);
  });

  it('atomically deletes a large 600-item collection via collection_id without per-item queue bloat or resurrection', async () => {
    itemsDeletedByCollection.length = 0;
    collectionsDeleted.length = 0;
    itemsDeleted.length = 0;

    const hugeCollection: Collection = {
      id: 'col-huge',
      name: 'Películas Letterboxd',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [{ id: 'st-1', label: 'Vista', isCompleted: true, order: 0 }],
      createdAt: '2026-02-01T00:00:00Z',
    };

    const manyDbItems: ItemRow[] = Array.from({ length: 600 }, (_, idx) => ({
      id: `huge-it-${idx}`,
      user_id: 'user-456',
      collection_id: 'col-huge',
      title: `Película ${idx}`,
      subtitle: null,
      release_year: 2020,
      cover_url: null,
      status_id: 'st-1',
      rating: 3.5,
      notes: null,
      meta: {},
      xp_awarded: true,
      review_xp_awarded: false,
      created_at: '2026-02-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
    }));

    mockDbCollections = [
      {
        id: 'col-huge',
        user_id: 'user-456',
        name: 'Películas Letterboxd',
        description: null,
        icon: 'Film',
        accent_color: '#ec4899',
        provider: 'tmdb',
        statuses: [{ id: 'st-1', label: 'Vista', isCompleted: true, order: 0 }],
        is_public: true,
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
    ];
    mockDbItems = [...manyDbItems];

    useSyncStore.getState().setUser(sampleUser);
    useCollectionsStore.getState().hydrateCollections([hugeCollection]);
    useItemsStore.getState().hydrateItems(
      manyDbItems.map((row) => ({
        id: row.id,
        collectionId: row.collection_id,
        title: row.title,
        statusId: row.status_id,
        rating: 3.5,
        xpAwarded: true,
        meta: {},
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }))
    );

    // Eliminación optimista atómica sin generar 600 itemIds en la cola
    useCollectionsStore.getState().removeCollection('col-huge');

    expect(useCollectionsStore.getState().collections).toHaveLength(0);
    expect(useItemsStore.getState().items).toHaveLength(0);
    expect(useSyncStore.getState().pendingDeletionIds.collectionIds).toEqual([
      'col-huge',
    ]);
    expect(useSyncStore.getState().pendingDeletionIds.itemIds).toHaveLength(0);

    const { result } = renderHook(() => useSyncEngine());
    await act(async () => {
      await result.current.syncNow();
    });

    expect(itemsDeletedByCollection).toEqual([['col-huge']]);
    expect(collectionsDeleted).toEqual([['col-huge']]);
    expect(itemsDeleted).toHaveLength(0);
    expect(mockDbCollections).toHaveLength(0);
    expect(mockDbItems).toHaveLength(0);

    // Incluso si una respuesta obsoleta trajera un ítem huérfano dentro de los 30s de tombstone,
    // el escudo anti-resurrección lo descarta
    mockDbItems = [manyDbItems[0]];
    await act(async () => {
      await result.current.syncNow();
    });
    expect(useItemsStore.getState().items).toHaveLength(0);
    expect(useCollectionsStore.getState().collections).toHaveLength(0);
  });

  it('shows visible warning toast and preserves local items for retry when items upsert fails', async () => {
    mockToastWarning.mockClear();
    itemsUpserted.length = 0;

    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const col: Collection = {
      id: 'col-lb-retry',
      name: 'Películas y Series',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [{ id: 'mv-done', label: 'Vista', isCompleted: true, order: 0 }],
      createdAt: '2026-12-02T20:00:00.000Z',
    };

    const localItem = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      collectionId: 'col-lb-retry',
      title: 'Dune: Part Two',
      subtitle: 'Película',
      releaseYear: 2024,
      statusId: 'mv-done',
      rating: 3.5,
      xpAwarded: true,
      meta: { source: 'letterboxd' },
      createdAt: '2026-12-02T20:00:00.000Z',
      updatedAt: '2026-12-02T20:00:00.000Z',
    };

    useSyncStore.getState().setUser(sampleUser);
    useCollectionsStore.getState().hydrateCollections([col]);
    useItemsStore.getState().hydrateItems([localItem]);
    mockItemsUpsertErrorMessage = 'invalid input syntax for type integer: "3.5"';

    const { result } = renderHook(() => useSyncEngine());
    await act(async () => {
      await result.current.syncNow();
    });

    expect(useSyncStore.getState().syncStatus).toBe('error');
    expect(useSyncStore.getState().syncError).toContain('3.5');
    expect(mockToastWarning).toHaveBeenCalledWith(
      expect.stringContaining('3.5'),
      expect.objectContaining({ id: 'hoardex-sync-error' })
    );
    // Los ítems locales permanecen intactos para reintentar
    expect(useItemsStore.getState().items).toHaveLength(1);
    expect(useItemsStore.getState().items[0].id).toBe(localItem.id);

    // Al resolver el fallo en Supabase y pulsar "Sincronizar ahora", se suben sin pérdida
    mockItemsUpsertErrorMessage = null;
    await act(async () => {
      await result.current.syncNow();
    });

    expect(useSyncStore.getState().syncStatus).toBe('synced');
    expect(itemsUpserted.length).toBeGreaterThan(0);
    expect(itemsUpserted[itemsUpserted.length - 1][0].id).toBe(localItem.id);
    consoleErrorSpy.mockRestore();
  });

  it('cleans up prior hoardex-sync channels, uses unique channel names, and catches Realtime errors without crashing', () => {
    mockCreatedChannelNames.length = 0;
    mockRemovedChannels.length = 0;
    mockExistingChannels.length = 0;
    const staleChannel = { topic: 'realtime:hoardex-sync-user-456' };
    mockExistingChannels.push(staleChannel);
    mockRealtimeThrow = false;

    useSyncStore.getState().setUser(sampleUser);
    const { unmount } = renderHook(() => useSyncEngine());

    expect(mockRemovedChannels).toContain(staleChannel);
    expect(mockCreatedChannelNames).toHaveLength(1);
    expect(mockCreatedChannelNames[0]).toMatch(
      /^hoardex-sync-user-456-[0-9a-f-]+$/i
    );

    unmount();
    expect(mockRemovedChannels.length).toBeGreaterThanOrEqual(2);

    // Si Supabase Realtime lanza error al registrar callbacks, no debe romper el renderizado
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockRealtimeThrow = true;
    expect(() => renderHook(() => useSyncEngine())).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();

    mockRealtimeThrow = false;
    warnSpy.mockRestore();
  });

  it('syncs equipped cosmetics (frame, title, preset avatar) from cloud to local store and persists changes safely with fallback', async () => {
    const { persistEquippedRewardsToCloud } = await import(
      '../core/cosmeticsSync'
    );
    mockAuthUpdateCalls = [];
    mockProfileUpdateCalls = [];
    mockProfileUpdateMissingColumnError = true;
    mockDbGamification = {
      user_id: 'user-456',
      total_xp: 900,
      streak: {
        currentStreak: 2,
        longestStreak: 5,
        lastActivityDate: '2026-02-01',
        isActiveToday: true,
      },
      unlocked_achievements: [],
      claimed_challenge_ids: [],
      rewarded_collection_ids: [],
      xp_history: [],
      updated_at: '2026-02-01T00:00:00Z',
    };
    mockDbProfileCosmetics = {
      id: 'user-456',
      equipped_frame_id: 'frame_cyber',
      equipped_title_id: 'title_expert_curator',
      equipped_preset_avatar_id: 'avatar_golden_vinyl',
    };

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useSyncEngine());
    await act(async () => {
      await result.current.syncNow();
    });

    const gamState = useGamificationStore.getState();
    expect(gamState.equippedFrameId).toBe('frame_cyber');
    expect(gamState.equippedTitleId).toBe('title_expert_curator');
    expect(gamState.equippedPresetAvatarId).toBe('avatar_golden_vinyl');

    await act(async () => {
      await persistEquippedRewardsToCloud({
        equippedFrameId: 'frame_royal',
        equippedTitleId: 'title_hoardex_legend',
        equippedPresetAvatarId: null,
      });
    });

    // Aunque profiles devuelva error de columna inexistente, auth metadata se actualiza sin fallar
    expect(mockAuthUpdateCalls).toContainEqual({
      equipped_frame_id: 'frame_royal',
      equipped_title_id: 'title_hoardex_legend',
      equipped_preset_avatar_id: null,
    });
    expect(mockProfileUpdateCalls.length).toBeGreaterThan(0);

    mockDbProfileCosmetics = null;
    mockProfileUpdateMissingColumnError = false;
  });

  it('preserves isPublic: false across LWW reconciliation and warns instead of reverting if is_public column is missing', async () => {
    mockToastWarning.mockClear();
    collectionsUpserted.length = 0;

    mockDbCollections = [
      {
        id: 'col-priv-1',
        user_id: 'user-456',
        name: 'Colección Secreta',
        description: null,
        icon: 'Lock',
        accent_color: '#6366f1',
        provider: 'manual',
        statuses: [],
        is_public: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];

    useSyncStore.getState().setUser(sampleUser);
    useCollectionsStore.getState().hydrateCollections([
      {
        id: 'col-priv-1',
        name: 'Colección Secreta',
        icon: 'Lock',
        accentColor: '#6366f1',
        provider: 'manual',
        statuses: [],
        isPublic: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ]);

    // Actualizar a privada incrementa updatedAt automáticamente para ganar LWW
    useCollectionsStore
      .getState()
      .updateCollection('col-priv-1', { isPublic: false });

    const { result } = renderHook(() => useSyncEngine());
    await act(async () => {
      await result.current.syncNow();
    });

    expect(useCollectionsStore.getState().collections[0].isPublic).toBe(false);
    expect(collectionsUpserted[collectionsUpserted.length - 1][0].is_public).toBe(
      false
    );

    // Simular error PGRST204 por columna is_public faltante en BD
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    mockCollectionUpsertMissingIsPublic = true;

    await act(async () => {
      await result.current.syncNow();
    });

    expect(mockToastWarning).toHaveBeenCalledWith(
      expect.stringContaining('is_public'),
      expect.objectContaining({ id: 'hoardex-missing-is-public' })
    );
    expect(useCollectionsStore.getState().collections[0].isPublic).toBe(false);

    mockCollectionUpsertMissingIsPublic = false;
    consoleErrorSpy.mockRestore();
  });

  it('overrides stale local cosmetics with cloud gamification_state/profiles cosmetics when no local pending change exists', async () => {
    const { clearPendingCosmeticsPush } = await import('../core/cosmeticsSync');
    clearPendingCosmeticsPush();

    useGamificationStore.setState({
      totalXp: 900,
      equippedFrameId: 'frame_amber',
      equippedTitleId: 'title_apprentice',
      equippedPresetAvatarId: 'avatar_retro_pad',
    });

    mockDbGamification = {
      user_id: 'user-456',
      total_xp: 900,
      streak: {
        currentStreak: 1,
        longestStreak: 1,
        lastActivityDate: '2026-02-01',
        isActiveToday: true,
      },
      unlocked_achievements: [],
      claimed_challenge_ids: [],
      rewarded_collection_ids: [],
      xp_history: [],
      equipped_frame_id: 'frame_royal',
      equipped_title_id: 'title_hoardex_legend',
      equipped_preset_avatar_id: 'avatar_vip_clapper',
      updated_at: '2026-02-02T00:00:00Z',
    };

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useSyncEngine());
    await act(async () => {
      await result.current.syncNow();
    });

    const latestGam = useGamificationStore.getState();
    expect(latestGam.equippedFrameId).toBe('frame_royal');
    expect(latestGam.equippedTitleId).toBe('title_hoardex_legend');
    expect(latestGam.equippedPresetAvatarId).toBe('avatar_vip_clapper');
  });

  it('skips cloud sync silently without error toast when user email is unconfirmed', async () => {
    mockToastWarning.mockClear();
    collectionsUpserted.length = 0;

    const unconfirmedUser: User = {
      ...sampleUser,
      app_metadata: { provider: 'email' },
      email_confirmed_at: undefined,
    };

    useSyncStore.getState().setUser(unconfirmedUser);
    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    expect(result.current.syncStatus).toBe('local');
    expect(result.current.syncError).toBeNull();
    expect(mockToastWarning).not.toHaveBeenCalled();
    expect(collectionsUpserted).toHaveLength(0);
  });

  it('suppresses permission denied warning toast on transient gamification_state startup permission error', async () => {
    mockToastWarning.mockClear();
    mockGamificationPermissionError = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    useSyncStore.getState().setUser(sampleUser);
    const { result } = renderHook(() => useSyncEngine());

    await act(async () => {
      await result.current.syncNow();
    });

    expect(mockToastWarning).not.toHaveBeenCalled();
    expect(result.current.syncStatus).toBe('synced');
    mockGamificationPermissionError = false;
    warnSpy.mockRestore();
  });

  it('flushes sync immediately for public collections via triggerPublicItemSyncNow and skips private ones', async () => {
    vi.useFakeTimers();
    try {
      useCollectionsStore.setState({
        collections: [
          {
            id: 'col-pub-fast',
            name: 'Libros Públicos',
            icon: 'BookOpen',
            accentColor: '#10b981',
            provider: 'openLibrary',
            statuses: [{ id: 'st-1', label: 'Leído', isCompleted: true, order: 0 }],
            isPublic: true,
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'col-priv-slow',
            name: 'Notas Privadas',
            icon: 'LayoutGrid',
            accentColor: '#6366f1',
            provider: 'manual',
            statuses: [{ id: 'st-p', label: 'Hecho', isCompleted: true, order: 0 }],
            isPublic: false,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ],
      });

      useSyncStore.getState().setUser(sampleUser);
      renderHook(() => useSyncEngine());

      // Esperar a que termine la reconciliación inicial y el timeout de hidratación (100 ms)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      collectionsUpserted.length = 0;

      // Colección privada: no dispara sync inmediato
      await act(async () => {
        triggerPublicItemSyncNow('col-priv-slow');
        await Promise.resolve();
      });
      expect(collectionsUpserted).toHaveLength(0);

      // Colección pública: dispara upsert inmediato sin esperar al debounce de 1500 ms
      await act(async () => {
        triggerPublicItemSyncNow('col-pub-fast');
        await vi.advanceTimersByTimeAsync(50);
      });
      expect(collectionsUpserted.length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
