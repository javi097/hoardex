import type { CollectionStatus } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

const STATUS_STOP_WORDS = new Set([
  'al',
  'de',
  'del',
  'el',
  'la',
  'los',
  'las',
  'en',
  'por',
  'para',
  'con',
  'y',
]);

const UNIVERSAL_COMPLETED_ROOTS_REGEX =
  /\b(completad[ao]s?|terminad[ao]s?|finalizad[ao]s?|platinad[ao]s?|completed|finished)\b/;

const STANDALONE_COMPLETED_ROOTS_REGEX =
  /\b(completad[ao]s?|terminad[ao]s?|finalizad[ao]s?|platinad[ao]s?|vist[ao]s?|leid[ao]s?|jugad[ao]s?|escuchad[ao]s?|hech[ao]s?|completed|finished)\b/;

const NEGATED_STATUS_REGEX = /(?:^|\s)(?:no|sin)\s+|\bincomplet/;

function normalizeStatusText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractRootRegex(referenceNormalized: string): RegExp | null {
  const words = referenceNormalized
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !STATUS_STOP_WORDS.has(word));

  const primaryWord = words[0];
  if (!primaryWord) return null;

  if (
    primaryWord.length >= 4 &&
    (primaryWord.endsWith('o') || primaryWord.endsWith('a'))
  ) {
    const stem = primaryWord.slice(0, -1);
    return new RegExp(`\\b${escapeRegex(stem)}[ao]s?\\b`);
  }

  return new RegExp(`\\b${escapeRegex(primaryWord)}\\b`);
}

/**
 * Determina si una etiqueta de estado representa finalización comparando sin sensibilidad
 * a mayúsculas ni tildes contra el estado de completado de la colección o raíces de
 * finalización (p. ej. "Completado 100%", "Completado al 100%", "Terminado", "Vista", "Leído").
 */
export function isCompletedStatus(
  status: string | undefined,
  completedReference?: string
): boolean {
  if (!status) return false;
  const normalized = normalizeStatusText(status);
  if (!normalized || NEGATED_STATUS_REGEX.test(normalized)) {
    return false;
  }

  if (completedReference) {
    const normRef = normalizeStatusText(completedReference);
    if (normRef) {
      if (normalized === normRef) {
        return true;
      }
      const rootRegex = extractRootRegex(normRef);
      if (rootRegex && rootRegex.test(normalized)) {
        return true;
      }
    }
    return UNIVERSAL_COMPLETED_ROOTS_REGEX.test(normalized);
  }

  return STANDALONE_COMPLETED_ROOTS_REGEX.test(normalized);
}

/**
 * Evalúa si un `CollectionStatus` representa finalización tanto por bandera explícita
 * `isCompleted` como por coincidencia con su etiqueta personalizada (p. ej. "Completado 100%").
 */
export function isStatusCompleted(
  status: Pick<CollectionStatus, 'label' | 'isCompleted'> | undefined,
  statuses?: readonly CollectionStatus[]
): boolean {
  if (!status) return false;
  if (status.isCompleted) return true;

  const completedReference = statuses?.find((s) => s.isCompleted)?.label;
  return isCompletedStatus(status.label, completedReference);
}

/**
 * Busca exactamente un estado dentro de la colección comparando únicamente por ID.
 * Mantiene intacto el `statusId` exacto y etiqueta al guardar o cambiar estados como
 * "Pendiente" y "Completado 100%".
 */
export function resolveItemStatus(
  statuses: readonly CollectionStatus[],
  statusId: string
): CollectionStatus | undefined {
  return statuses.find((status) => status.id === statusId);
}

/**
 * Determina si un ítem se encuentra actualmente en un estado completado de su colección.
 * Si el `statusId` existe en `statuses`, manda ese estado concreto (`isCompleted` o etiqueta
 * reconocida como finalizada), permitiendo volver de "Completado" a "Pendiente" sin confundirlo
 * con `xpAwarded` y contando variantes personalizadas como "Completado 100%".
 */
export function isItemInCompletedStatus(
  item: Pick<Item, 'statusId' | 'xpAwarded'>,
  statuses: readonly CollectionStatus[]
): boolean {
  const matchedStatus = resolveItemStatus(statuses, item.statusId);
  if (matchedStatus) {
    return isStatusCompleted(matchedStatus, statuses);
  }
  return Boolean(item.xpAwarded);
}

/**
 * Resuelve de forma exacta el estado destino y si representa finalización al cambiar `statusId`.
 */
export function resolveStatusTransition(
  statuses: readonly CollectionStatus[],
  targetStatusId: string
): { status: CollectionStatus | undefined; isCompleted: boolean } {
  const status = resolveItemStatus(statuses, targetStatusId);
  return {
    status,
    isCompleted: isStatusCompleted(status, statuses),
  };
}
