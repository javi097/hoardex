import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { useSocialStore } from '../store/social.store';
import {
  buildFallbackAuthorProfile,
  groupFeedInteractions,
  mapFeedCommentRowToFeedComment,
  mapFeedLikeRowToFeedLike,
  validateCommentContent,
} from '../core/interactions';
import type {
  FeedCommentRow,
  FeedEventInteractions,
  FeedLikeRow,
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';
import type { ProfileRow } from '@/interfaces/user.interface';

export interface UseFeedInteractionsReturn {
  interactionsByEvent: Record<string, FeedEventInteractions>;
  isLoading: boolean;
  pendingLikeIds: Set<string>;
  toggleLike: (eventId: string, targetOwnerId: string) => Promise<void>;
  addComment: (
    eventId: string,
    targetOwnerId: string,
    content: string
  ) => Promise<boolean>;
  deleteComment: (eventId: string, commentId: string) => Promise<boolean>;
  refreshInteractions: () => Promise<void>;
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

function resolveCurrentUserProfile(userId: string): UserSearchResult {
  const socialProfile = useSocialStore.getState().friendProfiles[userId];
  if (socialProfile) {
    return socialProfile;
  }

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

/**
 * Hook encargado de cargar y mutar reacciones ("Me gusta") y comentarios cortos
 * sobre los eventos visibles del feed social.
 */
export function useFeedInteractions(
  events: SocialFeedEvent[]
): UseFeedInteractionsReturn {
  const user = useSyncStore((state) => state.user);
  const interactionsByEvent = useSocialStore(
    (state) => state.interactionsByEvent
  );
  const isLoading = useSocialStore((state) => state.isLoadingInteractions);

  const pendingLikeEventsRef = useRef<Set<string>>(new Set());
  const [pendingLikeIds, setPendingLikeIds] = useState<Set<string>>(
    () => new Set()
  );

  const eventIds = useMemo(() => events.map((event) => event.id), [events]);
  const eventIdsKey = eventIds.join('|');

  const loadInteractions = useCallback(
    async (
      targetEventIds: string[],
      currentUserId: string | null,
      isCancelled?: () => boolean
    ) => {
      const store = useSocialStore.getState();

      if (
        !isSupabaseConfigured ||
        !supabase ||
        !currentUserId ||
        targetEventIds.length === 0
      ) {
        store.setInteractionsByEvent({});
        store.setIsLoadingInteractions(false);
        return;
      }

      store.setIsLoadingInteractions(true);

      try {
        const [likesRes, commentsRes] = await Promise.all([
          supabase
            .from('feed_likes')
            .select('*')
            .in('target_event_id', targetEventIds),
          supabase
            .from('feed_comments')
            .select('*')
            .in('target_event_id', targetEventIds)
            .order('created_at', { ascending: true }),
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

        const knownProfiles: Record<string, UserSearchResult> = {
          ...useSocialStore.getState().friendProfiles,
        };
        const ownProfile = useProfileStore.getState().profile;
        if (ownProfile && ownProfile.id === currentUserId) {
          knownProfiles[ownProfile.id] = {
            id: ownProfile.id,
            username: ownProfile.username,
            displayName: ownProfile.displayName,
            avatarUrl: ownProfile.avatarUrl,
            bio: ownProfile.bio,
          };
        }

        const missingUserIds = Array.from(
          new Set(
            mappedComments
              .map((comment) => comment.userId)
              .filter((userId) => !knownProfiles[userId])
          )
        );

        if (missingUserIds.length > 0) {
          const { data: missingProfileRows, error: profilesError } =
            await supabase
              .from('profiles')
              .select('id, username, display_name, avatar_url, bio')
              .in('id', missingUserIds);

          if (isCancelled?.()) return;

          if (!profilesError && missingProfileRows) {
            const fetchedProfiles = (
              missingProfileRows as PublicProfilePick[]
            ).map(mapProfileSummary);
            useSocialStore.getState().mergeFriendProfiles(fetchedProfiles);
            for (const profile of fetchedProfiles) {
              knownProfiles[profile.id] = profile;
            }
          }
        }

        if (isCancelled?.()) return;

        const grouped = groupFeedInteractions({
          eventIds: targetEventIds,
          likes: mappedLikes,
          comments: mappedComments,
          profilesById: knownProfiles,
          currentUserId,
        });

        useSocialStore.getState().setInteractionsByEvent(grouped);
      } catch (err) {
        if (!isCancelled?.()) {
          console.error('Error al cargar interacciones del feed:', err);
        }
      } finally {
        if (!isCancelled?.()) {
          useSocialStore.getState().setIsLoadingInteractions(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    void loadInteractions(eventIds, user?.id ?? null, () => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventIdsKey, user?.id, loadInteractions]);

  const refreshInteractions = useCallback(async () => {
    await loadInteractions(eventIds, user?.id ?? null);
  }, [eventIds, user?.id, loadInteractions]);

  const toggleLike = useCallback(
    async (eventId: string, targetOwnerId: string): Promise<void> => {
      if (!isSupabaseConfigured || !supabase || !user) {
        return;
      }

      if (pendingLikeEventsRef.current.has(eventId)) {
        return;
      }

      pendingLikeEventsRef.current.add(eventId);
      setPendingLikeIds(new Set(pendingLikeEventsRef.current));

      const store = useSocialStore.getState();
      const current = store.interactionsByEvent[eventId] ?? {
        likeCount: 0,
        likedByMe: false,
        comments: [],
      };
      const previous: FeedEventInteractions = {
        likeCount: current.likeCount,
        likedByMe: current.likedByMe,
        comments: [...current.comments],
      };

      const optimistic: FeedEventInteractions = {
        likeCount: current.likedByMe
          ? Math.max(0, current.likeCount - 1)
          : current.likeCount + 1,
        likedByMe: !current.likedByMe,
        comments: [...current.comments],
      };

      store.setEventInteractions(eventId, optimistic);

      try {
        if (current.likedByMe) {
          const { error } = await supabase
            .from('feed_likes')
            .delete()
            .eq('target_event_id', eventId)
            .eq('user_id', user.id);

          if (error) throw error;
        } else {
          const { error } = await supabase.from('feed_likes').insert({
            target_event_id: eventId,
            target_owner_id: targetOwnerId,
            user_id: user.id,
          });

          if (error) throw error;
        }
      } catch (err) {
        console.error('Error al actualizar Me gusta:', err);
        useSocialStore.getState().setEventInteractions(eventId, previous);
        toast.error('No se pudo actualizar tu Me gusta');
      } finally {
        pendingLikeEventsRef.current.delete(eventId);
        setPendingLikeIds(new Set(pendingLikeEventsRef.current));
      }
    },
    [user]
  );

  const addComment = useCallback(
    async (
      eventId: string,
      targetOwnerId: string,
      content: string
    ): Promise<boolean> => {
      if (!isSupabaseConfigured || !supabase || !user) {
        return false;
      }

      const validation = validateCommentContent(content);
      if (!validation.valid) {
        toast.error(validation.error ?? 'Comentario no válido.');
        return false;
      }

      try {
        const { data, error } = await supabase
          .from('feed_comments')
          .insert({
            target_event_id: eventId,
            target_owner_id: targetOwnerId,
            user_id: user.id,
            content: validation.trimmed,
          })
          .select('*')
          .single();

        if (error || !data) {
          throw error ?? new Error('Respuesta vacía al guardar comentario');
        }

        const currentAuthor = resolveCurrentUserProfile(user.id);
        const mappedComment = mapFeedCommentRowToFeedComment(
          data as FeedCommentRow,
          currentAuthor
        );

        const store = useSocialStore.getState();
        const current = store.interactionsByEvent[eventId] ?? {
          likeCount: 0,
          likedByMe: false,
          comments: [],
        };

        store.setEventInteractions(eventId, {
          ...current,
          comments: [...current.comments, mappedComment],
        });

        return true;
      } catch (err) {
        console.error('Error al publicar comentario:', err);
        toast.error('No se pudo publicar el comentario');
        return false;
      }
    },
    [user]
  );

  const deleteComment = useCallback(
    async (eventId: string, commentId: string): Promise<boolean> => {
      if (!isSupabaseConfigured || !supabase || !user) {
        return false;
      }

      try {
        const { error } = await supabase
          .from('feed_comments')
          .delete()
          .eq('id', commentId)
          .eq('user_id', user.id);

        if (error) {
          throw error;
        }

        const store = useSocialStore.getState();
        const current = store.interactionsByEvent[eventId] ?? {
          likeCount: 0,
          likedByMe: false,
          comments: [],
        };

        store.setEventInteractions(eventId, {
          ...current,
          comments: current.comments.filter((c) => c.id !== commentId),
        });

        toast.success('Comentario eliminado');
        return true;
      } catch (err) {
        console.error('Error al eliminar comentario:', err);
        toast.error('No se pudo eliminar el comentario');
        return false;
      }
    },
    [user]
  );

  return {
    interactionsByEvent,
    isLoading,
    pendingLikeIds,
    toggleLike,
    addComment,
    deleteComment,
    refreshInteractions,
  };
}
