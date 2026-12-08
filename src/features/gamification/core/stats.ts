import type { CollectionStatus } from '@/interfaces/collection.interface';
import type { CollectorStats } from '@/interfaces/gamification.interface';
import { isItemInCompletedStatus } from '@/features/collections/core/collectionStatuses';

export interface StatCollectionInput {
  id: string;
  name: string;
  statuses?: readonly CollectionStatus[];
}

export interface StatItemInput {
  collectionId: string;
  statusId?: string;
  xpAwarded?: boolean;
  rating?: number;
  notes?: string;
}

function isStatItemCompleted(
  item: StatItemInput,
  collectionMap: ReadonlyMap<string, StatCollectionInput>
): boolean {
  const collection = collectionMap.get(item.collectionId);
  if (
    collection?.statuses &&
    collection.statuses.length > 0 &&
    typeof item.statusId === 'string'
  ) {
    return isItemInCompletedStatus(
      { statusId: item.statusId, xpAwarded: Boolean(item.xpAwarded) },
      collection.statuses
    );
  }
  return Boolean(item.xpAwarded);
}

/**
 * Calcula de forma 100% pura y determinista las estadísticas cuantitativas del coleccionista.
 * Sin Date.now(), sin reloj del sistema y sin dependencias de React.
 */
export function calculateCollectorStats(
  collections: StatCollectionInput[],
  items: StatItemInput[]
): CollectorStats {
  const collectionMap = new Map<string, StatCollectionInput>();
  for (const col of collections) {
    collectionMap.set(col.id, col);
  }

  const totalItems = items.length;
  const completedItems = items.filter((it) =>
    isStatItemCompleted(it, collectionMap)
  ).length;
  const completionRate =
    totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  const ratedItems = items.filter(
    (it) => it.rating !== undefined && it.rating > 0
  );
  const ratedItemsCount = ratedItems.length;
  const averageRating =
    ratedItemsCount > 0
      ? Math.round(
          (ratedItems.reduce((acc, it) => acc + (it.rating ?? 0), 0) /
            ratedItemsCount) *
            10
        ) / 10
      : 0;

  const reviewedItemsCount = items.filter(
    (it) => Boolean(it.notes && it.notes.trim().length > 0)
  ).length;

  let mostActiveCollection: CollectorStats['mostActiveCollection'] = null;

  if (collections.length > 0 && totalItems > 0) {
    let maxItems = 0;
    for (const col of collections) {
      const colItems = items.filter((it) => it.collectionId === col.id);
      if (colItems.length > maxItems) {
        maxItems = colItems.length;
        const completedCount = colItems.filter((it) =>
          isStatItemCompleted(it, collectionMap)
        ).length;
        mostActiveCollection = {
          name: col.name,
          itemCount: colItems.length,
          completedCount,
        };
      }
    }
  }

  return {
    totalItems,
    completedItems,
    completionRate,
    ratedItemsCount,
    averageRating,
    reviewedItemsCount,
    totalCollections: collections.length,
    mostActiveCollection,
  };
}
