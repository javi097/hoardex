import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '@supabase/supabase-js';
import type { SyncStatus } from '@/interfaces/sync.interface';

export interface PendingDeletions {
  collectionIds: string[];
  itemIds: string[];
}

export interface SyncState {
  user: User | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
  pendingDeletionIds: PendingDeletions;
  pendingVerificationEmail: string | null;

  setUser: (user: User | null) => void;
  setSyncStatus: (status: SyncStatus) => void;
  setSyncError: (error: string | null) => void;
  setLastSyncedAt: (timestamp: string | null) => void;
  setPendingVerificationEmail: (email: string | null) => void;
  trackDeletedCollection: (id: string) => void;
  trackDeletedItem: (id: string) => void;
  trackDeletedItems: (ids: string[]) => void;
  clearSyncedDeletions: (collectionIds: string[], itemIds: string[]) => void;
  clearPendingDeletions: () => void;
  resetSyncState: () => void;
}

const INITIAL_DELETIONS: PendingDeletions = {
  collectionIds: [],
  itemIds: [],
};

export const useSyncStore = create<SyncState>()(
  persist(
    (set) => ({
      user: null,
      syncStatus: 'local',
      syncError: null,
      lastSyncedAt: null,
      pendingDeletionIds: INITIAL_DELETIONS,
      pendingVerificationEmail: null,

      setUser: (user) => set({ user }),

      setSyncStatus: (syncStatus) => set({ syncStatus }),

      setSyncError: (syncError) => set({ syncError }),

      setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),

      setPendingVerificationEmail: (pendingVerificationEmail) =>
        set({ pendingVerificationEmail }),

      trackDeletedCollection: (id) =>
        set((state) => ({
          pendingDeletionIds: {
            ...state.pendingDeletionIds,
            collectionIds: state.pendingDeletionIds.collectionIds.includes(id)
              ? state.pendingDeletionIds.collectionIds
              : [...state.pendingDeletionIds.collectionIds, id],
          },
        })),

      trackDeletedItem: (id) =>
        set((state) => ({
          pendingDeletionIds: {
            ...state.pendingDeletionIds,
            itemIds: state.pendingDeletionIds.itemIds.includes(id)
              ? state.pendingDeletionIds.itemIds
              : [...state.pendingDeletionIds.itemIds, id],
          },
        })),

      trackDeletedItems: (ids) => {
        if (ids.length === 0) return;
        set((state) => {
          const existing = new Set(state.pendingDeletionIds.itemIds);
          const additions: string[] = [];
          for (const id of ids) {
            if (!existing.has(id)) {
              existing.add(id);
              additions.push(id);
            }
          }
          if (additions.length === 0) return state;
          return {
            pendingDeletionIds: {
              ...state.pendingDeletionIds,
              itemIds: [...state.pendingDeletionIds.itemIds, ...additions],
            },
          };
        });
      },

      clearSyncedDeletions: (collectionIds, itemIds) => {
        if (collectionIds.length === 0 && itemIds.length === 0) return;
        const colSet = new Set(collectionIds);
        const itemSet = new Set(itemIds);
        set((state) => ({
          pendingDeletionIds: {
            collectionIds: state.pendingDeletionIds.collectionIds.filter(
              (id) => !colSet.has(id)
            ),
            itemIds: state.pendingDeletionIds.itemIds.filter(
              (id) => !itemSet.has(id)
            ),
          },
        }));
      },

      clearPendingDeletions: () =>
        set({
          pendingDeletionIds: INITIAL_DELETIONS,
        }),

      resetSyncState: () =>
        set({
          user: null,
          syncStatus: 'local',
          syncError: null,
          lastSyncedAt: null,
          pendingDeletionIds: INITIAL_DELETIONS,
          pendingVerificationEmail: null,
        }),
    }),
    {
      name: 'hoardex-sync',
      partialize: (state) => ({
        lastSyncedAt: state.lastSyncedAt,
        pendingDeletionIds: state.pendingDeletionIds,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<SyncState> | undefined;
        return {
          ...currentState,
          lastSyncedAt:
            typeof persisted?.lastSyncedAt === 'string'
              ? persisted.lastSyncedAt
              : null,
          pendingDeletionIds: {
            collectionIds: Array.isArray(
              persisted?.pendingDeletionIds?.collectionIds
            )
              ? persisted.pendingDeletionIds.collectionIds.filter(
                  (id): id is string => typeof id === 'string'
                )
              : [],
            itemIds: Array.isArray(persisted?.pendingDeletionIds?.itemIds)
              ? persisted.pendingDeletionIds.itemIds.filter(
                  (id): id is string => typeof id === 'string'
                )
              : [],
          },
        };
      },
    }
  )
);
