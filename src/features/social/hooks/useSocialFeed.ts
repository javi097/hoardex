import { useCallback, useEffect } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useSocialStore } from '../store/social.store';
import { getAcceptedFriendIds } from '../core/friendships';
import {
  buildSocialFeed,
  DEFAULT_SOCIAL_FEED_LIMIT,
  type FriendPublicActivityInput,
} from '../core/feed';
import {
  mapCollectionRowToCollection,
  mapItemRowToItem,
} from '@/features/sync/core/mappers';
import { ACHIEVEMENTS } from '@/features/gamification/core/achievements';
import type { SocialFeedEvent, UserSearchResult } from '@/interfaces/social.interface';
import type { ProfileRow } from '@/interfaces/user.interface';
import type {
  CollectionRow,
  GamificationStateRow,
  ItemRow,
} from '@/interfaces/sync.interface';
import type { UnlockedAchievement } from '@/interfaces/gamification.interface';

export interface UseSocialFeedReturn {
  feedEvents: SocialFeedEvent[];
  isLoading: boolean;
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

/**
 * Hook que construye y mantiene actualizado el feed social cronológico de amigos aceptados.
 * Consulta colecciones públicas primero y filtra ítems por collection_id público.
 */
export function useSocialFeed(): UseSocialFeedReturn {
  const user = useSyncStore((state) => state.user);
  const friendships = useSocialStore((state) => state.friendships);
  const feedEvents = useSocialStore((state) => state.feedEvents);
  const error = useSocialStore((state) => state.feedError);
  const isLoading = useSocialStore((state) => state.isLoadingFeed);

  const acceptedFriendIds = getAcceptedFriendIds(friendships, user?.id ?? '');
  const participantIdsKey = user
    ? Array.from(new Set([user.id, ...acceptedFriendIds]))
        .sort()
        .join(',')
    : '';

  const loadFeed = useCallback(async (friendIds: string[]) => {
    const store = useSocialStore.getState();

    if (!isSupabaseConfigured || !supabase || friendIds.length === 0) {
      store.setFeedEvents([]);
      store.setFeedError(null);
      return;
    }

    store.setIsLoadingFeed(true);
    store.setFeedError(null);

    try {
      // 1. Consultar perfiles de amigos aceptados (incluyendo cuentas privadas),
      // colecciones públicas (is_public = true) y logros públicos en paralelo
      const [profilesResWithCosmetics, collectionsRes, gamRes] = await Promise.all([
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
        profileRows = (fallbackRes.data as Partial<PublicProfilePick>[] | null) ?? [];
      }

      if (profilesError) throw profilesError;
      if (collectionsRes.error) throw collectionsRes.error;
      if (gamRes.error) throw gamRes.error;

      const publicProfiles = profileRows
        .filter(
          (row): row is Partial<PublicProfilePick> & { id: string; username: string; display_name: string } =>
            Boolean(row.id && row.username && row.display_name)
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

      if (publicProfiles.length === 0) {
        store.setFeedEvents([]);
        return;
      }

      const publicProfileIdSet = new Set(publicProfiles.map((p) => p.id));

      // Filtrar colecciones estrictamente públicas cuyo propietario sea participante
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

      const colsByUser = new Map<string, ReturnType<typeof mapCollectionRowToCollection>[]>();
      for (const colRow of publicCollectionRows) {
        const list = colsByUser.get(colRow.user_id) ?? [];
        list.push(mapCollectionRowToCollection(colRow));
        colsByUser.set(colRow.user_id, list);
      }

      const itemsByUser = new Map<string, ReturnType<typeof mapItemRowToItem>[]>();
      for (const itemRow of publicItemRows) {
        const list = itemsByUser.get(itemRow.user_id) ?? [];
        list.push(mapItemRowToItem(itemRow));
        itemsByUser.set(itemRow.user_id, list);
      }

      const friendsActivity: FriendPublicActivityInput[] = publicProfiles.map(
        (profile) => ({
          profile,
          collections: colsByUser.get(profile.id) ?? [],
          items: itemsByUser.get(profile.id) ?? [],
          unlockedAchievements: gamByUser.get(profile.id) ?? [],
        })
      );

      const events = buildSocialFeed({
        friendsActivity,
        achievementCatalog: ACHIEVEMENTS,
        limit: DEFAULT_SOCIAL_FEED_LIMIT,
      });

      useSocialStore.getState().setFeedEvents(events);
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
      useSocialStore.getState().setIsLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseConfigured || !supabase || !participantIdsKey) {
      useSocialStore.getState().setFeedEvents([]);
      return;
    }

    const ids = participantIdsKey.split(',').filter(Boolean);
    void loadFeed(ids);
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
    await loadFeed(participantIds);
  }, [loadFeed]);

  return {
    feedEvents,
    isLoading,
    error,
    refreshFeed,
  };
}
