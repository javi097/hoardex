import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Collection } from '@/interfaces/collection.interface';
import { useItemsStore } from '@/features/items/store/items.store';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { createAuthAwareStorage } from '@/lib/authAwareStorage';

export interface CollectionsState {
  collections: Collection[];
  addCollection: (collection: Collection) => void;
  removeCollection: (id: string) => void;
  updateCollection: (
    id: string,
    patch: Partial<Omit<Collection, 'id' | 'createdAt'>>
  ) => void;
  hydrateCollections: (collections: Collection[]) => void;
}

export const useCollectionsStore = create<CollectionsState>()(
  persist(
    (set) => ({
      collections: [],

      addCollection: (collection) =>
        set((state) => ({
          collections: [...state.collections, collection],
        })),

      removeCollection: (id) => {
        // Optimización atómica: encolar la colección para borrado en lote por collection_id
        // y limpiar los ítems en memoria en una única pasada O(N) sin bucles por ítem
        useSyncStore.getState().trackDeletedCollection(id);
        useItemsStore.getState().removeItemsByCollection(id, false);

        set((state) => ({
          collections: state.collections.filter((col) => col.id !== id),
        }));
      },

      updateCollection: (id, patch) =>
        set((state) => ({
          collections: state.collections.map((col) =>
            col.id === id
              ? {
                  ...col,
                  ...patch,
                  updatedAt: patch.updatedAt ?? new Date().toISOString(),
                }
              : col
          ),
        })),

      hydrateCollections: (collections) =>
        set({
          collections: Array.isArray(collections) ? collections : [],
        }),
    }),
    {
      name: 'hoardex-collections',
      storage: createAuthAwareStorage<{ collections: Collection[] }>(),
      partialize: (state) => ({ collections: state.collections }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<CollectionsState> | undefined;
        return {
          ...currentState,
          collections: Array.isArray(persisted?.collections)
            ? persisted.collections
            : [],
        };
      },
    }
  )
);
