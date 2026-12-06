import type { User } from '@supabase/supabase-js';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import {
  DEFAULT_SAVED_VISUAL_CONFIG,
  useSavedItemsStore,
} from '@/stores/savedItems.store';
import {
  fetchSavedStateFromCloud,
  pushSavedStateToCloud,
  reconcileSavedConfig,
  reconcileSavedItems,
} from '../core/savedItemsSync';
import {
  mapCollectionRowToCollection,
  mapCollectionToRow,
  mapItemRowToItem,
  mapItemToRow,
  mapGamificationRowToState,
  mapGamificationStateToRow,
} from '../core/mappers';
import {
  reconcileEntitiesLWW,
  reconcileGamification,
} from '../core/reconciliation';
import {
  clearPendingCosmeticsPush,
  extractEquippedCosmeticsFromSource,
  hasPendingCosmeticsPush,
  mergeCloudCosmeticsSources,
  persistEquippedRewardsToCloud,
} from '../core/cosmeticsSync';
import { useProfileStore } from '@/features/users/store/profile.store';
import { DEFAULT_EQUIPPED_REWARDS } from '@/features/gamification/core/rewards';
import type {
  PersistedGamificationData,
  SyncStatus,
} from '@/interfaces/sync.interface';
import { LAST_SYNCED_USER_STORAGE_KEY } from '@/lib/authAwareStorage';

export { LAST_SYNCED_USER_STORAGE_KEY };

const UPSERT_CHUNK_SIZE = 200;
const DELETE_CHUNK_SIZE = 100;
const RECENT_DELETION_TTL_MS = 30_000;
const MAX_AUTO_RETRIES = 3;

