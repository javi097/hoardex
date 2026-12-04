import type { Collection } from '@/interfaces/collection.interface';
import type { Achievement } from '@/interfaces/gamification.interface';
import type { Item } from '@/interfaces/item.interface';
import type {
  FeedComment,
  FeedLike,
  Friendship,
  SocialNotification,
  UserSearchResult,
} from '@/interfaces/social.interface';
import { buildFallbackAuthorProfile } from './interactions';

export const DEFAULT_SOCIAL_NOTIFICATIONS_LIMIT = 25;
export const MAX_VISIBLE_READ_NOTIFICATIONS = 3;

function parseTimestamp(iso: string | null): number {
  if (!iso) return Number.NaN;
  return Date.parse(iso);
}

/**
 * Determina de forma pura si una notificación está sin leer comparando primero
 * si su ID ya fue persistido como leído y después su fecha contra `lastSeenAt`.
 */
export function isNotificationUnread(
  createdAt: string,
  lastSeenAt: string | null,
  notificationId?: string,
  readNotificationIds?: ReadonlySet<string>
): boolean {
  if (notificationId && readNotificationIds?.has(notificationId)) {
    return false;
  }

  if (lastSeenAt === null) {
    return true;
  }

  const lastSeenMs = parseTimestamp(lastSeenAt);
  if (Number.isNaN(lastSeenMs)) {
    return true;
  }

  const createdMs = parseTimestamp(createdAt);
  if (Number.isNaN(createdMs)) {
    return false;
  }

  return createdMs > lastSeenMs;
}

/**
 * Resuelve una etiqueta legible del evento objetivo (título del ítem, logro o colección)
 * a partir del identificador determinista `targetEventId`.
 */
export function resolveNotificationTargetLabel(
  targetEventId: string,
  items: Item[],
  collections: Collection[],
  achievementCatalog: Achievement[]
): string | undefined {
  if (
    targetEventId.startsWith('item_completed:') ||
    targetEventId.startsWith('item_added:') ||
    targetEventId.startsWith('item:')
  ) {
    const itemId = targetEventId.slice(targetEventId.indexOf(':') + 1);
    const matchedItem = items.find((item) => item.id === itemId);
    return matchedItem?.title;
  }

  if (targetEventId.startsWith('achievement:')) {
    const parts = targetEventId.split(':');
    const achievementId = parts[parts.length - 1];
    const matchedAchievement = achievementCatalog.find(
      (ach) => ach.id === achievementId
    );
    return matchedAchievement?.title;
  }

  if (targetEventId.startsWith('collection:')) {
    const collectionId = targetEventId.slice('collection:'.length);
    const matchedCollection = collections.find(
      (col) => col.id === collectionId
    );
    return matchedCollection?.name;
  }

  return undefined;
}

export interface BuildSocialNotificationsParams {
  currentUserId: string;
  friendships: Friendship[];
  likes: FeedLike[];
  comments: FeedComment[];
  profilesById: Record<string, UserSearchResult>;
  items: Item[];
  collections?: Collection[];
  achievementCatalog: Achievement[];
  lastSeenAt: string | null;
  readNotificationIds?: ReadonlySet<string> | readonly string[];
  limit?: number;
}

/**
 * Combina solicitudes de amistad pendientes, likes y comentarios recibidos sobre
 * publicaciones propias en una lista cronológica descendente (máximo 25 por defecto).
 */
