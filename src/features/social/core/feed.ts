import type { Collection } from '@/interfaces/collection.interface';
import type {
  Achievement,
  UnlockedAchievement,
} from '@/interfaces/gamification.interface';
import type { Item } from '@/interfaces/item.interface';
import type {
  SocialFeedAudience,
  SocialFeedBatchItem,
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';
import { resolveEffectiveProvider } from '@/features/collections/core/templates';

export interface FriendPublicActivityInput {
  profile: UserSearchResult;
  collections: Collection[];
  items: Item[];
  unlockedAchievements: UnlockedAchievement[];
  audience?: SocialFeedAudience;
}

export interface BuildSocialFeedParams {
  friendsActivity: FriendPublicActivityInput[];
  communityActivity?: FriendPublicActivityInput[];
  achievementCatalog: Achievement[];
  limit?: number;
}

export const DEFAULT_SOCIAL_FEED_LIMIT = 30;
export const LETTERBOXD_BATCH_MIN_SIZE = 3;

function parseTimestamp(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function resolveLetterboxdGroupKey(
  item: Item,
  collectionId: string
): string | null {
  if (item.meta?.source !== 'letterboxd') {
    return null;
  }

  const batchId = item.meta.importBatchId;
  if (typeof batchId === 'string' && batchId.trim().length > 0) {
    return `${collectionId}::batch::${batchId.trim()}`;
  }

  return `${collectionId}::letterboxd`;
}

function buildEventsForParticipant(
  participant: FriendPublicActivityInput,
  fallbackAudience: SocialFeedAudience
): SocialFeedEvent[] {
  const audience = participant.audience ?? fallbackAudience;
  const publicCollectionMap = new Map<string, Collection>();
  for (const col of participant.collections) {
    if (col.isPublic !== false) {
      publicCollectionMap.set(col.id, col);
    }
  }

  const standaloneEvents: SocialFeedEvent[] = [];
  const letterboxdBuckets = new Map<
    string,
    Array<{
      event: SocialFeedEvent;
      statusLabel: SocialFeedBatchItem['statusLabel'];
    }>
  >();

  for (const item of participant.items) {
    const collection = publicCollectionMap.get(item.collectionId);
    if (!collection) {
      continue;
    }

    const isCompleted = item.xpAwarded === true;
    const type = isCompleted ? 'item_completed' : 'item_added';
    const timestamp = isCompleted
      ? item.updatedAt || item.createdAt
      : item.createdAt;

    const itemEvent: SocialFeedEvent = {
      id: `${type}:${item.id}`,
      type,
      timestamp,
      author: participant.profile,
      audience,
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
    };

    const batchKey = resolveLetterboxdGroupKey(item, collection.id);
    if (!batchKey) {
      standaloneEvents.push(itemEvent);
      continue;
    }

    const bucket = letterboxdBuckets.get(batchKey) ?? [];
    bucket.push({
      event: itemEvent,
      statusLabel: isCompleted ? 'Completado' : 'Añadido',
    });
    letterboxdBuckets.set(batchKey, bucket);
  }

  for (const [batchKey, entries] of letterboxdBuckets.entries()) {
    if (entries.length < LETTERBOXD_BATCH_MIN_SIZE) {
      for (const entry of entries) {
        standaloneEvents.push(entry.event);
      }
      continue;
    }

    const sortedEntries = [...entries].sort(
      (a, b) =>
        parseTimestamp(b.event.timestamp) - parseTimestamp(a.event.timestamp)
    );
    const newest = sortedEntries[0].event;

    standaloneEvents.push({
      id: `letterboxd_batch:${participant.profile.id}:${batchKey}`,
      type: 'letterboxd_batch',
      timestamp: newest.timestamp,
      author: participant.profile,
      audience,
      collection: newest.collection,
      batch: {
        totalCount: sortedEntries.length,
        items: sortedEntries
          .filter((entry) => Boolean(entry.event.item))
          .map((entry) => ({
            ...entry.event.item!,
            statusLabel: entry.statusLabel,
            timestamp: entry.event.timestamp,
          })),
      },
    });
  }

  return standaloneEvents;
}

/**
 * Construye de forma pura la cronología del feed social priorizando primero el
 * bloque propio + amigos aceptados y después el bloque de comunidad pública,
 * agrupando lotes masivos de Letterboxd (>= 3 ítems) en tarjetas apiladas y
 * excluyendo eventos de logros para mantener el foco en colecciones e ítems.
 */
export function buildSocialFeed({
  friendsActivity,
  communityActivity = [],
  achievementCatalog: _achievementCatalog,
  limit = DEFAULT_SOCIAL_FEED_LIMIT,
}: BuildSocialFeedParams): SocialFeedEvent[] {
  void _achievementCatalog;
  if (
    limit <= 0 ||
    (friendsActivity.length === 0 && communityActivity.length === 0)
  ) {
    return [];
  }

  const priorityEvents: SocialFeedEvent[] = [];
  const discoverEvents: SocialFeedEvent[] = [];

  for (const friend of friendsActivity) {
    const built = buildEventsForParticipant(friend, 'friend');
    for (const ev of built) {
      if (ev.audience === 'community') {
        discoverEvents.push(ev);
      } else {
        priorityEvents.push(ev);
      }
    }
  }

  for (const member of communityActivity) {
    const built = buildEventsForParticipant(member, 'community');
    discoverEvents.push(...built);
  }

  priorityEvents.sort(
    (a, b) => parseTimestamp(b.timestamp) - parseTimestamp(a.timestamp)
  );
  discoverEvents.sort(
    (a, b) => parseTimestamp(b.timestamp) - parseTimestamp(a.timestamp)
  );

  return [...priorityEvents, ...discoverEvents].slice(0, limit);
}
