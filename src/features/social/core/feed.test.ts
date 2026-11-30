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

  it('includes unlocked achievements sorted chronologically with item events', () => {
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
            {
              achievementId: 'non_existent_ach',
              unlockedAt: '2026-06-06T14:00:00Z',
            },
          ],
        },
      ],
      achievementCatalog: ACHIEVEMENTS,
    });

    expect(events).toHaveLength(2);
    expect(events[0].type).toBe('achievement_unlocked');
    expect(events[0].achievement?.id).toBe('first_item');
    expect(events[0].achievement?.title).toBe('Primer ejemplar');
    expect(events[1].type).toBe('item_added');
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
});
