import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useSocialStore } from '../store/social.store';
import {
  getAcceptedFriendIds,
  getPendingReceivedRequests,
  getPendingSentRequests,
  mapFriendshipRowToFriendship,
} from '../core/friendships';
import type {
  Friendship,
  FriendshipRow,
  UserSearchResult,
} from '@/interfaces/social.interface';
import type { ProfileRow } from '@/interfaces/user.interface';

export interface SocialMutationResult {
  success: boolean;
  error?: string;
}

export interface UseFriendshipsReturn {
  friendships: Friendship[];
  friendProfiles: Record<string, UserSearchResult>;
  isLoading: boolean;
  pendingReceivedRequests: Friendship[];
  pendingSentRequests: Friendship[];
  acceptedFriendIds: string[];
  refreshFriendships: () => Promise<void>;
  searchUsers: (query: string) => Promise<UserSearchResult[]>;
  sendFriendRequest: (targetId: string) => Promise<SocialMutationResult>;
  acceptFriendRequest: (friendshipId: string) => Promise<SocialMutationResult>;
  removeFriendship: (friendshipId: string) => Promise<SocialMutationResult>;
}

/**
 * Control de carga única compartido a nivel de módulo para evitar peticiones
 * duplicadas cuando App.tsx y SocialPage.tsx montan useFriendships a la vez.
 */
const socialRuntime = {
  isFetching: false,
  loadedUserId: null as string | null,
  activeMounts: 0,
};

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

async function fetchFriendshipsFromSupabase(userId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    return;
  }

  if (socialRuntime.isFetching) {
    return;
  }

  socialRuntime.isFetching = true;
  const store = useSocialStore.getState();
  store.setIsLoadingFriendships(true);

  try {
    const { data: rows, error } = await supabase
      .from('friendships')
      .select('*')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

    if (error) {
      console.error('Error al cargar amistades:', error);
      return;
    }

    const mapped = ((rows as FriendshipRow[] | null) ?? []).map(
      mapFriendshipRowToFriendship
    );

    const counterpartIds = Array.from(
      new Set(
        mapped.map((f) =>
          f.requesterId === userId ? f.addresseeId : f.requesterId
        )
      )
    );

    const profileMap: Record<string, UserSearchResult> = {};

    if (counterpartIds.length > 0) {
      const { data: profileRows, error: profilesError } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio')
        .in('id', counterpartIds);

      if (profilesError) {
        console.error('Error al cargar perfiles de amigos:', profilesError);
      } else {
        for (const p of (profileRows as PublicProfilePick[] | null) ?? []) {
          profileMap[p.id] = mapProfileSummary(p);
        }
      }
    }

    const latest = useSocialStore.getState();
    latest.setFriendships(mapped);
    latest.setFriendProfiles(profileMap);
  } catch (err: unknown) {
    console.error('Error inesperado al consultar amistades:', err);
  } finally {
    socialRuntime.isFetching = false;
    useSocialStore.getState().setIsLoadingFriendships(false);
  }
}

/**
 * Hook de gestión de amistades, solicitudes pendientes y búsqueda de coleccionistas.
 */