export function buildSocialNotifications({
  currentUserId,
  friendships,
  likes,
  comments,
  profilesById,
  items,
  collections = [],
  achievementCatalog,
  lastSeenAt,
  readNotificationIds,
  limit = DEFAULT_SOCIAL_NOTIFICATIONS_LIMIT,
}: BuildSocialNotificationsParams): SocialNotification[] {
  if (!currentUserId || limit <= 0) {
    return [];
  }

  const readIdsSet: ReadonlySet<string> | undefined =
    readNotificationIds instanceof Set
      ? readNotificationIds
      : Array.isArray(readNotificationIds)
        ? new Set(readNotificationIds)
        : undefined;

  const notifications: SocialNotification[] = [];

  for (const friendship of friendships) {
    if (
      friendship.status !== 'pending' ||
      friendship.addresseeId !== currentUserId
    ) {
      continue;
    }

    const actor =
      profilesById[friendship.requesterId] ??
      buildFallbackAuthorProfile(friendship.requesterId);

    const notificationId = `friend_request:${friendship.id}`;
    notifications.push({
      id: notificationId,
      type: 'friend_request',
      actor,
      createdAt: friendship.createdAt,
      isUnread: isNotificationUnread(
        friendship.createdAt,
        lastSeenAt,
        notificationId,
        readIdsSet
      ),
    });
  }

  for (const like of likes) {
    if (
      like.targetOwnerId !== currentUserId ||
      like.userId === currentUserId
    ) {
      continue;
    }

    const actor =
      profilesById[like.userId] ?? buildFallbackAuthorProfile(like.userId);
    const targetLabel = resolveNotificationTargetLabel(
      like.targetEventId,
      items,
      collections,
      achievementCatalog
    );

    const notificationId = `feed_like:${like.id}`;
    notifications.push({
      id: notificationId,
      type: 'feed_like',
      actor,
      targetEventId: like.targetEventId,
      ...(targetLabel ? { targetLabel } : {}),
      createdAt: like.createdAt,
      isUnread: isNotificationUnread(
        like.createdAt,
        lastSeenAt,
        notificationId,
        readIdsSet
      ),
    });
  }

  for (const comment of comments) {
    if (
      comment.targetOwnerId !== currentUserId ||
      comment.userId === currentUserId
    ) {
      continue;
    }

    const actor =
      profilesById[comment.userId] ??
      comment.author ??
      buildFallbackAuthorProfile(comment.userId);
    const targetLabel = resolveNotificationTargetLabel(
      comment.targetEventId,
      items,
      collections,
      achievementCatalog
    );

    const notificationId = `feed_comment:${comment.id}`;
    notifications.push({
      id: notificationId,
      type: 'feed_comment',
      actor,
      targetEventId: comment.targetEventId,
      ...(targetLabel ? { targetLabel } : {}),
      commentPreview: comment.content,
      createdAt: comment.createdAt,
      isUnread: isNotificationUnread(
        comment.createdAt,
        lastSeenAt,
        notificationId,
        readIdsSet
      ),
    });
  }

  notifications.sort((a, b) => {
    const msA = parseTimestamp(a.createdAt);
    const msB = parseTimestamp(b.createdAt);
    return (Number.isNaN(msB) ? 0 : msB) - (Number.isNaN(msA) ? 0 : msA);
  });

  return notifications.slice(0, limit);
}

export interface VisibleNotificationEntry {
  notification: SocialNotification;
  isHighlightedUnread: boolean;
}

/**
 * Selecciona para el desplegable todas las notificaciones nuevas sin leer (en rojo)
 * más un máximo de `maxRead` (3 por defecto) notificaciones pasadas ya leídas.
 */
export function selectMenuNotifications(
  notifications: readonly SocialNotification[],
  newlyOpenedIds?: ReadonlySet<string>,
  maxRead: number = MAX_VISIBLE_READ_NOTIFICATIONS
): VisibleNotificationEntry[] {
  const result: VisibleNotificationEntry[] = [];
  let readShownCount = 0;

  for (const notification of notifications) {
    const isHighlightedUnread =
      notification.isUnread || Boolean(newlyOpenedIds?.has(notification.id));
    if (isHighlightedUnread) {
      result.push({ notification, isHighlightedUnread: true });
    } else if (readShownCount < maxRead) {
      readShownCount += 1;
      result.push({ notification, isHighlightedUnread: false });
    }
  }

  return result;
}
