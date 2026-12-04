import type { CollectionStatus } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

/**
 * Busca exactamente un estado dentro de la colección comparando únicamente por ID.
 * Nunca realiza coincidencias parciales por texto (p. ej. "Completado" vs "Completado al 100%").
 */
export function resolveItemStatus(
  statuses: readonly CollectionStatus[],
  statusId: string
): CollectionStatus | undefined {
  return statuses.find((status) => status.id === statusId);
}

/**
 * Determina si un ítem se encuentra actualmente en el estado completado de su colección.
 * Si el `statusId` existe en `statuses`, manda su bandera `isCompleted` (permitiendo pasar
 * un ítem completado de vuelta a "Pendiente" sin confundirlo con `xpAwarded`).
 */
export function isItemInCompletedStatus(
  item: Pick<Item, 'statusId' | 'xpAwarded'>,
  statuses: readonly CollectionStatus[]
): boolean {
  const matchedStatus = resolveItemStatus(statuses, item.statusId);
  if (matchedStatus) {
    return Boolean(matchedStatus.isCompleted);
  }
  return Boolean(item.xpAwarded);
}

/**
 * Resuelve de forma exacta el estado destino y su bandera de completado al cambiar `statusId`.
 */
export function resolveStatusTransition(
  statuses: readonly CollectionStatus[],
  targetStatusId: string
): { status: CollectionStatus | undefined; isCompleted: boolean } {
  const status = resolveItemStatus(statuses, targetStatusId);
  return {
    status,
    isCompleted: Boolean(status?.isCompleted),
  };
}
