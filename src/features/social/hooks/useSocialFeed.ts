import { useCallback, useEffect, useRef } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useSocialStore } from '../store/social.store';
import { getAcceptedFriendIds } from '../core/friendships';
import {
  buildSocialFeed,
  type FriendPublicActivityInput,
} from '../core/feed';
import {
  mapCollectionRowToCollection,
  mapItemRowToItem,
} from '@/features/sync/core/mappers';
import { ACHIEVEMENTS } from '@/features/gamification/core/achievements';
import type {
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';
import type { ProfileRow } from '@/interfaces/user.interface';
import type {
  CollectionRow,
  GamificationStateRow,
  ItemRow,
} from '@/interfaces/sync.interface';
import type { UnlockedAchievement } from '@/interfaces/gamification.interface';

const SOCIAL_FEED_FETCH_LIMIT = 500;
const COMMUNITY_COLLECTIONS_LIMIT = 80;
const COMMUNITY_ITEMS_LIMIT = 250;
export const SOCIAL_FEED_POLL_INTERVAL_MS = 30_000;
export const SOCIAL_FEED_FOCUS_THROTTLE_MS = 5_000;

export interface UseSocialFeedReturn {
  feedEvents: SocialFeedEvent[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  refreshFeed: () => Promise<void>;
}

type PublicProfilePick = Pick<
  ProfileRow,
  | 'id'
  | 'username'
  | 'display_name'
  | 'avatar_url'
  | 'bio'
  | 'equipped_frame_id'
  | 'equipped_title_id'
  | 'equipped_preset_avatar_id'
>;

type GamificationAchievementsPick = Pick<
  GamificationStateRow,
  'user_id' | 'unlocked_achievements'
>;

function mapProfileRows(
  rows: Partial<PublicProfilePick>[]
): UserSearchResult[] {
  return rows
    .filter(
      (
        row
      ): row is Partial<PublicProfilePick> & {
        id: string;
        username: string;
        display_name: string;
      } => Boolean(row.id && row.username && row.display_name)
    )
    .map<UserSearchResult>((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url ?? null,
      bio: row.bio ?? null,
      equippedFrameId: row.equipped_frame_id ?? null,
      equippedTitleId: row.equipped_title_id ?? null,
      equippedPresetAvatarId: row.equipped_preset_avatar_id ?? null,
    }));
}

async function fetchCommunityActivity(
  excludeUserIds: Set<string>
): Promise<FriendPublicActivityInput[]> {
  if (!supabase) return [];

  const colSelectQuery = supabase.from('collections').select('*');
  if (typeof (colSelectQuery as { eq?: unknown }).eq !== 'function') {
    return [];
  }

  const colEqQuery = colSelectQuery.eq('is_public', true);
  const { data: communityColsData, error: communityColsError } =
    typeof (colEqQuery as { order?: unknown }).order === 'function'
      ? await colEqQuery
          .order('updated_at', { ascending: false })
          .limit(COMMUNITY_COLLECTIONS_LIMIT)
      : await colEqQuery;

  if (communityColsError) {
    return [];
  }

  const rawCommunityCollections = (
    (communityColsData as CollectionRow[] | null) ?? []
  ).filter((col) => col.is_public !== false && !excludeUserIds.has(col.user_id));

  if (rawCommunityCollections.length === 0) {
    return [];
  }

  const communityUserIds = Array.from(
    new Set(rawCommunityCollections.map((col) => col.user_id))
  );

  const profileInQuery = supabase
    .from('profiles')
    .select(
      'id, username, display_name, avatar_url, bio, equipped_frame_id, equipped_title_id, equipped_preset_avatar_id'
    )
    .in('id', communityUserIds);

  const profileResult =
    typeof (profileInQuery as { eq?: unknown }).eq === 'function'
      ? await profileInQuery.eq('is_public', true)
      : await profileInQuery;

  let profileRows =
    (profileResult.data as Partial<PublicProfilePick>[] | null) ?? [];

  if (profileResult.error) {
    const fallbackIn = supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, bio')
      .in('id', communityUserIds);
    const fallbackRes =
      typeof (fallbackIn as { eq?: unknown }).eq === 'function'
        ? await fallbackIn.eq('is_public', true)
        : await fallbackIn;
    if (fallbackRes.error) {
      return [];
    }
    profileRows =
      (fallbackRes.data as Partial<PublicProfilePick>[] | null) ?? [];
  }

  const communityProfiles = mapProfileRows(profileRows);
  if (communityProfiles.length === 0) {
    return [];
  }

  const communityProfileIds = new Set(communityProfiles.map((p) => p.id));
  const verifiedCollections = rawCommunityCollections.filter((col) =>
    communityProfileIds.has(col.user_id)
  );
  const verifiedCollectionIds = verifiedCollections.map((col) => col.id);

  if (verifiedCollectionIds.length === 0) {
    return [];
  }

  const itemsInQuery = supabase
    .from('items')
    .select('*')
    .in('collection_id', verifiedCollectionIds);

  const [itemsRes, gamRes] = await Promise.all([
    typeof (itemsInQuery as { order?: unknown }).order === 'function'
      ? itemsInQuery
          .order('created_at', { ascending: false })
          .limit(COMMUNITY_ITEMS_LIMIT)
      : itemsInQuery,
    supabase
      .from('gamification_state')
      .select('user_id, unlocked_achievements')
      .in('user_id', Array.from(communityProfileIds)),
  ]);

  if (itemsRes.error) {
    return [];
  }

  const gamByUser = new Map<string, UnlockedAchievement[]>();
  for (const gamRow of (gamRes.data as GamificationAchievementsPick[] | null) ??
    []) {
    gamByUser.set(
      gamRow.user_id,
      Array.isArray(gamRow.unlocked_achievements)
        ? gamRow.unlocked_achievements
        : []
    );
  }

  const colsByUser = new Map<
    string,
    ReturnType<typeof mapCollectionRowToCollection>[]
  >();
  for (const colRow of verifiedCollections) {
    const list = colsByUser.get(colRow.user_id) ?? [];
    list.push(mapCollectionRowToCollection(colRow));
    colsByUser.set(colRow.user_id, list);
  }

  const itemsByUser = new Map<
    string,
    ReturnType<typeof mapItemRowToItem>[]
  >();
  for (const itemRow of (itemsRes.data as ItemRow[] | null) ?? []) {
    const list = itemsByUser.get(itemRow.user_id) ?? [];
    list.push(mapItemRowToItem(itemRow));
    itemsByUser.set(itemRow.user_id, list);
  }

  return communityProfiles.map((profile) => ({
    profile,
    audience: 'community' as const,
    collections: colsByUser.get(profile.id) ?? [],
    items: itemsByUser.get(profile.id) ?? [],
    unlockedAchievements: gamByUser.get(profile.id) ?? [],
  }));
}

/**
 * Hook que construye y mantiene actualizado el feed social con prioridad tipo Instagram:
 * 1) Bloque prioritario: tú y tus amigos aceptados.
 * 2) Bloque Descubrir: usuarios públicos de la comunidad.
 */
export function useSocialFeed(): UseSocialFeedReturn {
  const user = useSyncStore((state) => state.user);
  const friendships = useSocialStore((state) => state.friendships);
  const feedEvents = useSocialStore((state) => state.feedEvents);
  const error = useSocialStore((state) => state.feedError);
  const isLoading = useSocialStore((state) => state.isLoadingFeed);
  const isRefreshing = useSocialStore((state) => state.isRefreshingFeed);

  const isFetchingRef = useRef(false);
  const lastFocusRefreshRef = useRef(0);

  const acceptedFriendIds = getAcceptedFriendIds(friendships, user?.id ?? '');
  const participantIdsKey = user
    ? Array.from(new Set([user.id, ...acceptedFriendIds]))
        .sort()
        .join(',')
    : '';

  const loadFeed = useCallback(
    async (
      friendIds: string[],
      currentUserId: string,
      options?: { silent?: boolean }
    ) => {
      const store = useSocialStore.getState();

      if (!isSupabaseConfigured || !supabase || friendIds.length === 0) {
        store.setFeedEvents([]);
        store.setFeedError(null);
        return;
      }

      if (isFetchingRef.current) {
        return;
      }

      isFetchingRef.current = true;
      const silent = Boolean(options?.silent);
      if (silent) {
        store.setIsRefreshingFeed(true);
      } else {
        store.setIsLoadingFeed(true);
      }
      store.setFeedError(null);

      try {
        // 1. Consultar bloque prioritario (tú y amigos aceptados) + comunidad pública en paralelo
        const [
          profilesResWithCosmetics,
          collectionsRes,
          gamRes,
          communityActivity,
        ] = await Promise.all([
          supabase
            .from('profiles')
            .select(
              'id, username, display_name, avatar_url, bio, equipped_frame_id, equipped_title_id, equipped_preset_avatar_id'
            )
            .in('id', friendIds),
          supabase
            .from('collections')
            .select('*')
            .in('user_id', friendIds)
            .eq('is_public', true),
          supabase
            .from('gamification_state')
            .select('user_id, unlocked_achievements')
            .in('user_id', friendIds),
          fetchCommunityActivity(new Set(friendIds)),
        ]);

        let profileRows: Partial<PublicProfilePick>[] =
          (profilesResWithCosmetics.data as PublicProfilePick[] | null) ?? [];
        let profilesError = profilesResWithCosmetics.error;

        if (profilesError) {
          const fallbackRes = await supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url, bio')
            .in('id', friendIds);
          profilesError = fallbackRes.error;
          profileRows =
            (fallbackRes.data as Partial<PublicProfilePick>[] | null) ?? [];
        }

        if (profilesError) throw profilesError;
        if (collectionsRes.error) throw collectionsRes.error;
        if (gamRes.error) throw gamRes.error;

        const publicProfiles = mapProfileRows(profileRows);

        if (publicProfiles.length === 0 && communityActivity.length === 0) {
          store.setFeedEvents([]);
          return;
        }

        const publicProfileIdSet = new Set(publicProfiles.map((p) => p.id));

        const publicCollectionRows = (
          (collectionsRes.data as CollectionRow[] | null) ?? []
        ).filter(
          (col) => col.is_public !== false && publicProfileIdSet.has(col.user_id)
        );

        const publicCollectionIds = publicCollectionRows.map((col) => col.id);

        // 2. Consultar únicamente ítems pertenecientes a colecciones públicas
        let publicItemRows: ItemRow[] = [];
        if (publicCollectionIds.length > 0) {
          const itemsRes = await supabase
            .from('items')
            .select('*')
            .in('collection_id', publicCollectionIds);

          if (itemsRes.error) throw itemsRes.error;
          publicItemRows = (itemsRes.data as ItemRow[] | null) ?? [];
        }

        // 3. Agrupar datos por usuario para buildSocialFeed
        const gamByUser = new Map<string, UnlockedAchievement[]>();
        for (const gamRow of (gamRes.data as GamificationAchievementsPick[] | null) ??
          []) {
          gamByUser.set(
            gamRow.user_id,
            Array.isArray(gamRow.unlocked_achievements)
              ? gamRow.unlocked_achievements
              : []
          );
        }

        const colsByUser = new Map<
          string,
          ReturnType<typeof mapCollectionRowToCollection>[]
        >();
        for (const colRow of publicCollectionRows) {
          const list = colsByUser.get(colRow.user_id) ?? [];
          list.push(mapCollectionRowToCollection(colRow));
          colsByUser.set(colRow.user_id, list);
        }

        const itemsByUser = new Map<
          string,
          ReturnType<typeof mapItemRowToItem>[]
        >();
        for (const itemRow of publicItemRows) {
          const list = itemsByUser.get(itemRow.user_id) ?? [];
          list.push(mapItemRowToItem(itemRow));
          itemsByUser.set(itemRow.user_id, list);
        }

        const friendsActivity: FriendPublicActivityInput[] = publicProfiles.map(
          (profile) => ({
            profile,
            audience: profile.id === currentUserId ? 'self' : 'friend',
            collections: colsByUser.get(profile.id) ?? [],
            items: itemsByUser.get(profile.id) ?? [],
            unlockedAchievements: gamByUser.get(profile.id) ?? [],
          })
        );

        const events = buildSocialFeed({
          friendsActivity,
          communityActivity,
          achievementCatalog: ACHIEVEMENTS,
          limit: SOCIAL_FEED_FETCH_LIMIT,
        });

        const latestStore = useSocialStore.getState();
        latestStore.setFeedEvents(events);
        latestStore.setLastFeedFetchedAt(Date.now());
      } catch (err: unknown) {
        console.error('Error al cargar el feed social:', err);
        const message =
          err instanceof Error
            ? err.message
            : typeof err === 'object' &&
                err !== null &&
                'message' in err &&
                typeof (err as { message: unknown }).message === 'string'
              ? (err as { message: string }).message
              : 'No se pudo cargar la actividad reciente de tus amigos.';
        useSocialStore.getState().setFeedError(message);
      } finally {
        isFetchingRef.current = false;
        const latestStore = useSocialStore.getState();
        latestStore.setIsLoadingFeed(false);
        latestStore.setIsRefreshingFeed(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!user || !isSupabaseConfigured || !supabase || !participantIdsKey) {
      useSocialStore.getState().setFeedEvents([]);
      return;
    }

    const ids = participantIdsKey.split(',').filter(Boolean);
    const hasExistingEvents = useSocialStore.getState().feedEvents.length > 0;
    void loadFeed(ids, user.id, { silent: hasExistingEvents });

    const triggerThrottledSilentRefresh = () => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      const now = Date.now();
      const lastFetched = useSocialStore.getState().lastFeedFetchedAt ?? 0;
      const elapsed =
        now - Math.max(lastFocusRefreshRef.current, lastFetched);
      if (elapsed < SOCIAL_FEED_FOCUS_THROTTLE_MS) {
        return;
      }
      lastFocusRefreshRef.current = now;
      void loadFeed(ids, user.id, { silent: true });
    };

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadFeed(ids, user.id, { silent: true });
      }
    }, SOCIAL_FEED_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerThrottledSilentRefresh();
      }
    };

    window.addEventListener('focus', triggerThrottledSilentRefresh);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', triggerThrottledSilentRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, participantIdsKey, loadFeed]);

  const refreshFeed = useCallback(async () => {
    const currentUser = useSyncStore.getState().user;
    if (!currentUser) {
      useSocialStore.getState().setFeedEvents([]);
      return;
    }
    const currentFriendships = useSocialStore.getState().friendships;
    const friendIds = getAcceptedFriendIds(
      currentFriendships,
      currentUser.id
    );
    const participantIds = Array.from(
      new Set([currentUser.id, ...friendIds])
    );
    const hasExistingEvents = useSocialStore.getState().feedEvents.length > 0;
    await loadFeed(participantIds, currentUser.id, { silent: hasExistingEvents });
  }, [loadFeed]);

  return {
    feedEvents,
    isLoading,
    isRefreshing,
    error,
    refreshFeed,
  };
}