export interface UseSyncEngineReturn {
  syncNow: () => Promise<void>;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function deduplicateById<T extends { id: string }>(entities: T[]): T[] {
  const seen = new Map<string, T>();
  for (const entity of entities) {
    seen.set(entity.id, entity);
  }
  return Array.from(seen.values());
}

function getLastSyncedUserId(): string | null {
  try {
    return localStorage.getItem(LAST_SYNCED_USER_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setLastSyncedUserId(userId: string): void {
  try {
    localStorage.setItem(LAST_SYNCED_USER_STORAGE_KEY, userId);
  } catch {
    // Ignorar errores de acceso a localStorage en entornos restringidos
  }
}

export function clearLastSyncedUserId(): void {
  try {
    localStorage.removeItem(LAST_SYNCED_USER_STORAGE_KEY);
  } catch {
    // Ignorar errores de acceso a localStorage en entornos restringidos
  }
}

/**
 * Limpia los stores locales de catálogo y gamificación sin disparar
 * el listener de sincronización automática.
 */
export function clearLocalUserData(): void {
  syncRuntime.isHydrating = true;
  syncRuntime.recentDeletedCols.clear();
  syncRuntime.recentDeletedItems.clear();
  try {
    useCollectionsStore.getState().hydrateCollections([]);
    useItemsStore.getState().hydrateItems([]);
    useGamificationStore.getState().resetGamification();
    useSavedItemsStore.getState().clearSavedItems();
    useSyncStore.getState().clearPendingDeletions();
    useCollectionsStore.persist.clearStorage();
    useItemsStore.persist.clearStorage();
    useGamificationStore.persist.clearStorage();
    useSavedItemsStore.persist.clearStorage();
  } finally {
    if (syncRuntime.hydratingTimer) {
      clearTimeout(syncRuntime.hydratingTimer);
    }
    syncRuntime.hydratingTimer = setTimeout(() => {
      syncRuntime.isHydrating = false;
      syncRuntime.hydratingTimer = null;
    }, 100);
  }
}

/**
 * Estado de coordinación compartido (singleton) para evitar bucles cuando
 * varios componentes montan useSyncEngine() simultáneamente (p. ej. App y AccountMenu).
 */
const syncRuntime = {
  isSyncing: false,
  isHydrating: false,
  hasPendingChanges: false,
  hasUrgentPendingChanges: false,
  retryCount: 0,
  debounceTimer: null as ReturnType<typeof setTimeout> | null,
  realtimeTimer: null as ReturnType<typeof setTimeout> | null,
  retryTimer: null as ReturnType<typeof setTimeout> | null,
  hydratingTimer: null as ReturnType<typeof setTimeout> | null,
  lastAutoSyncedUserId: null as string | null,
  activeMounts: 0,
  recentDeletedCols: new Map<string, number>(),
  recentDeletedItems: new Map<string, number>(),
};

function clearDebounceTimer() {
  if (syncRuntime.debounceTimer) {
    clearTimeout(syncRuntime.debounceTimer);
    syncRuntime.debounceTimer = null;
  }
}

function clearRealtimeTimer() {
  if (syncRuntime.realtimeTimer) {
    clearTimeout(syncRuntime.realtimeTimer);
    syncRuntime.realtimeTimer = null;
  }
}

function clearRetryTimer() {
  if (syncRuntime.retryTimer) {
    clearTimeout(syncRuntime.retryTimer);
    syncRuntime.retryTimer = null;
  }
}

function markRecentlyDeleted(collectionIds: string[], itemIds: string[]): void {
  const expiresAt = Date.now() + RECENT_DELETION_TTL_MS;
  for (const id of collectionIds) {
    syncRuntime.recentDeletedCols.set(id, expiresAt);
  }
  for (const id of itemIds) {
    syncRuntime.recentDeletedItems.set(id, expiresAt);
  }
}

function getActiveTombstoneSets(): {
  deletedColSet: Set<string>;
  deletedItemSet: Set<string>;
} {
  const now = Date.now();
  const pending = useSyncStore.getState().pendingDeletionIds;
  const deletedColSet = new Set(pending.collectionIds);
  const deletedItemSet = new Set(pending.itemIds);

  for (const [id, expiresAt] of syncRuntime.recentDeletedCols.entries()) {
    if (expiresAt > now) {
      deletedColSet.add(id);
    } else {
      syncRuntime.recentDeletedCols.delete(id);
    }
  }

  for (const [id, expiresAt] of syncRuntime.recentDeletedItems.entries()) {
    if (expiresAt > now) {
      deletedItemSet.add(id);
    } else {
      syncRuntime.recentDeletedItems.delete(id);
    }
  }

  return { deletedColSet, deletedItemSet };
}

function resetRuntimeFlags() {
  syncRuntime.isSyncing = false;
  syncRuntime.isHydrating = false;
  syncRuntime.hasPendingChanges = false;
  syncRuntime.hasUrgentPendingChanges = false;
  syncRuntime.retryCount = 0;
  syncRuntime.lastAutoSyncedUserId = null;
  syncRuntime.recentDeletedCols.clear();
  syncRuntime.recentDeletedItems.clear();
  clearDebounceTimer();
  clearRealtimeTimer();
  clearRetryTimer();
  if (syncRuntime.hydratingTimer) {
    clearTimeout(syncRuntime.hydratingTimer);
    syncRuntime.hydratingTimer = null;
  }
}

function extractSyncErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (
    typeof err === 'object' &&
    err !== null &&
    'message' in err &&
    typeof (err as { message: unknown }).message === 'string'
  ) {
    return (err as { message: string }).message;
  }
  return 'Error inesperado durante la sincronización.';
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  if (code === '42501') {
    return true;
  }
  const message = extractSyncErrorMessage(err);
  return /permission denied|insufficient_privilege|row-level security/i.test(
    message
  );
}

function isEmailUnconfirmedUser(user: User): boolean {
  if (user.email_confirmed_at === null) {
    return true;
  }
  const provider =
    typeof user.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : undefined;
  return provider === 'email' && !user.email_confirmed_at;
}

/**
 * Ejecuta un ciclo completo de sincronización bidireccional con Supabase.
 */
async function executeSyncNow(): Promise<void> {
  const store = useSyncStore.getState();
  const currentUser = store.user;

  if (!isSupabaseConfigured || !supabase || !currentUser) {
    return;
  }

  // Si el usuario aún no ha confirmado su email tras el registro manual,
  // guardar en local silenciosamente sin provocar errores RLS ni toasts de permiso denegado.
  if (isEmailUnconfirmedUser(currentUser)) {
    store.setSyncError(null);
    store.setSyncStatus('local');
    return;
  }

  if (syncRuntime.isSyncing) {
    syncRuntime.hasPendingChanges = true;
    return;
  }

  syncRuntime.isSyncing = true;
  store.setSyncError(null);
  store.setSyncStatus('syncing');

  let hadError = false;

  try {
    // 0. Aislar datos locales si el usuario autenticado cambió respecto al último sincronizado
    const lastSyncedUserId = getLastSyncedUserId();
    if (lastSyncedUserId && lastSyncedUserId !== currentUser.id) {
      clearLocalUserData();
    }

    // 1. Procesar eliminaciones pendientes en lotes atómicos antes de descargar nada
    const initialPending = useSyncStore.getState().pendingDeletionIds;
    const collectionIds = [...initialPending.collectionIds];
    const itemIds = [...initialPending.itemIds];

    if (collectionIds.length > 0 || itemIds.length > 0) {
      markRecentlyDeleted(collectionIds, itemIds);
    }

    if (collectionIds.length > 0) {
      // Borrado en cascada masivo en servidor por collection_id (evita cientos de IDs en URL)
      for (const chunk of chunkArray(collectionIds, DELETE_CHUNK_SIZE)) {
        const { error: delColItemsError } = await supabase
          .from('items')
          .delete()
          .in('collection_id', chunk)
          .eq('user_id', currentUser.id);

        if (delColItemsError) throw delColItemsError;
      }

      for (const chunk of chunkArray(collectionIds, DELETE_CHUNK_SIZE)) {
        const { error: delColError } = await supabase
          .from('collections')
          .delete()
          .in('id', chunk)
          .eq('user_id', currentUser.id);

        if (delColError) throw delColError;
      }
    }

    if (itemIds.length > 0) {
      for (const chunk of chunkArray(itemIds, DELETE_CHUNK_SIZE)) {
        const { error: delItemError } = await supabase
          .from('items')
          .delete()
          .in('id', chunk)
          .eq('user_id', currentUser.id);

        if (delItemError) throw delItemError;
      }
    }

    useSyncStore.getState().clearSyncedDeletions(collectionIds, itemIds);

    // 2. Descargar estado remoto de Supabase en paralelo (incluyendo cosméticos del perfil/auth)
    const [colRes, itemRes, gamRes, profileCosmeticsRes, authUserRes] =
      await Promise.all([
        supabase.from('collections').select('*').eq('user_id', currentUser.id),
        supabase.from('items').select('*').eq('user_id', currentUser.id),
        supabase
          .from('gamification_state')
          .select('*')
          .eq('user_id', currentUser.id)
          .maybeSingle(),
        Promise.resolve(
          supabase
            .from('profiles')
            .select('*')
            .eq('id', currentUser.id)
            .maybeSingle()
        ).catch(() => ({ data: null, error: null })),
        typeof supabase.auth?.getUser === 'function'
          ? supabase.auth.getUser().catch(() => ({ data: { user: null } }))
          : Promise.resolve({ data: { user: null } }),
      ]);

    if (colRes.error) throw colRes.error;
    if (itemRes.error) throw itemRes.error;
    let gamificationPermissionBlocked = false;
    if (gamRes.error) {
      if (isPermissionDeniedError(gamRes.error)) {
        gamificationPermissionBlocked = true;
        console.warn(
          'Permiso transitorio en gamification_state durante lectura inicial; usando estado local:',
          gamRes.error
        );
      } else {
        throw gamRes.error;
      }
    }

    const remoteProfileCosmetics =
      !profileCosmeticsRes.error &&
      profileCosmeticsRes.data &&
      typeof profileCosmeticsRes.data === 'object'
        ? extractEquippedCosmeticsFromSource(
            profileCosmeticsRes.data as Record<string, unknown>
          )
        : {};
    const authMetadata =
      (authUserRes.data?.user?.user_metadata as Record<string, unknown> | undefined) ??
      (currentUser.user_metadata as Record<string, unknown> | undefined);
    const remoteGamBase = gamRes.data
      ? mapGamificationRowToState(gamRes.data)
      : null;

    const gamCosmeticsSource: Record<string, unknown> | null = remoteGamBase
      ? {
          ...(remoteGamBase.equippedFrameId !== undefined
            ? { equipped_frame_id: remoteGamBase.equippedFrameId }
            : {}),
          ...(remoteGamBase.equippedTitleId !== undefined
            ? { equipped_title_id: remoteGamBase.equippedTitleId }
            : {}),
          ...(remoteGamBase.equippedPresetAvatarId !== undefined
            ? { equipped_preset_avatar_id: remoteGamBase.equippedPresetAvatarId }
            : {}),
        }
      : null;

    const mergedProfileAndGam = mergeCloudCosmeticsSources(
      {
        ...(remoteProfileCosmetics.equippedFrameId !== undefined
          ? { equipped_frame_id: remoteProfileCosmetics.equippedFrameId }
          : {}),
        ...(remoteProfileCosmetics.equippedTitleId !== undefined
          ? { equipped_title_id: remoteProfileCosmetics.equippedTitleId }
          : {}),
        ...(remoteProfileCosmetics.equippedPresetAvatarId !== undefined
          ? { equipped_preset_avatar_id: remoteProfileCosmetics.equippedPresetAvatarId }
          : {}),
      },
      gamCosmeticsSource
    );

    const cloudCosmetics = mergeCloudCosmeticsSources(
      {
        ...(mergedProfileAndGam.equippedFrameId !== undefined
          ? { equipped_frame_id: mergedProfileAndGam.equippedFrameId }
          : {}),
        ...(mergedProfileAndGam.equippedTitleId !== undefined
          ? { equipped_title_id: mergedProfileAndGam.equippedTitleId }
          : {}),
        ...(mergedProfileAndGam.equippedPresetAvatarId !== undefined
          ? { equipped_preset_avatar_id: mergedProfileAndGam.equippedPresetAvatarId }
          : {}),
      },
      authMetadata
    );

    // 3. Mapear datos remotos y filtrar tombstones (incluidos borrados ocurridos en paralelo)
    const { deletedColSet, deletedItemSet } = getActiveTombstoneSets();

    const remoteCols = deduplicateById(
      (colRes.data ?? []).map(mapCollectionRowToCollection)
    ).filter((col) => !deletedColSet.has(col.id));

    const remoteItems = deduplicateById(
      (itemRes.data ?? []).map(mapItemRowToItem)
    ).filter(
      (item) =>
        !deletedColSet.has(item.collectionId) && !deletedItemSet.has(item.id)
    );

    // 4. Leer estado local actual y aplicar el mismo escudo anti-resurrección
    const localCols = deduplicateById(
      useCollectionsStore.getState().collections
    ).filter((col) => !deletedColSet.has(col.id));
    const localItems = deduplicateById(useItemsStore.getState().items).filter(
      (item) =>
        !deletedColSet.has(item.collectionId) && !deletedItemSet.has(item.id)
    );
    const currentGam = useGamificationStore.getState();
    const hasCloudCosmetics =
      cloudCosmetics.equippedFrameId !== undefined ||
      cloudCosmetics.equippedTitleId !== undefined ||
      cloudCosmetics.equippedPresetAvatarId !== undefined;
    const hasLocalCustomCosmetics =
      currentGam.equippedFrameId !== DEFAULT_EQUIPPED_REWARDS.frameId ||
      currentGam.equippedTitleId !== DEFAULT_EQUIPPED_REWARDS.titleId ||
      currentGam.equippedPresetAvatarId !== DEFAULT_EQUIPPED_REWARDS.presetAvatarId;

    const hasLocalPendingCosmetics = hasPendingCosmeticsPush();

    const localGam: PersistedGamificationData = {
      totalXp: currentGam.totalXp,
      streak: currentGam.streak,
      unlockedAchievements: currentGam.unlockedAchievements,
      claimedChallengeIds: currentGam.claimedChallengeIds,
      rewardedCollectionIds: currentGam.rewardedCollectionIds,
      xpHistory: currentGam.xpHistory,
      ...(hasLocalPendingCosmetics || !hasCloudCosmetics
        ? {
            equippedFrameId: currentGam.equippedFrameId,
            equippedTitleId: currentGam.equippedTitleId,
            equippedPresetAvatarId: currentGam.equippedPresetAvatarId,
          }
        : {}),
    };

    const remoteGam: PersistedGamificationData | null =
      remoteGamBase || hasCloudCosmetics
        ? {
            totalXp: remoteGamBase?.totalXp ?? 0,
            streak: remoteGamBase?.streak ?? {
              currentStreak: 0,
              longestStreak: 0,
              lastActivityDate: null,
              isActiveToday: false,
            },
            unlockedAchievements: remoteGamBase?.unlockedAchievements ?? [],
            claimedChallengeIds: remoteGamBase?.claimedChallengeIds ?? [],
            rewardedCollectionIds: remoteGamBase?.rewardedCollectionIds ?? [],
            xpHistory: remoteGamBase?.xpHistory ?? [],
            ...cloudCosmetics,
          }
        : null;

    // 5. Conciliar deterministamente mediante LWW y unión idempotente sin duplicados
    const reconciledCols = deduplicateById(
      reconcileEntitiesLWW(localCols, remoteCols)
    ).filter((col) => !deletedColSet.has(col.id));
    const reconciledItems = deduplicateById(
      reconcileEntitiesLWW(localItems, remoteItems)
    ).filter(
      (item) =>
        !deletedColSet.has(item.collectionId) && !deletedItemSet.has(item.id)
    );
    const reconciledGam = remoteGam
      ? reconcileGamification(localGam, remoteGam)
      : localGam;

    if (hasLocalPendingCosmetics || (!hasCloudCosmetics && hasLocalCustomCosmetics)) {
      await persistEquippedRewardsToCloud({
        equippedFrameId: currentGam.equippedFrameId,
        equippedTitleId: currentGam.equippedTitleId,
        equippedPresetAvatarId: currentGam.equippedPresetAvatarId,
      });
      clearPendingCosmeticsPush();
    } else if (hasCloudCosmetics) {
      useProfileStore.getState().updateProfile({
        ...(reconciledGam.equippedFrameId !== undefined
          ? { equippedFrameId: reconciledGam.equippedFrameId }
          : {}),
        ...(reconciledGam.equippedTitleId !== undefined
          ? { equippedTitleId: reconciledGam.equippedTitleId }
          : {}),
        ...(reconciledGam.equippedPresetAvatarId !== undefined
          ? { equippedPresetAvatarId: reconciledGam.equippedPresetAvatarId }
          : {}),
      });
    }

    // 6. Hidratar stores locales sin disparar el listener de mutaciones
    syncRuntime.isHydrating = true;
    try {
      useCollectionsStore.getState().hydrateCollections(reconciledCols);
      useItemsStore.getState().hydrateItems(reconciledItems);
      useGamificationStore.getState().hydrateGamification(reconciledGam);

      // Conciliar y sincronizar colección Guardados (Supabase + user_metadata)
      const localSavedStore = useSavedItemsStore.getState();
      const hasLocalSavedActivity =
        localSavedStore.savedItems.length > 0 ||
        localSavedStore.deletedSavedIds.length > 0 ||
        localSavedStore.visualConfig.updatedAt !==
          DEFAULT_SAVED_VISUAL_CONFIG.updatedAt;
      const hasCloudSavedMeta = Boolean(authMetadata?.hoardex_saved_state);

      if (hasLocalSavedActivity || hasCloudSavedMeta) {
        const remoteSaved = await fetchSavedStateFromCloud(
          currentUser.id,
          authMetadata
        );
        const reconciledSaved = reconcileSavedItems(
          localSavedStore.savedItems,
          remoteSaved?.items ?? [],
          localSavedStore.deletedSavedIds
        );
        const reconciledSavedConfig = reconcileSavedConfig(
          localSavedStore.visualConfig,
          remoteSaved?.config
        );

        localSavedStore.hydrateSavedState({
          savedItems: reconciledSaved,
          visualConfig: reconciledSavedConfig,
        });

        const clearedSavedDeletes = await pushSavedStateToCloud({
          userId: currentUser.id,
          items: reconciledSaved,
          config: reconciledSavedConfig,
          deletedIds: localSavedStore.deletedSavedIds,
        });
        if (clearedSavedDeletes.length > 0) {
          localSavedStore.clearDeletedSavedIds(clearedSavedDeletes);
        }
      }
    } finally {
      if (syncRuntime.hydratingTimer) {
        clearTimeout(syncRuntime.hydratingTimer);
      }
      syncRuntime.hydratingTimer = setTimeout(() => {
        syncRuntime.isHydrating = false;
        syncRuntime.hydratingTimer = null;
      }, 100);
    }

    // 7. Subir datos consolidados a Supabase en lotes acotados (upsert)
    const now = new Date().toISOString();

    if (reconciledCols.length > 0) {
      const colRows = reconciledCols.map((col) =>
        mapCollectionToRow(col, currentUser.id, now)
      );
      for (const chunk of chunkArray(colRows, UPSERT_CHUNK_SIZE)) {
        const { error: upsertColError } = await supabase
          .from('collections')
          .upsert(chunk);
        if (upsertColError) {
          console.error(
            'Error al sincronizar colecciones con Supabase:',
            upsertColError
          );
          const errCode =
            typeof upsertColError === 'object' &&
            upsertColError !== null &&
            'code' in upsertColError
              ? (upsertColError as { code?: unknown }).code
              : undefined;
          const errMsg = extractSyncErrorMessage(upsertColError);
          if (
            errCode === '42703' ||
            errCode === 'PGRST204' ||
            errMsg.includes('is_public')
          ) {
            toast.warning(
              'Falta la columna is_public en Supabase para sincronizar colecciones privadas.',
              {
                id: 'hoardex-missing-is-public',
                description:
                  'Tus colecciones privadas siguen protegidas en local. Ejecuta supabase/schema.sql para habilitar la sincronización de privacidad.',
              }
            );
            continue;
          }
          throw upsertColError;
        }
      }
    }

    if (reconciledItems.length > 0) {
      const itemRows = reconciledItems.map((item) =>
        mapItemToRow(item, currentUser.id, now)
      );
      for (const chunk of chunkArray(itemRows, UPSERT_CHUNK_SIZE)) {
        const { error: upsertItemError } = await supabase
          .from('items')
          .upsert(chunk);
        if (upsertItemError) {
          console.error(
            'Error al sincronizar ítems con Supabase:',
            upsertItemError
          );
          throw upsertItemError;
        }
      }
    }

    const gamRow = mapGamificationStateToRow(
      reconciledGam,
      currentUser.id,
      now
    );
    if (!gamificationPermissionBlocked) {
      const { error: upsertGamError } = await supabase
        .from('gamification_state')
        .upsert(gamRow);
      if (upsertGamError) {
        if (isPermissionDeniedError(upsertGamError)) {
          console.warn(
            'Permiso transitorio al guardar gamification_state en Supabase; progreso conservado en local:',
            upsertGamError
          );
        } else {
          throw upsertGamError;
        }
      }
    }

    // 8. Actualizar estado de sincronización y registrar el último usuario sincronizado
    clearRetryTimer();
    syncRuntime.retryCount = 0;
    setLastSyncedUserId(currentUser.id);
    const latestStore = useSyncStore.getState();
    latestStore.setLastSyncedAt(now);
    latestStore.setSyncError(null);
    latestStore.setSyncStatus('synced');
  } catch (err: unknown) {
    const message = extractSyncErrorMessage(err);
    const suppressPermissionError =
      isPermissionDeniedError(err) && !currentUser.email_confirmed_at;

    if (suppressPermissionError) {
      console.warn(
        'Sincronización en espera de confirmación de correo; cambios guardados en local:',
        err
      );
      const latestStore = useSyncStore.getState();
      latestStore.setSyncError(null);
      latestStore.setSyncStatus('local');
      return;
    }

    hadError = true;
    console.error('Error during synchronization:', err);
    const latestStore = useSyncStore.getState();
    latestStore.setSyncError(message);
    latestStore.setSyncStatus('error');
    toast.warning(`No se pudo sincronizar con la nube: ${message}`, {
      id: 'hoardex-sync-error',
      description:
        'Tus ítems siguen guardados en local. Pulsa «Sincronizar ahora» para reintentar.',
    });
    if (useSyncStore.getState().user) {
      syncRuntime.hasPendingChanges = true;
    }
  } finally {
    syncRuntime.isSyncing = false;

    if (hadError && useSyncStore.getState().user) {
      if (syncRuntime.retryCount < MAX_AUTO_RETRIES) {
        syncRuntime.retryCount += 1;
        const delayMs = 5000 * syncRuntime.retryCount;
        clearRetryTimer();
        syncRuntime.retryTimer = setTimeout(() => {
          void executeSyncNow();
        }, delayMs);
      }
    } else if (
      !hadError &&
      syncRuntime.hasPendingChanges &&
      useSyncStore.getState().user
    ) {
      // Reprogramar solo si llegaron mutaciones locales mientras sincronizaba
      const isUrgent = syncRuntime.hasUrgentPendingChanges;
      syncRuntime.hasPendingChanges = false;
      syncRuntime.hasUrgentPendingChanges = false;
      clearDebounceTimer();
      if (isUrgent) {
        void executeSyncNow();
      } else {
        syncRuntime.debounceTimer = setTimeout(() => {
          void executeSyncNow();
        }, 1500);
      }
    }
  }
}

export async function triggerManualSyncNow(): Promise<void> {
  syncRuntime.retryCount = 0;
  clearRetryTimer();
  await executeSyncNow();
}

/**
 * Dispara sincronización inmediata sin esperar al debounce de 1500 ms cuando
 * el usuario muta ítems dentro de una colección pública para reflejarlos rápido en Social.
 */
export function triggerPublicItemSyncNow(collectionId?: string): void {
  if (!isSupabaseConfigured || !supabase || syncRuntime.isHydrating) {
    return;
  }

  const user = useSyncStore.getState().user;
  if (!user) {
    return;
  }

  if (collectionId) {
    const targetCollection = useCollectionsStore
      .getState()
      .collections.find((c) => c.id === collectionId);
    if (targetCollection && targetCollection.isPublic === false) {
      return;
    }
  }

  if (syncRuntime.isSyncing) {
    syncRuntime.hasPendingChanges = true;
    syncRuntime.hasUrgentPendingChanges = true;
    return;
  }

  clearDebounceTimer();
  clearRetryTimer();
  syncRuntime.retryCount = 0;
  void executeSyncNow();
}
export function useSyncEngine(): UseSyncEngineReturn {
  const user = useSyncStore((state) => state.user);
  const syncStatus = useSyncStore((state) => state.syncStatus);
  const syncError = useSyncStore((state) => state.syncError);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);

  // Sincronización inicial automática al autenticarse o cambiar de usuario
  useEffect(() => {
    if (user && user.id !== syncRuntime.lastAutoSyncedUserId) {
      syncRuntime.lastAutoSyncedUserId = user.id;
      void executeSyncNow();
    } else if (!user) {
      resetRuntimeFlags();
    }
  }, [user]);

  // Suscripción con debounce (1500 ms) y eventos de foco/red (registrados una sola vez)
  useEffect(() => {
    syncRuntime.activeMounts += 1;

    if (syncRuntime.activeMounts > 1) {
      return () => {
        syncRuntime.activeMounts = Math.max(0, syncRuntime.activeMounts - 1);
      };
    }

    const triggerDebouncedSync = () => {
      if (syncRuntime.isHydrating || !useSyncStore.getState().user) {
        return;
      }

      if (syncRuntime.isSyncing) {
        syncRuntime.hasPendingChanges = true;
        return;
      }

      clearDebounceTimer();
      syncRuntime.debounceTimer = setTimeout(() => {
        void executeSyncNow();
      }, 1500);
    };

    const handleReFocus = () => {
      if (
        useSyncStore.getState().user &&
        !syncRuntime.isSyncing &&
        !syncRuntime.isHydrating &&
        isSupabaseConfigured &&
        supabase
      ) {
        void executeSyncNow();
      }
    };

    const unsubCols = useCollectionsStore.subscribe(triggerDebouncedSync);
    const unsubItems = useItemsStore.subscribe(triggerDebouncedSync);
    const unsubGam = useGamificationStore.subscribe(triggerDebouncedSync);
    const unsubSaved = useSavedItemsStore.subscribe(triggerDebouncedSync);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleReFocus();
      }
    };
    window.addEventListener('focus', handleReFocus);
    window.addEventListener('online', handleReFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      syncRuntime.activeMounts = Math.max(0, syncRuntime.activeMounts - 1);
      unsubCols();
      unsubItems();
      unsubGam();
      unsubSaved();
      window.removeEventListener('focus', handleReFocus);
      window.removeEventListener('online', handleReFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (syncRuntime.activeMounts === 0) {
        resetRuntimeFlags();
      }
    };
  }, []);

  // Suscripción Realtime por usuario para propagar cambios entre dispositivos sin esperar recarga
  const userId = user?.id;
  useEffect(() => {
    const client = supabase;
    if (
      !userId ||
      !isSupabaseConfigured ||
      !client ||
      typeof client.channel !== 'function'
    ) {
      return;
    }

    const scheduleRealtimeSync = () => {
      if (syncRuntime.isHydrating) return;
      if (syncRuntime.isSyncing) {
        syncRuntime.hasPendingChanges = true;
        return;
      }
      clearRealtimeTimer();
      syncRuntime.realtimeTimer = setTimeout(() => {
        void executeSyncNow();
      }, 400);
    };

    let channel: ReturnType<typeof client.channel> | null = null;

    try {
      if (
        typeof client.getChannels === 'function' &&
        typeof client.removeChannel === 'function'
      ) {
        const existingChannels = client.getChannels();
        for (const existing of existingChannels) {
          if (
            typeof existing?.topic === 'string' &&
            existing.topic.includes('hoardex-sync-')
          ) {
            void client.removeChannel(existing);
          }
        }
      }

      const channelName = `hoardex-sync-${userId}-${crypto.randomUUID()}`;
      channel = client
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'collections',
            filter: `user_id=eq.${userId}`,
          },
          scheduleRealtimeSync
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'items',
            filter: `user_id=eq.${userId}`,
          },
          scheduleRealtimeSync
        )
        .subscribe();
    } catch (err: unknown) {
      console.warn('No se pudo inicializar la suscripción Realtime:', err);
      channel = null;
    }

    return () => {
      clearRealtimeTimer();
      if (channel && typeof client.removeChannel === 'function') {
        try {
          void client.removeChannel(channel);
        } catch {
          // Ignorar errores al limpiar canales ya cerrados
        }
      }
    };
  }, [userId]);

  return {
    syncNow: triggerManualSyncNow,
    syncStatus,
    syncError,
    lastSyncedAt,
  };
}
