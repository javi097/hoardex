import type { Collection } from '@/interfaces/collection.interface';
import type {
  Achievement,
  UnlockedAchievement,
} from '@/interfaces/gamification.interface';
import type { Item } from '@/interfaces/item.interface';
import type {
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';
import { resolveEffectiveProvider } from '@/features/collections/core/templates';

export interface FriendPublicActivityInput {
  profile: UserSearchResult;
  collections: Collection[];
  items: Item[];
  unlockedAchievements: UnlockedAchievement[];
}

export interface BuildSocialFeedParams {
  friendsActivity: FriendPublicActivityInput[];
  achievementCatalog: Achievement[];
  limit?: number;
}

export const DEFAULT_SOCIAL_FEED_LIMIT = 30;

function parseTimestamp(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Construye de forma pura la cronología del feed social a partir de la actividad pública
 * de los amigos aceptados, garantizando aislamiento de colecciones privadas, un único
 * evento por ítem y un límite por defecto de 30 eventos recientes.
 */
export function buildSocialFeed({
  friendsActivity,
  achievementCatalog,
  limit = DEFAULT_SOCIAL_FEED_LIMIT,
}: BuildSocialFeedParams): SocialFeedEvent[] {
  if (limit <= 0 || friendsActivity.length === 0) {
    return [];
  }

  const achievementMap = new Map<string, Achievement>(
    achievementCatalog.map((ach) => [ach.id, ach])
  );

  const events: SocialFeedEvent[] = [];

  for (const friend of friendsActivity) {
    const publicCollectionMap = new Map<string, Collection>();
    for (const col of friend.collections) {
      if (col.isPublic !== false) {
        publicCollectionMap.set(col.id, col);
      }
    }

    for (const item of friend.items) {
      const collection = publicCollectionMap.get(item.collectionId);
      if (!collection) {
        continue;
      }

      const isCompleted = item.xpAwarded === true;
      const type = isCompleted ? 'item_completed' : 'item_added';
      const timestamp = isCompleted
        ? item.updatedAt || item.createdAt
        : item.createdAt;

      events.push({
        id: `${type}:${item.id}`,
        type,
        timestamp,
        author: friend.profile,
        collection: {
          id: collection.id,
          name: collection.name,
          icon: collection.icon,
          accentColor: collection.accentColor,
          provider: resolveEffectiveProvider(collection),
        },
        item: {
          id: item.id,
          title: item.title,
          subtitle: item.subtitle,
          releaseYear: item.releaseYear,
          externalId: item.externalId,
          coverUrl: item.coverUrl,
          rating: item.rating,
          notes: item.notes,
          meta: item.meta,
        },
      });
    }

    for (const unlocked of friend.unlockedAchievements) {
      const achievement = achievementMap.get(unlocked.achievementId);
      if (!achievement) {
        continue;
      }

      events.push({
        id: `achievement:${friend.profile.id}:${achievement.id}`,
        type: 'achievement_unlocked',
        timestamp: unlocked.unlockedAt,
        author: friend.profile,
        achievement: {
          id: achievement.id,
          title: achievement.title,
          description: achievement.description,
          icon: achievement.icon,
          tier: achievement.tier,
        },
      });
    }
  }

  events.sort(
    (a, b) => parseTimestamp(b.timestamp) - parseTimestamp(a.timestamp)
  );

  return events.slice(0, limit);
}
