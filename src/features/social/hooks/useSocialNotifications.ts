import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { ACHIEVEMENTS } from '@/features/gamification/core/achievements';
import { useSocialStore } from '../store/social.store';
import { getPendingReceivedRequests } from '../core/friendships';
import {
  buildFallbackAuthorProfile,
  mapFeedCommentRowToFeedComment,
  mapFeedLikeRowToFeedLike,
  validateCommentContent,
} from '../core/interactions';
import { buildSocialNotifications } from '../core/notifications';
import type {
  FeedComment,
  FeedCommentRow,
  FeedLike,
  FeedLikeRow,
  SocialNotification,
  UserSearchResult,
} from '@/interfaces/social.interface';
import type { ProfileRow } from '@/interfaces/user.interface';

export const NOTIFICATIONS_LAST_SEEN_PREFIX = 'hoardex-notifications-last-seen';
export const READ_NOTIFICATIONS_STORAGE_PREFIX = 'hoardex_read_notifications_';
const MAX_STORED_READ_IDS = 250;

export function getNotificationsLastSeenKey(userId: string): string {
  return `${NOTIFICATIONS_LAST_SEEN_PREFIX}:${userId}`;
}

export function getReadNotificationsStorageKey(userId: string): string {
  return `${READ_NOTIFICATIONS_STORAGE_PREFIX}${userId}`;
}

function readStoredNotificationIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(getReadNotificationsStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

function writeStoredNotificationIds(
  userId: string,
  ids: readonly string[]
): string[] {
  const deduped = Array.from(new Set(ids)).slice(-MAX_STORED_READ_IDS);
  try {
    localStorage.setItem(
      getReadNotificationsStorageKey(userId),
      JSON.stringify(deduped)
    );
  } catch {
    // Ignorar errores de acceso a localStorage en entornos restringidos
  }
  return deduped;
}

function readLastSeenAt(userId: string): string | null {
  try {
    return localStorage.getItem(getNotificationsLastSeenKey(userId));
  } catch {
    return null;
  }
}

function writeLastSeenAt(userId: string, timestamp: string): void {
  try {
    localStorage.setItem(getNotificationsLastSeenKey(userId), timestamp);
  } catch {
    // Ignorar errores de acceso a localStorage en entornos restringidos
  }
}

type PublicProfilePick = Pick<
  ProfileRow,
  'id' | 'username' | 'display_name' | 'avatar_url' | 'bio'
>;

function mapProfileSummary(row: PublicProfilePick): UserSearchResult {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? null,
    bio: row.bio ?? null,
  };
}

function resolveCurrentUserAuthor(userId: string): UserSearchResult {
  const fromSocial = useSocialStore.getState().friendProfiles[userId];
  if (fromSocial) return fromSocial;

  const ownProfile = useProfileStore.getState().profile;
  if (ownProfile && ownProfile.id === userId) {
    return {
      id: ownProfile.id,
      username: ownProfile.username,
      displayName: ownProfile.displayName,
      avatarUrl: ownProfile.avatarUrl,
      bio: ownProfile.bio,
    };
  }

  return buildFallbackAuthorProfile(userId);
}

export interface UseSocialNotificationsReturn {
  notifications: SocialNotification[];
  unreadCount: number;
  isLoading: boolean;
  markAllAsRead: () => void;
  refreshNotifications: () => Promise<void>;
  loadEventComments: (targetEventId: string) => Promise<FeedComment[]>;
  replyToEvent: (
    targetEventId: string,
    content: string
  ) => Promise<FeedComment | null>;
}

/**
 * Hook del Centro de Notificaciones Sociales en cabecera.
 * Combina solicitudes de amistad pendientes recibidas con likes y comentarios
 * recibidos sobre publicaciones propias, sin tablas adicionales en Supabase.
 */
