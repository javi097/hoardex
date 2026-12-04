import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOCIAL_NOTIFICATIONS_LIMIT,
  MAX_VISIBLE_READ_NOTIFICATIONS,
  buildSocialNotifications,
  isNotificationUnread,
  resolveNotificationTargetLabel,
  selectMenuNotifications,
} from './notifications';
import { buildFallbackAuthorProfile } from './interactions';
import type { Collection } from '@/interfaces/collection.interface';
import type { Achievement } from '@/interfaces/gamification.interface';
import type { Item } from '@/interfaces/item.interface';
import type {
  FeedComment,
  FeedLike,
  Friendship,
  UserSearchResult,
} from '@/interfaces/social.interface';

const CURRENT_USER_ID = 'user-me';

const JAVI: UserSearchResult = {
  id: 'user-javi',
  username: 'javi',
  displayName: 'Javi',
  avatarUrl: 'https://example.com/javi.png',
  bio: null,
};

const MARTA: UserSearchResult = {
  id: 'user-marta',
  username: 'marta',
  displayName: 'Marta',
  avatarUrl: null,
  bio: null,
};

const SAMPLE_ITEMS: Item[] = [
  {
    id: 'itm-cp',
    collectionId: 'col-1',
    title: 'Cyberpunk 2077',
    statusId: 'st-done',
    meta: {},
    xpAwarded: true,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
  },
  {
    id: 'itm-er',
    collectionId: 'col-1',
    title: 'Elden Ring',
    statusId: 'st-playing',
    meta: {},
    xpAwarded: false,
    createdAt: '2026-11-03T10:00:00Z',
    updatedAt: '2026-11-03T10:00:00Z',
  },
];

const SAMPLE_COLLECTIONS: Collection[] = [
  {
    id: 'col-1',
    name: 'Videojuegos',
    icon: 'Gamepad2',
    accentColor: '#6366f1',
    provider: 'manual',
    statuses: [],
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const SAMPLE_ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first_item',
    title: 'Primer ejemplar',
    description: 'Añade tu primer ítem',
    icon: 'PackagePlus',
    category: 'catalog',
    tier: 'bronze',
    xpReward: 50,
    condition: () => true,
  },
];

