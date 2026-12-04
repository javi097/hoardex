import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Item } from '@/interfaces/item.interface';
import { changeItemStatus } from '@/features/items/core/items';
import {
  updateItemDetails,
  type UpdateItemDetailsPatch,
} from '@/features/items/core/sorting';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { createAuthAwareStorage } from '@/lib/authAwareStorage';
import { deleteCoverFromStorage } from '@/features/items/core/coverUploadService';

export interface ItemsState {
  items: Item[];
  addItem: (item: Item) => void;
  addItems: (items: Item[]) => void;
  removeItem: (id: string) => void;
  removeItemsByCollection: (collectionId: string, trackItems?: boolean) => void;
  updateItemStatus: (
    itemId: string,
    newStatusId: string,
    isCompleted: boolean,
    now: string
  ) => void;
  updateItem: (id: string, patch: UpdateItemDetailsPatch, now: string) => void;
  reassignItemsStatus: (
    itemIds: string[],
    newStatusId: string,
    isCompleted: boolean,
    now: string
  ) => void;
  setItems: (items: Item[]) => void;
  hydrateItems: (items: Item[]) => void;
}

export const useItemsStore = create<ItemsState>()(
  persist(
    (set) => ({
      items: [],

      addItem: (item) =>
        set((state) => ({
          items: [...state.items, item],
        })),

      addItems: (newItems) =>
        set((state) => ({
          items: newItems.length > 0 ? [...state.items, ...newItems] : state.items,
        })),

      removeItem: (id) => {
        const targetItem = useItemsStore
          .getState()
          .items.find((item) => item.id === id);
        if (targetItem?.coverUrl) {
          const userId = useSyncStore.getState().user?.id ?? null;
          void deleteCoverFromStorage(targetItem.coverUrl, userId);
        }
        useSyncStore.getState().trackDeletedItem(id);
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        }));
      },

      removeItemsByCollection: (collectionId, trackItems = true) => {
        const currentItems = useItemsStore.getState().items;
        const remaining: Item[] = [];
        const removedIds: string[] = [];
        const removedCoverUrls: string[] = [];

        for (const item of currentItems) {
          if (item.collectionId === collectionId) {
            removedIds.push(item.id);
            if (item.coverUrl) {
              removedCoverUrls.push(item.coverUrl);
            }
          } else {
            remaining.push(item);
          }
        }

        if (trackItems && removedIds.length > 0) {
          useSyncStore.getState().trackDeletedItems(removedIds);
          const userId = useSyncStore.getState().user?.id ?? null;
          for (const coverUrl of removedCoverUrls) {
            void deleteCoverFromStorage(coverUrl, userId);
          }
        }

        if (removedIds.length === 0) return;
        set({ items: remaining });
      },

      updateItemStatus: (itemId, newStatusId, isCompleted, now) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.id === itemId
              ? changeItemStatus(item, newStatusId, isCompleted, now)
              : item
          ),
        })),

      updateItem: (id, patch, now) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.id === id ? updateItemDetails(item, patch, now) : item
          ),
        })),

      reassignItemsStatus: (itemIds, newStatusId, isCompleted, now) => {
        const targetIds = new Set(itemIds);
        set((state) => ({
          items: state.items.map((item) =>
            targetIds.has(item.id)
              ? changeItemStatus(item, newStatusId, isCompleted, now)
              : item
          ),
        }));
      },

      setItems: (items) => set({ items }),

      hydrateItems: (items) =>
        set({ items: Array.isArray(items) ? items : [] }),
    }),
    {
      name: 'hoardex-items',
      storage: createAuthAwareStorage<{ items: Item[] }>(),
      partialize: (state) => ({ items: state.items }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<ItemsState> | undefined;
        return {
          ...currentState,
          items: Array.isArray(persisted?.items) ? persisted.items : [],
        };
      },
    }
  )
);