export function useFriendships(): UseFriendshipsReturn {
  const user = useSyncStore((state) => state.user);
  const friendships = useSocialStore((state) => state.friendships);
  const friendProfiles = useSocialStore((state) => state.friendProfiles);
  const isLoading = useSocialStore((state) => state.isLoadingFriendships);

  useEffect(() => {
    socialRuntime.activeMounts += 1;
    return () => {
      socialRuntime.activeMounts = Math.max(0, socialRuntime.activeMounts - 1);
      if (socialRuntime.activeMounts === 0) {
        socialRuntime.loadedUserId = null;
        socialRuntime.isFetching = false;
      }
    };
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseConfigured || !supabase) {
      socialRuntime.loadedUserId = null;
      socialRuntime.isFetching = false;
      useSocialStore.getState().clearSocialState();
      return;
    }

    if (socialRuntime.loadedUserId === user.id || socialRuntime.isFetching) {
      return;
    }

    socialRuntime.loadedUserId = user.id;
    void fetchFriendshipsFromSupabase(user.id);
  }, [user]);

  const refreshFriendships = useCallback(async () => {
    const currentUser = useSyncStore.getState().user;
    if (!currentUser || !isSupabaseConfigured || !supabase) {
      return;
    }
    socialRuntime.loadedUserId = currentUser.id;
    await fetchFriendshipsFromSupabase(currentUser.id);
  }, []);

  const searchUsers = useCallback(
    async (query: string): Promise<UserSearchResult[]> => {
      const currentUser = useSyncStore.getState().user;
      if (!currentUser || !isSupabaseConfigured || !supabase) {
        return [];
      }

      const sanitized = query.trim().replace(/^@+/, '').replace(/[%_,()*]/g, '');
      if (!sanitized) {
        return [];
      }

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, bio')
          .eq('is_public', true)
          .neq('id', currentUser.id)
          .or(`username.ilike.%${sanitized}%,display_name.ilike.%${sanitized}%`)
          .limit(20);

        if (error) {
          console.error('Error al buscar usuarios:', error);
          toast.error('No se pudo completar la búsqueda de usuarios.');
          return [];
        }

        return ((data as PublicProfilePick[] | null) ?? []).map(
          mapProfileSummary
        );
      } catch (err: unknown) {
        console.error('Error inesperado en búsqueda de usuarios:', err);
        toast.error('Error de conexión al buscar usuarios.');
        return [];
      }
    },
    []
  );

  const sendFriendRequest = useCallback(
    async (targetId: string): Promise<SocialMutationResult> => {
      const currentUser = useSyncStore.getState().user;
      if (!currentUser || !isSupabaseConfigured || !supabase) {
        return {
          success: false,
          error: 'Debes iniciar sesión para enviar solicitudes de amistad.',
        };
      }

      if (!targetId || targetId === currentUser.id) {
        return {
          success: false,
          error: 'No puedes enviarte una solicitud de amistad a ti mismo.',
        };
      }

      try {
        const { data, error } = await supabase
          .from('friendships')
          .insert({
            requester_id: currentUser.id,
            addressee_id: targetId,
            status: 'pending',
          })
          .select('*')
          .single();

        if (error) {
          if (error.code === '23505') {
            await fetchFriendshipsFromSupabase(currentUser.id);
            const msg =
              'Ya existe una solicitud o amistad activa con este coleccionista.';
            toast.info(msg);
            return { success: false, error: msg };
          }
          const msg = error.message || 'No se pudo enviar la solicitud.';
          toast.error(msg);
          return { success: false, error: msg };
        }

        const created = mapFriendshipRowToFriendship(data as FriendshipRow);
        const store = useSocialStore.getState();
        store.upsertFriendship(created);

        if (!store.friendProfiles[targetId]) {
          const { data: targetProfile } = await supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url, bio')
            .eq('id', targetId)
            .maybeSingle();

          if (targetProfile) {
            store.mergeFriendProfiles([
              mapProfileSummary(targetProfile as PublicProfilePick),
            ]);
          }
        }

        toast.success('Solicitud de amistad enviada');
        return { success: true };
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error inesperado al enviar la solicitud.';
        toast.error(msg);
        return { success: false, error: msg };
      }
    },
    []
  );

  const acceptFriendRequest = useCallback(
    async (friendshipId: string): Promise<SocialMutationResult> => {
      const currentUser = useSyncStore.getState().user;
      if (!currentUser || !isSupabaseConfigured || !supabase) {
        return { success: false, error: 'No hay sesión activa.' };
      }

      try {
        const { data, error } = await supabase
          .from('friendships')
          .update({
            status: 'accepted',
            updated_at: new Date().toISOString(),
          })
          .eq('id', friendshipId)
          .eq('addressee_id', currentUser.id)
          .select('*')
          .single();

        if (error) {
          const msg = error.message || 'No se pudo aceptar la solicitud.';
          toast.error(msg);
          return { success: false, error: msg };
        }

        const updated = mapFriendshipRowToFriendship(data as FriendshipRow);
        useSocialStore.getState().upsertFriendship(updated);
        toast.success('Solicitud de amistad aceptada');
        return { success: true };
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error inesperado al aceptar la solicitud.';
        toast.error(msg);
        return { success: false, error: msg };
      }
    },
    []
  );

  const removeFriendship = useCallback(
    async (friendshipId: string): Promise<SocialMutationResult> => {
      const currentUser = useSyncStore.getState().user;
      if (!currentUser || !isSupabaseConfigured || !supabase) {
        return { success: false, error: 'No hay sesión activa.' };
      }

      try {
        const { error } = await supabase
          .from('friendships')
          .delete()
          .eq('id', friendshipId);

        if (error) {
          const msg = error.message || 'No se pudo eliminar la relación.';
          toast.error(msg);
          return { success: false, error: msg };
        }

        useSocialStore.getState().removeFriendshipById(friendshipId);
        toast.success('Relación eliminada');
        return { success: true };
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error inesperado al eliminar la relación.';
        toast.error(msg);
        return { success: false, error: msg };
      }
    },
    []
  );

  const currentUserId = user?.id ?? '';
  const pendingReceivedRequests = getPendingReceivedRequests(
    friendships,
    currentUserId
  );
  const pendingSentRequests = getPendingSentRequests(friendships, currentUserId);
  const acceptedFriendIds = getAcceptedFriendIds(friendships, currentUserId);

  return {
    friendships,
    friendProfiles,
    isLoading,
    pendingReceivedRequests,
    pendingSentRequests,
    acceptedFriendIds,
    refreshFriendships,
    searchUsers,
    sendFriendRequest,
    acceptFriendRequest,
    removeFriendship,
  };
}
