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
import { isItemInCompletedStatus } from '@/features/collections/core/collectionStatuses';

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
export const GOODREADS_BATCH_MIN_SIZE = 2;

type BatchSourceKind = 'letterboxd' | 'goodreads';

interface BatchDescriptor {
  kind: BatchSourceKind;
  bucketKey: string;
  rawBatchId?: string;
}

function parseTimestamp(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function resolveBatchDescriptor(
  item: Item,
  collectionId: string
): BatchDescriptor | null {
  const isLetterboxd = item.meta?.source === 'letterboxd';
  const isGoodreads =
    item.meta?.importSource === 'goodreads' ||
    item.meta?.source === 'goodreads';

  if (!isLetterboxd && !isGoodreads) {
    return null;
  }

  const kind: BatchSourceKind = isGoodreads ? 'goodreads' : 'letterboxd';
  const rawBatchId =
    typeof item.meta?.importBatchId === 'string' &&
    item.meta.importBatchId.trim().length > 0
      ? item.meta.importBatchId.trim()
      : undefined;

  if (rawBatchId) {
    return {
      kind,
      bucketKey: `${kind}::${collectionId}::batch::${rawBatchId}`,
      rawBatchId,
    };
  }

  return {
    kind,
    bucketKey: `${kind}::${collectionId}`,
  };
}

function resolveBatchEventTimestamp(
  rawBatchId: string | undefined,
  fallbackIso: string
): string {
  if (!rawBatchId) {
    return fallbackIso;
  }
  const isoCandidate = rawBatchId.startsWith('goodreads-')
    ? Number(rawBatchId.slice('goodreads-'.length))
    : Date.parse(rawBatchId);

  if (Number.isFinite(isoCandidate) && isoCandidate > 0) {
    return new Date(isoCandidate).toISOString();
  }
  return fallbackIso;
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
  const batchBuckets = new Map<
    string,
    {
      kind: BatchSourceKind;
      rawBatchId?: string;
      entries: Array<{
        event: SocialFeedEvent;
        statusLabel: SocialFeedBatchItem['statusLabel'];
      }>;
    }
  >();

  for (const item of participant.items) {
    const collection = publicCollectionMap.get(item.collectionId);
    if (!collection) {
      continue;
    }

    const isCompleted = isItemInCompletedStatus(item, collection.statuses);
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

    const descriptor = resolveBatchDescriptor(item, collection.id);
    if (!descriptor) {
      standaloneEvents.push(itemEvent);
      continue;
    }

    const bucket = batchBuckets.get(descriptor.bucketKey) ?? {
      kind: descriptor.kind,
      rawBatchId: descriptor.rawBatchId,
      entries: [],
    };
    bucket.entries.push({
      event: itemEvent,
      statusLabel: isCompleted ? 'Completado' : 'Añadido',
    });
    batchBuckets.set(descriptor.bucketKey, bucket);
  }

  for (const [batchKey, bucket] of batchBuckets.entries()) {
    const minSize =
      bucket.kind === 'goodreads'
        ? GOODREADS_BATCH_MIN_SIZE
        : LETTERBOXD_BATCH_MIN_SIZE;

    if (bucket.entries.length < minSize) {
      for (const entry of bucket.entries) {
        standaloneEvents.push(entry.event);
      }
      continue;
    }

    const sortedEntries = [...bucket.entries].sort(
      (a, b) =>
        parseTimestamp(b.event.timestamp) - parseTimestamp(a.event.timestamp)
    );
    const newest = sortedEntries[0].event;
    const eventType =
      bucket.kind === 'goodreads' ? 'goodreads_batch' : 'letterboxd_batch';
    const eventTimestamp =
      bucket.kind === 'goodreads'
        ? resolveBatchEventTimestamp(bucket.rawBatchId, newest.timestamp)
        : newest.timestamp;

    standaloneEvents.push({
      id: `${eventType}:${participant.profile.id}:${batchKey}`,
      type: eventType,
      timestamp: eventTimestamp,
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
