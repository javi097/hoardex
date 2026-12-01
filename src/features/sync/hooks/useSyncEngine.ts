import { useEffect } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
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
import type {
  PersistedGamificationData,
  SyncStatus,
} from '@/interfaces/sync.interface';
import { LAST_SYNCED_USER_STORAGE_KEY } from '@/lib/authAwareStorage';

export { LAST_SYNCED_USER_STORAGE_KEY };

export interface UseSyncEngineReturn {
  syncNow: () => Promise<void>;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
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
  try {
    useCollectionsStore.getState().hydrateCollections([]);
    useItemsStore.getState().hydrateItems([]);
    useGamificationStore.getState().resetGamification();
    useSyncStore.getState().clearPendingDeletions();
    useCollectionsStore.persist.clearStorage();
    useItemsStore.persist.clearStorage();
    useGamificationStore.persist.clearStorage();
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
  debounceTimer: null as ReturnType<typeof setTimeout> | null,
  hydratingTimer: null as ReturnType<typeof setTimeout> | null,
  lastAutoSyncedUserId: null as string | null,
  activeMounts: 0,
};

function clearDebounceTimer() {
  if (syncRuntime.debounceTimer) {
    clearTimeout(syncRuntime.debounceTimer);
    syncRuntime.debounceTimer = null;
  }
}

function resetRuntimeFlags() {
  syncRuntime.isSyncing = false;
  syncRuntime.isHydrating = false;
  syncRuntime.hasPendingChanges = false;
  syncRuntime.lastAutoSyncedUserId = null;
  clearDebounceTimer();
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

/**
 * Ejecuta un ciclo completo de sincronización bidireccional con Supabase.
 */
async function executeSyncNow(): Promise<void> {
  const store = useSyncStore.getState();
  const currentUser = store.user;

  if (!isSupabaseConfigured || !supabase || !currentUser) {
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

    // 1. Procesar eliminaciones pendientes antes de descargar nada
    const { collectionIds, itemIds } = useSyncStore.getState().pendingDeletionIds;

    if (collectionIds.length > 0) {
      const { error: delColError } = await supabase
        .from('collections')
        .delete()
        .in('id', collectionIds)
        .eq('user_id', currentUser.id);

      if (delColError) throw delColError;
    }

    if (itemIds.length > 0) {
      const { error: delItemError } = await supabase
        .from('items')
        .delete()
        .in('id', itemIds)
        .eq('user_id', currentUser.id);

      if (delItemError) throw delItemError;
    }

    useSyncStore.getState().clearPendingDeletions();

    // 2. Descargar estado remoto de Supabase en paralelo
    const [colRes, itemRes, gamRes] = await Promise.all([
      supabase.from('collections').select('*').eq('user_id', currentUser.id),
      supabase.from('items').select('*').eq('user_id', currentUser.id),
      supabase
        .from('gamification_state')
        .select('*')
        .eq('user_id', currentUser.id)
        .maybeSingle(),
    ]);

    if (colRes.error) throw colRes.error;
    if (itemRes.error) throw itemRes.error;
    if (gamRes.error) throw gamRes.error;

    // 3. Mapear datos remotos a contratos de dominio
    const remoteCols = (colRes.data ?? []).map(mapCollectionRowToCollection);
    const remoteItems = (itemRes.data ?? []).map(mapItemRowToItem);
    const remoteGam = gamRes.data
      ? mapGamificationRowToState(gamRes.data)
      : null;

    // 4. Leer estado local actual
    const localCols = useCollectionsStore.getState().collections;
    const localItems = useItemsStore.getState().items;
    const currentGam = useGamificationStore.getState();
    const localGam: PersistedGamificationData = {
      totalXp: currentGam.totalXp,
      streak: currentGam.streak,
      unlockedAchievements: currentGam.unlockedAchievements,
      claimedChallengeIds: currentGam.claimedChallengeIds,
      rewardedCollectionIds: currentGam.rewardedCollectionIds,
      xpHistory: currentGam.xpHistory,
    };

    // 5. Conciliar deterministamente mediante LWW y unión idempotente
    const reconciledCols = reconcileEntitiesLWW(localCols, remoteCols);
    const reconciledItems = reconcileEntitiesLWW(localItems, remoteItems);
    const reconciledGam = remoteGam
      ? reconcileGamification(localGam, remoteGam)
      : localGam;

    // 6. Hidratar stores locales sin disparar el listener de mutaciones
    syncRuntime.isHydrating = true;
    try {
      useCollectionsStore.getState().hydrateCollections(reconciledCols);
      useItemsStore.getState().hydrateItems(reconciledItems);
      useGamificationStore.getState().hydrateGamification(reconciledGam);
    } finally {
      if (syncRuntime.hydratingTimer) {
        clearTimeout(syncRuntime.hydratingTimer);
      }
      syncRuntime.hydratingTimer = setTimeout(() => {
        syncRuntime.isHydrating = false;
        syncRuntime.hydratingTimer = null;
      }, 100);
    }

    // 7. Subir datos consolidados a Supabase (upsert)
    const now = new Date().toISOString();

    if (reconciledCols.length > 0) {
      const rows = reconciledCols.map((col) =>
        mapCollectionToRow(col, currentUser.id, now)
      );
      const { error: upsertColError } = await supabase
        .from('collections')
        .upsert(rows);
      if (upsertColError) throw upsertColError;
    }

    if (reconciledItems.length > 0) {
      const rows = reconciledItems.map((item) =>
        mapItemToRow(item, currentUser.id, now)
      );
      const { error: upsertItemError } = await supabase
        .from('items')
        .upsert(rows);
      if (upsertItemError) throw upsertItemError;
    }

    const gamRow = mapGamificationStateToRow(
      reconciledGam,
      currentUser.id,
      now
    );
    const { error: upsertGamError } = await supabase
      .from('gamification_state')
      .upsert(gamRow);
    if (upsertGamError) throw upsertGamError;

    // 8. Actualizar estado de sincronización y registrar el último usuario sincronizado
    setLastSyncedUserId(currentUser.id);
    const latestStore = useSyncStore.getState();
    latestStore.setLastSyncedAt(now);
    latestStore.setSyncError(null);
    latestStore.setSyncStatus('synced');
  } catch (err: unknown) {
    hadError = true;
    const message = extractSyncErrorMessage(err);
    console.error('Error during synchronization:', err);
    const latestStore = useSyncStore.getState();
    latestStore.setSyncError(message);
    latestStore.setSyncStatus('error');
    syncRuntime.hasPendingChanges = false;
  } finally {
    syncRuntime.isSyncing = false;

    // Solo reprogramar si no hubo error y llegaron mutaciones locales mientras sincronizaba
    if (
      !hadError &&
      syncRuntime.hasPendingChanges &&
      useSyncStore.getState().user
    ) {
      syncRuntime.hasPendingChanges = false;
      clearDebounceTimer();
      syncRuntime.debounceTimer = setTimeout(() => {
        void executeSyncNow();
      }, 1500);
    }
  }
}

/**
 * Orquestador central de sincronización cloud entre los stores locales de Zustand y Supabase.
 */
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
    window.addEventListener('focus', handleReFocus);
    window.addEventListener('online', handleReFocus);

    return () => {
      syncRuntime.activeMounts = Math.max(0, syncRuntime.activeMounts - 1);
      unsubCols();
      unsubItems();
      unsubGam();
      window.removeEventListener('focus', handleReFocus);
      window.removeEventListener('online', handleReFocus);
      if (syncRuntime.activeMounts === 0) {
        resetRuntimeFlags();
      }
    };
  }, []);

  return {
    syncNow: executeSyncNow,
    syncStatus,
    syncError,
    lastSyncedAt,
  };
}