describe('social notifications pure core', () => {
  describe('isNotificationUnread', () => {
    it('marks unread when lastSeenAt is null or createdAt is strictly newer', () => {
      expect(isNotificationUnread('2026-12-01T10:00:00Z', null)).toBe(true);
      expect(
        isNotificationUnread('2026-12-01T10:05:00Z', '2026-12-01T10:00:00Z')
      ).toBe(true);
      expect(
        isNotificationUnread('2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z')
      ).toBe(false);
      expect(
        isNotificationUnread('2026-12-01T09:55:00Z', '2026-12-01T10:00:00Z')
      ).toBe(false);
    });
  });

  describe('resolveNotificationTargetLabel', () => {
    it('resolves item, achievement and collection labels from targetEventId', () => {
      expect(
        resolveNotificationTargetLabel(
          'item_completed:itm-cp',
          SAMPLE_ITEMS,
          SAMPLE_COLLECTIONS,
          SAMPLE_ACHIEVEMENTS
        )
      ).toBe('Cyberpunk 2077');

      expect(
        resolveNotificationTargetLabel(
          'item_added:itm-er',
          SAMPLE_ITEMS,
          SAMPLE_COLLECTIONS,
          SAMPLE_ACHIEVEMENTS
        )
      ).toBe('Elden Ring');

      expect(
        resolveNotificationTargetLabel(
          'achievement:user-me:first_item',
          SAMPLE_ITEMS,
          SAMPLE_COLLECTIONS,
          SAMPLE_ACHIEVEMENTS
        )
      ).toBe('Primer ejemplar');

      expect(
        resolveNotificationTargetLabel(
          'collection:col-1',
          SAMPLE_ITEMS,
          SAMPLE_COLLECTIONS,
          SAMPLE_ACHIEVEMENTS
        )
      ).toBe('Videojuegos');

      expect(
        resolveNotificationTargetLabel(
          'item_completed:missing',
          SAMPLE_ITEMS,
          SAMPLE_COLLECTIONS,
          SAMPLE_ACHIEVEMENTS
        )
      ).toBeUndefined();
    });
  });

  describe('buildSocialNotifications', () => {
    it('combines friend requests, received likes and comments sorted descending with targetLabel and unread flags', () => {
      const friendships: Friendship[] = [
        {
          id: 'fr-received',
          requesterId: 'user-javi',
          addresseeId: CURRENT_USER_ID,
          status: 'pending',
          createdAt: '2026-12-01T12:00:00Z',
          updatedAt: '2026-12-01T12:00:00Z',
        },
        {
          // Solicitud enviada por mí -> ignorar
          id: 'fr-sent',
          requesterId: CURRENT_USER_ID,
          addresseeId: 'user-marta',
          status: 'pending',
          createdAt: '2026-12-01T13:00:00Z',
          updatedAt: '2026-12-01T13:00:00Z',
        },
        {
          // Ya aceptada -> ignorar
          id: 'fr-accepted',
          requesterId: 'user-marta',
          addresseeId: CURRENT_USER_ID,
          status: 'accepted',
          createdAt: '2026-12-01T14:00:00Z',
          updatedAt: '2026-12-01T14:00:00Z',
        },
      ];

      const likes: FeedLike[] = [
        {
          id: 'like-1',
          targetEventId: 'item_completed:itm-cp',
          targetOwnerId: CURRENT_USER_ID,
          userId: 'user-javi',
          createdAt: '2026-12-01T11:00:00Z',
        },
        {
          // Autolike -> ignorar
          id: 'like-self',
          targetEventId: 'item_completed:itm-cp',
          targetOwnerId: CURRENT_USER_ID,
          userId: CURRENT_USER_ID,
          createdAt: '2026-12-01T15:00:00Z',
        },
        {
          // Like sobre evento de otro usuario -> ignorar
          id: 'like-other',
          targetEventId: 'item_added:itm-er',
          targetOwnerId: 'user-marta',
          userId: 'user-javi',
          createdAt: '2026-12-01T15:00:00Z',
        },
      ];

      const comments: FeedComment[] = [
        {
          id: 'com-1',
          targetEventId: 'achievement:user-me:first_item',
          targetOwnerId: CURRENT_USER_ID,
          userId: 'user-unknown',
          content: '¡Enhorabuena!',
          createdAt: '2026-12-01T13:30:00Z',
        },
        {
          // Autocomentario -> ignorar
          id: 'com-self',
          targetEventId: 'item_completed:itm-cp',
          targetOwnerId: CURRENT_USER_ID,
          userId: CURRENT_USER_ID,
          content: 'Gracias',
          createdAt: '2026-12-01T16:00:00Z',
        },
      ];

      const result = buildSocialNotifications({
        currentUserId: CURRENT_USER_ID,
        friendships,
        likes,
        comments,
        profilesById: {
          'user-javi': JAVI,
          'user-marta': MARTA,
        },
        items: SAMPLE_ITEMS,
        collections: SAMPLE_COLLECTIONS,
        achievementCatalog: SAMPLE_ACHIEVEMENTS,
        lastSeenAt: '2026-12-01T11:30:00Z',
      });

      expect(result).toHaveLength(3);

      // Orden descendente: com-1 (13:30) -> fr-received (12:00) -> like-1 (11:00)
      expect(result[0]).toEqual({
        id: 'feed_comment:com-1',
        type: 'feed_comment',
        actor: buildFallbackAuthorProfile('user-unknown'),
        targetEventId: 'achievement:user-me:first_item',
        targetLabel: 'Primer ejemplar',
        commentPreview: '¡Enhorabuena!',
        createdAt: '2026-12-01T13:30:00Z',
        isUnread: true,
      });

      expect(result[1]).toEqual({
        id: 'friend_request:fr-received',
        type: 'friend_request',
        actor: JAVI,
        createdAt: '2026-12-01T12:00:00Z',
        isUnread: true,
      });

      expect(result[2]).toEqual({
        id: 'feed_like:like-1',
        type: 'feed_like',
        actor: JAVI,
        targetEventId: 'item_completed:itm-cp',
        targetLabel: 'Cyberpunk 2077',
        createdAt: '2026-12-01T11:00:00Z',
        isUnread: false,
      });
    });

    it('limits output to the 25 most recent notifications by default', () => {
      const likes: FeedLike[] = Array.from({ length: 30 }, (_, idx) => {
        const minute = String(idx).padStart(2, '0');
        return {
          id: `like-${idx}`,
          targetEventId: 'item_completed:itm-cp',
          targetOwnerId: CURRENT_USER_ID,
          userId: 'user-javi',
          createdAt: `2026-12-01T10:${minute}:00Z`,
        };
      });

      const result = buildSocialNotifications({
        currentUserId: CURRENT_USER_ID,
        friendships: [],
        likes,
        comments: [],
        profilesById: { 'user-javi': JAVI },
        items: SAMPLE_ITEMS,
        achievementCatalog: SAMPLE_ACHIEVEMENTS,
        lastSeenAt: null,
      });

      expect(result).toHaveLength(DEFAULT_SOCIAL_NOTIFICATIONS_LIMIT);
      expect(result[0].id).toBe('feed_like:like-29');
      expect(result[24].id).toBe('feed_like:like-5');
    });

    it('marks notifications whose IDs are in readNotificationIds as read even when lastSeenAt is null', () => {
      const likes: FeedLike[] = [
        {
          id: 'like-old-read',
          targetEventId: 'item_completed:itm-cp',
          targetOwnerId: CURRENT_USER_ID,
          userId: 'user-javi',
          createdAt: '2026-12-01T10:00:00Z',
        },
        {
          id: 'like-new',
          targetEventId: 'item_completed:itm-cp',
          targetOwnerId: CURRENT_USER_ID,
          userId: 'user-javi',
          createdAt: '2026-12-02T10:00:00Z',
        },
      ];

      const result = buildSocialNotifications({
        currentUserId: CURRENT_USER_ID,
        friendships: [],
        likes,
        comments: [],
        profilesById: { 'user-javi': JAVI },
        items: SAMPLE_ITEMS,
        achievementCatalog: SAMPLE_ACHIEVEMENTS,
        lastSeenAt: null,
        readNotificationIds: ['feed_like:like-old-read'],
      });

      expect(result[0]).toMatchObject({
        id: 'feed_like:like-new',
        isUnread: true,
      });
      expect(result[1]).toMatchObject({
        id: 'feed_like:like-old-read',
        isUnread: false,
      });
    });

    it('selectMenuNotifications keeps all unread/newlyOpened and caps read notifications at 3', () => {
      const list = Array.from({ length: 8 }, (_, idx) => ({
        id: `n-${idx}`,
        type: 'feed_like' as const,
        actor: JAVI,
        createdAt: `2026-12-01T1${idx}:00:00Z`,
        isUnread: idx < 4,
      }));

      const visible = selectMenuNotifications(list);
      const highlighted = visible.filter((entry) => entry.isHighlightedUnread);
      const readShown = visible.filter((entry) => !entry.isHighlightedUnread);

      expect(highlighted).toHaveLength(4);
      expect(readShown).toHaveLength(MAX_VISIBLE_READ_NOTIFICATIONS);
      expect(readShown.map((e) => e.notification.id)).toEqual([
        'n-4',
        'n-5',
        'n-6',
      ]);
    });
  });
});