export function useSocialNotifications(): UseSocialNotificationsReturn {
  const user = useSyncStore((state) => state.user);
  const userId = user?.id ?? null;
  const friendships = useSocialStore((state) => state.friendships);
  const friendProfiles = useSocialStore((state) => state.friendProfiles);
  const items = useItemsStore((state) => state.items);
  const collections = useCollectionsStore((state) => state.collections);

  const [rawLikes, setRawLikes] = useState<FeedLike[]>([]);
  const [rawComments, setRawComments] = useState<FeedComment[]>([]);
  const [lastSeenAt, setLastSeenAt] = useState<string | null>(() =>
    userId ? readLastSeenAt(userId) : null
  );
  const [readIdsByUser, setReadIdsByUser] = useState<{
    userId: string;
    ids: string[];
  } | null>(() =>
    userId ? { userId, ids: readStoredNotificationIds(userId) } : null
  );
  const [isLoading, setIsLoading] = useState(false);

  const readNotificationIds = useMemo(() => {
    if (!userId) {
      return new Set<string>();
    }
    if (readIdsByUser && readIdsByUser.userId === userId) {
      return new Set(readIdsByUser.ids);
    }
    return new Set(readStoredNotificationIds(userId));
  }, [userId, readIdsByUser]);

  const resolveMissingProfiles = useCallback(async (userIds: string[]) => {
    if (!isSupabaseConfigured || !supabase || userIds.length === 0) {
      return;
    }

    const existing = useSocialStore.getState().friendProfiles;
    const missingIds = Array.from(
      new Set(userIds.filter((id) => id && !existing[id]))
    );

    if (missingIds.length === 0) {
      return;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, bio')
      .in('id', missingIds);

    if (!error && data) {
      const mapped = (data as PublicProfilePick[]).map(mapProfileSummary);
      useSocialStore.getState().mergeFriendProfiles(mapped);
    }
  }, []);

  const fetchNotifications = useCallback(
    async (currentUserId: string | null, isCancelled?: () => boolean) => {
      if (!isSupabaseConfigured || !supabase || !currentUserId) {
        setRawLikes([]);
        setRawComments([]);
        setLastSeenAt(null);
        setIsLoading(false);
        return;
      }

      setLastSeenAt(readLastSeenAt(currentUserId));
      setReadIdsByUser({
        userId: currentUserId,
        ids: readStoredNotificationIds(currentUserId),
      });
      setIsLoading(true);

      try {
        const [likesRes, commentsRes] = await Promise.all([
          supabase
            .from('feed_likes')
            .select('*')
            .eq('target_owner_id', currentUserId)
            .neq('user_id', currentUserId)
            .order('created_at', { ascending: false })
            .limit(20),
          supabase
            .from('feed_comments')
            .select('*')
            .eq('target_owner_id', currentUserId)
            .neq('user_id', currentUserId)
            .order('created_at', { ascending: false })
            .limit(20),
        ]);

        if (isCancelled?.()) return;
        if (likesRes.error) throw likesRes.error;
        if (commentsRes.error) throw commentsRes.error;

        const mappedLikes = (
          (likesRes.data as FeedLikeRow[] | null) ?? []
        ).map(mapFeedLikeRowToFeedLike);

        const mappedComments = (
          (commentsRes.data as FeedCommentRow[] | null) ?? []
        ).map((row) => mapFeedCommentRowToFeedComment(row));

        const pendingRequesterIds = getPendingReceivedRequests(
          useSocialStore.getState().friendships,
          currentUserId
        ).map((f) => f.requesterId);

        await resolveMissingProfiles([
          ...mappedLikes.map((l) => l.userId),
          ...mappedComments.map((c) => c.userId),
          ...pendingRequesterIds,
        ]);

        if (isCancelled?.()) return;

        setRawLikes(mappedLikes);
        setRawComments(mappedComments);
      } catch (err) {
        if (!isCancelled?.()) {
          console.error('Error al cargar notificaciones sociales:', err);
        }
      } finally {
        if (!isCancelled?.()) {
          setIsLoading(false);
        }
      }
    },
    [resolveMissingProfiles]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !userId) {
      return;
    }

    let cancelled = false;

    const run = async () => {
      await fetchNotifications(userId, () => cancelled);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [userId, fetchNotifications]);

  const refreshNotifications = useCallback(async () => {
    await fetchNotifications(userId);
  }, [userId, fetchNotifications]);

  const notifications = useMemo(() => {
    if (!userId) {
      return [];
    }

    return buildSocialNotifications({
      currentUserId: userId,
      friendships,
      likes: rawLikes,
      comments: rawComments,
      profilesById: friendProfiles,
      items,
      collections,
      achievementCatalog: ACHIEVEMENTS,
      lastSeenAt,
      readNotificationIds,
    });
  }, [
    userId,
    friendships,
    rawLikes,
    rawComments,
    friendProfiles,
    items,
    collections,
    lastSeenAt,
    readNotificationIds,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.isUnread).length,
    [notifications]
  );

  const markAllAsRead = useCallback(() => {
    if (!userId) return;
    const now = new Date().toISOString();
    const persisted = writeStoredNotificationIds(userId, [
      ...readStoredNotificationIds(userId),
      ...notifications.map((n) => n.id),
    ]);
    setReadIdsByUser({ userId, ids: persisted });
    writeLastSeenAt(userId, now);
    setLastSeenAt(now);
  }, [userId, notifications]);

  const loadEventComments = useCallback(
    async (targetEventId: string): Promise<FeedComment[]> => {
      if (!isSupabaseConfigured || !supabase || !user) {
        return [];
      }

      try {
        const { data, error } = await supabase
          .from('feed_comments')
          .select('*')
          .eq('target_event_id', targetEventId)
          .order('created_at', { ascending: true });

        if (error || !data) {
          throw error ?? new Error('No se pudieron cargar los comentarios');
        }

        const rows = data as FeedCommentRow[];
        await resolveMissingProfiles(rows.map((r) => r.user_id));

        const profiles = useSocialStore.getState().friendProfiles;
        const ownProfile = useProfileStore.getState().profile;

        return rows.map((row) => {
          const author =
            profiles[row.user_id] ??
            (ownProfile && ownProfile.id === row.user_id
              ? resolveCurrentUserAuthor(row.user_id)
              : buildFallbackAuthorProfile(row.user_id));

          return mapFeedCommentRowToFeedComment(row, author);
        });
      } catch (err) {
        console.error('Error al cargar el hilo de comentarios:', err);
        toast.error('No se pudo cargar el hilo de comentarios');
        return [];
      }
    },
    [user, resolveMissingProfiles]
  );

  const replyToEvent = useCallback(
    async (
      targetEventId: string,
      content: string
    ): Promise<FeedComment | null> => {
      if (!isSupabaseConfigured || !supabase || !user) {
        return null;
      }

      const validation = validateCommentContent(content);
      if (!validation.valid) {
        toast.error(validation.error ?? 'Comentario no válido.');
        return null;
      }

      try {
        const { data, error } = await supabase
          .from('feed_comments')
          .insert({
            target_event_id: targetEventId,
            target_owner_id: user.id,
            user_id: user.id,
            content: validation.trimmed,
          })
          .select('*')
          .single();

        if (error || !data) {
          throw error ?? new Error('Respuesta vacía al guardar comentario');
        }

        const author = resolveCurrentUserAuthor(user.id);
        const created = mapFeedCommentRowToFeedComment(
          data as FeedCommentRow,
          author
        );
        toast.success('Respuesta publicada');
        return created;
      } catch (err) {
        console.error('Error al responder comentario:', err);
        toast.error('No se pudo publicar la respuesta');
        return null;
      }
    },
    [user]
  );

  return {
    notifications,
    unreadCount,
    isLoading,
    markAllAsRead,
    refreshNotifications,
    loadEventComments,
    replyToEvent,
  };
}
