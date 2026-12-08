import { describe, expect, it } from 'vitest';
import { buildSocialFeed, DEFAULT_SOCIAL_FEED_LIMIT } from './feed';
import { ACHIEVEMENTS } from '@/features/gamification/core/achievements';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import type { UserSearchResult } from '@/interfaces/social.interface';

describe('buildSocialFeed pure constructor', () => {
  const friendAlex: UserSearchResult = {
    id: 'friend-alex',
    username: 'alex',
    displayName: 'Alex Gamer',
    avatarUrl: 'https://example.com/alex.jpg',
    bio: null,
  };

  const publicCollection: Collection = {
    id: 'col-pub',
    name: 'Videojuegos',
    icon: 'Gamepad2',
    accentColor: '#6366f1',
    provider: 'rawg',
    statuses: [
      { id: 'st-0', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'st-1', label: 'Completado', isCompleted: true, order: 1 },
    ],
    isPublic: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const privateCollection: Collection = {
    ...publicCollection,
    id: 'col-priv',
    name: 'Diario Privado',
    isPublic: false,
  };

  const makeItem = (overrides: Partial<Item>): Item => ({
    id: 'itm-1',
    collectionId: 'col-pub',
    title: 'Hollow Knight',
    statusId: 'st-0',
    xpAwarded: false,
    meta: {},
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
    ...overrides,
  });

  it('returns empty array when no friends activity or limit <= 0', () => {
    expect(
      buildSocialFeed({ friendsActivity: [], achievementCatalog: ACHIEVEMENTS })
    ).toEqual([]);
    expect(
      buildSocialFeed({
        friendsActivity: [
          {
            profile: friendAlex,
            collections: [publicCollection],
            items: [makeItem({})],
            unlockedAchievements: [],
          },
        ],
        achievementCatalog: ACHIEVEMENTS,
        limit: 0,
      })
    ).toEqual([]);
  });

  it('generates a single event per item prioritizing item_completed when xpAwarded is true', () => {
    const addedItem = makeItem({
      id: 'itm-added',
      title: 'Celeste',
      xpAwarded: false,
      createdAt: '2026-06-02T09:00:00Z',
      updatedAt: '2026-06-02T09:00:00Z',
    });

    const completedItem = makeItem({
      id: 'itm-done',
      title: 'Elden Ring',
      statusId: 'st-1',
      xpAwarded: true,
      rating: 5,
      notes: 'Obra maestra.',
      createdAt: '2026-05-01T09:00:00Z',
      updatedAt: '2026-06-03T18:00:00Z',
    });

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [publicCollection],
          items: [addedItem, completedItem],
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(events).toHaveLength(2);
    expect(events[0].id).toBe('item_completed:itm-done');
    expect(events[0].type).toBe('item_completed');
    expect(events[0].timestamp).toBe('2026-06-03T18:00:00Z');
    expect(events[0].item?.rating).toBe(5);
    expect(events[0].item?.notes).toBe('Obra maestra.');

    expect(events[1].id).toBe('item_added:itm-added');
    expect(events[1].type).toBe('item_added');
    expect(events[1].timestamp).toBe('2026-06-02T09:00:00Z');
  });

  it('strictly excludes items belonging to private collections or orphan items', () => {
    const privateItem = makeItem({
      id: 'itm-secret',
      collectionId: 'col-priv',
      title: 'Entrada secreta',
    });
    const orphanItem = makeItem({
      id: 'itm-orphan',
      collectionId: 'col-unknown',
      title: 'Ítem huérfano',
    });
    const publicItem = makeItem({
      id: 'itm-public',
      collectionId: 'col-pub',
      title: 'Hades',
    });

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [publicCollection, privateCollection],
          items: [privateItem, orphanItem, publicItem],
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(events).toHaveLength(1);
    expect(events[0].item?.title).toBe('Hades');
  });

  it('excludes unlocked achievements from the social activity feed while preserving item events', () => {
    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [publicCollection],
          items: [
            makeItem({
              id: 'itm-old',
              createdAt: '2026-06-01T10:00:00Z',
            }),
          ],
          unlockedAchievements: [
            {
              achievementId: 'first_item',
              unlockedAt: '2026-06-05T14:00:00Z',
            },
          ],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('item_added');
    expect(events.some((e) => e.type === 'achievement_unlocked')).toBe(false);
  });

  it('limits output to 30 most recent events by default', () => {
    const manyItems: Item[] = Array.from({ length: 45 }, (_, idx) =>
      makeItem({
        id: `itm-${idx}`,
        title: `Juego ${idx}`,
        createdAt: new Date(Date.UTC(2026, 5, 1, 0, idx)).toISOString(),
      })
    );

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [publicCollection],
          items: manyItems,
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(DEFAULT_SOCIAL_FEED_LIMIT).toBe(30);
    expect(events).toHaveLength(30);
    // El más reciente (minuto 44) debe ser el primero
    expect(events[0].item?.title).toBe('Juego 44');
    // El último de la ventana (minuto 15) debe ser el trigésimo
    expect(events[29].item?.title).toBe('Juego 15');
  });

  it('prioritizes self and friends events ahead of community public events', () => {
    const communityUser: UserSearchResult = {
      id: 'comm-user',
      username: 'elena_cine',
      displayName: 'Elena',
      avatarUrl: null,
      bio: null,
    };

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          audience: 'friend',
          collections: [publicCollection],
          items: [
            makeItem({
              id: 'friend-older',
              title: 'Juego del Amigo',
              createdAt: '2026-06-01T10:00:00Z',
              updatedAt: '2026-06-01T10:00:00Z',
            }),
          ],
          unlockedAchievements: [],
        },
      ],
      communityActivity: [
        {
          profile: communityUser,
          audience: 'community',
          collections: [publicCollection],
          items: [
            makeItem({
              id: 'comm-newer',
              title: 'Juego de Comunidad Más Nuevo',
              createdAt: '2026-06-15T10:00:00Z',
              updatedAt: '2026-06-15T10:00:00Z',
            }),
          ],
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(events).toHaveLength(2);
    expect(events[0].item?.title).toBe('Juego del Amigo');
    expect(events[0].audience).toBe('friend');
    expect(events[1].item?.title).toBe('Juego de Comunidad Más Nuevo');
    expect(events[1].audience).toBe('community');
  });

  it('groups >= 3 Letterboxd items from the same user/batch into a single letterboxd_batch card while keeping < 3 and manual items individual', () => {
    const moviesCollection: Collection = {
      ...publicCollection,
      id: 'col-movies',
      name: 'Películas',
      icon: 'Film',
      provider: 'tmdb',
    };

    const batchItems: Item[] = [
      makeItem({
        id: 'lb-1',
        collectionId: 'col-movies',
        title: 'Parasite',
        releaseYear: 2019,
        meta: { source: 'letterboxd' },
        xpAwarded: true,
        createdAt: '2024-02-01T12:00:00Z',
        updatedAt: '2024-02-01T12:00:00Z',
      }),
      makeItem({
        id: 'lb-2',
        collectionId: 'col-movies',
        title: 'Dune: Part Two',
        releaseYear: 2024,
        meta: { source: 'letterboxd' },
        xpAwarded: true,
        createdAt: '2026-03-01T12:00:01Z',
        updatedAt: '2026-03-01T12:00:01Z',
      }),
      makeItem({
        id: 'lb-3',
        collectionId: 'col-movies',
        title: 'Arrival',
        releaseYear: 2016,
        meta: { source: 'letterboxd' },
        xpAwarded: true,
        createdAt: '2025-07-10T12:00:02Z',
        updatedAt: '2025-07-10T12:00:02Z',
      }),
      makeItem({
        id: 'manual-1',
        collectionId: 'col-movies',
        title: 'Película Manual',
        meta: {},
        xpAwarded: false,
        createdAt: '2026-06-05T10:00:00Z',
        updatedAt: '2026-06-05T10:00:00Z',
      }),
    ];

    const smallImportItems: Item[] = [
      makeItem({
        id: 'lb-small-1',
        collectionId: 'col-movies',
        title: 'Importación Pequeña 1',
        meta: { source: 'letterboxd', importBatchId: 'mini-batch' },
        createdAt: '2026-06-04T10:00:00Z',
      }),
      makeItem({
        id: 'lb-small-2',
        collectionId: 'col-movies',
        title: 'Importación Pequeña 2',
        meta: { source: 'letterboxd', importBatchId: 'mini-batch' },
        createdAt: '2026-06-04T10:00:01Z',
      }),
    ];

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [moviesCollection],
          items: [...batchItems, ...smallImportItems],
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    const batchEvent = events.find((e) => e.type === 'letterboxd_batch');
    expect(batchEvent).toBeDefined();
    expect(batchEvent?.batch?.totalCount).toBe(3);
    // Ordenadas de más reciente a más antigua dentro del lote
    expect(batchEvent?.batch?.items.map((i) => i.title)).toEqual([
      'Dune: Part Two',
      'Arrival',
      'Parasite',
    ]);
    // Ítem manual e importación < 3 permanecen como tarjetas individuales
    expect(events.some((e) => e.item?.title === 'Película Manual')).toBe(true);
    expect(events.some((e) => e.item?.title === 'Importación Pequeña 1')).toBe(
      true
    );
    expect(events.some((e) => e.item?.title === 'Importación Pequeña 2')).toBe(
      true
    );
  });

  it('groups >= 2 Goodreads imported books into a single goodreads_batch card using importBatchId timestamp and leaves 1 book standalone', () => {
    const booksCollection: Collection = {
      ...publicCollection,
      id: 'col-books',
      name: 'Libros',
      icon: 'BookOpen',
      accentColor: '#10b981',
      provider: 'openLibrary',
      isPublic: true,
    };

    const batchTimestamp = '2026-12-06T18:30:00.000Z';
    const goodreadsPair: Item[] = [
      makeItem({
        id: 'gr-1',
        collectionId: 'col-books',
        title: 'El Imperio Final',
        meta: {
          source: 'goodreads',
          importSource: 'goodreads',
          importBatchId: batchTimestamp,
        },
        xpAwarded: true,
        createdAt: '2023-05-10T12:00:00Z',
        updatedAt: '2023-05-10T12:00:00Z',
      }),
      makeItem({
        id: 'gr-2',
        collectionId: 'col-books',
        title: 'Alchemised',
        meta: {
          source: 'goodreads',
          importSource: 'goodreads',
          importBatchId: batchTimestamp,
        },
        xpAwarded: false,
        createdAt: '2025-10-01T12:00:00Z',
        updatedAt: '2025-10-01T12:00:00Z',
      }),
    ];

    const singleGoodreadsItem = makeItem({
      id: 'gr-single',
      collectionId: 'col-books',
      title: 'Dune',
      statusId: 'st-1',
      meta: {
        source: 'goodreads',
        importSource: 'goodreads',
        importBatchId: '2026-12-01T10:00:00.000Z',
      },
      xpAwarded: true,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    });

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [booksCollection],
          items: [...goodreadsPair, singleGoodreadsItem],
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    const batchEvent = events.find((e) => e.type === 'goodreads_batch');
    expect(batchEvent).toBeDefined();
    expect(batchEvent?.timestamp).toBe(batchTimestamp);
    expect(batchEvent?.batch?.totalCount).toBe(2);
    expect(batchEvent?.batch?.items.map((i) => i.title)).toEqual([
      'Alchemised',
      'El Imperio Final',
    ]);
    expect(events.some((e) => e.type === 'item_completed' && e.item?.title === 'Dune')).toBe(
      true
    );
  });

  it('emits item_completed for custom "Completado 100%" status and item_added for "Pendiente"', () => {
    const customCollection: Collection = {
      ...publicCollection,
      id: 'col-custom-feed',
      statuses: [
        { id: 'st-p', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'st-c', label: 'Completado', isCompleted: true, order: 1 },
        { id: 'st-100', label: 'Completado 100%', isCompleted: false, order: 2 },
      ],
    };

    const events = buildSocialFeed({
      friendsActivity: [
        {
          profile: friendAlex,
          collections: [customCollection],
          items: [
            makeItem({
              id: 'cf-1',
              collectionId: 'col-custom-feed',
              title: 'Juego Platino',
              statusId: 'st-100',
              xpAwarded: false,
              createdAt: '2026-06-01T10:00:00Z',
              updatedAt: '2026-06-05T10:00:00Z',
            }),
            makeItem({
              id: 'cf-2',
              collectionId: 'col-custom-feed',
              title: 'Juego Pendiente',
              statusId: 'st-p',
              xpAwarded: true,
              createdAt: '2026-06-04T10:00:00Z',
              updatedAt: '2026-06-04T10:00:00Z',
            }),
          ],
          unlockedAchievements: [],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(events).toHaveLength(2);
    expect(events[0].type).toBe('item_completed');
    expect(events[0].item?.title).toBe('Juego Platino');
    expect(events[1].type).toBe('item_added');
    expect(events[1].item?.title).toBe('Juego Pendiente');
  });
});
