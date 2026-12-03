import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Collection, ProviderType } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import type {
  SaveItemInput,
  SaveItemResult,
  SavedCollectionConfig,
  SavedItem,
} from '@/interfaces/saved.interface';
import { resolveEffectiveProvider } from '@/features/collections/core/templates';
import { createAuthAwareStorage } from '@/lib/authAwareStorage';

export const FIXED_SAVED_COLLECTION_NAME = 'Guardados' as const;

export const DEFAULT_SAVED_VISUAL_CONFIG: SavedCollectionConfig = {
  color: '#f59e0b',
  icon: 'Bookmark',
  updatedAt: '1970-01-01T00:00:00.000Z',
};

export function normalizeCanonicalText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function toSentenceCaseLabel(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return 'Otros';
  const lower = collapsed.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Clasifica de forma determinista cualquier colección o pista de categoría en una
 * sub-colección canónica única sin duplicados por mayúsculas, minúsculas o tildes.
 */
export function resolveSavedSubcollection(
  collectionName?: string,
  itemCategoryHint?: string
): string {
  const rawPrimary = collectionName?.trim() || itemCategoryHint?.trim() || '';
  const combinedNorm = normalizeCanonicalText(
    [collectionName ?? '', itemCategoryHint ?? ''].filter(Boolean).join(' ')
  );

  if (!combinedNorm) {
    return 'Otros';
  }

  // 1. Juegos de mesa antes que videojuegos para evitar falsa coincidencia con "juego"
  if (
    combinedNorm.includes('juego de mesa') ||
    combinedNorm.includes('juegos de mesa') ||
    combinedNorm.includes('boardgame') ||
    combinedNorm.includes('board game') ||
    combinedNorm.includes('ludoteca') ||
    combinedNorm === 'bgg'
  ) {
    return 'Juegos de mesa';
  }

  // 2. Videojuegos
  if (
    combinedNorm.includes('videojuego') ||
    combinedNorm.includes('game') ||
    /\bjuegos?\b/.test(combinedNorm) ||
    combinedNorm === 'rawg'
  ) {
    return 'Videojuegos';
  }

  // 3. Películas y Series
  if (
    combinedNorm.includes('pelicula') ||
    combinedNorm.includes('serie') ||
    combinedNorm.includes('cine') ||
    combinedNorm.includes('anime') ||
    combinedNorm === 'tmdb'
  ) {
    return 'Películas y Series';
  }

  // 4. Libros
  if (
    combinedNorm.includes('libro') ||
    combinedNorm.includes('lectura') ||
    combinedNorm.includes('comic') ||
    combinedNorm.includes('manga') ||
    combinedNorm === 'openlibrary'
  ) {
    return 'Libros';
  }

  // 5. Música
  if (
    combinedNorm.includes('musica') ||
    combinedNorm.includes('disco') ||
    combinedNorm.includes('album') ||
    combinedNorm.includes('vinilo') ||
    combinedNorm === 'musicbrainz'
  ) {
    return 'Música';
  }

  // 6. Categoría personalizada normalizada sin duplicados de mayúsculas/minúsculas
  return toSentenceCaseLabel(rawPrimary);
}

/**
 * Infere el proveedor de API compatible a partir de la sub-colección canónica.
 */
export function inferProviderFromSubcollection(
  subcollection: string,
  fallbackProvider?: ProviderType
): ProviderType {
  if (fallbackProvider && fallbackProvider !== 'manual') {
    return fallbackProvider;
  }

  switch (resolveSavedSubcollection(subcollection)) {
    case 'Videojuegos':
      return 'rawg';
    case 'Juegos de mesa':
      return 'bgg';
    case 'Películas y Series':
      return 'tmdb';
    case 'Libros':
      return 'openLibrary';
    case 'Música':
      return 'musicbrainz';
    default:
      return fallbackProvider ?? 'manual';
  }
}

/**
 * Filtra estrictamente las colecciones del usuario compatibles con la categoría del ítem guardado.
 */
export function filterCompatibleUserCollections(
  collections: Collection[],
  savedItem: Pick<SavedItem, 'subcollection' | 'provider' | 'sourceCollectionName'>
): Collection[] {
  const targetSubcollection = resolveSavedSubcollection(
    savedItem.subcollection,
    savedItem.provider
  );
  const targetProvider = inferProviderFromSubcollection(
    targetSubcollection,
    savedItem.provider
  );

  return collections.filter((col) => {
    const colProvider = resolveEffectiveProvider(col);
    const colSubcollection = resolveSavedSubcollection(col.name);

    if (targetProvider !== 'manual') {
      return (
        colProvider === targetProvider ||
        (colProvider === 'manual' && colSubcollection === targetSubcollection)
      );
    }

    return (
      colProvider === 'manual' &&
      normalizeCanonicalText(colSubcollection) ===
        normalizeCanonicalText(targetSubcollection)
    );
  });
}

/**
 * Comprueba si un ítem ya existe en alguna de las colecciones principales del usuario
 * comparando por ID externo o por título normalizado.
 */
export function isItemInUserCollections(
  userItems: Item[],
  candidate: { externalId?: string; title: string }
): boolean {
  const cleanExtId = candidate.externalId?.trim();
  const normalizedTitle = normalizeCanonicalText(candidate.title);
  if (!normalizedTitle && !cleanExtId) {
    return false;
  }

  return userItems.some((item) => {
    if (cleanExtId && item.externalId && item.externalId === cleanExtId) {
      return true;
    }
    return (
      normalizedTitle.length > 0 &&
      normalizeCanonicalText(item.title) === normalizedTitle
    );
  });
}

function matchesSavedCandidate(
  saved: SavedItem,
  candidate: {
    id?: string;
    externalId?: string;
    title: string;
    subcollection?: string;
  }
): boolean {
  if (candidate.id && saved.id === candidate.id) {
    return true;
  }
  const cleanExt = candidate.externalId?.trim();
  if (cleanExt && saved.externalId && saved.externalId === cleanExt) {
    return true;
  }
  const sameTitle =
    normalizeCanonicalText(saved.title) ===
    normalizeCanonicalText(candidate.title);
  if (!sameTitle) return false;
  if (!candidate.subcollection) return true;
  return (
    normalizeCanonicalText(saved.subcollection) ===
    normalizeCanonicalText(candidate.subcollection)
  );
}

export interface SavedItemsState {
  savedItems: SavedItem[];
  deletedSavedIds: string[];
  visualConfig: SavedCollectionConfig;
  hasVisibleCollection: () => boolean;
  findSavedItem: (candidate: {
    id?: string;
    externalId?: string;
    title: string;
    subcollection?: string;
  }) => SavedItem | undefined;
  saveItem: (input: SaveItemInput) => SaveItemResult;
  removeSavedItem: (id: string) => void;
  removeSavedItemByMatch: (candidate: {
    id?: string;
    externalId?: string;
    title: string;
    subcollection?: string;
  }) => void;
  updateVisualConfig: (
    patch: { color?: string; icon?: string },
    now?: string
  ) => void;
  clearDeletedSavedIds: (ids: string[]) => void;
  hydrateSavedState: (payload: {
    savedItems: SavedItem[];
    visualConfig?: SavedCollectionConfig;
    deletedSavedIds?: string[];
  }) => void;
  clearSavedItems: () => void;
}

export const useSavedItemsStore = create<SavedItemsState>()(
  persist(
    (set, get) => ({
      savedItems: [],
      deletedSavedIds: [],
      visualConfig: { ...DEFAULT_SAVED_VISUAL_CONFIG },

      hasVisibleCollection: () => get().savedItems.length > 0,

      findSavedItem: (candidate) =>
        get().savedItems.find((item) => matchesSavedCandidate(item, candidate)),

      saveItem: (input) => {
        const subcollection = resolveSavedSubcollection(
          input.sourceCollectionName,
          input.itemCategoryHint ?? input.provider
        );
        const provider = inferProviderFromSubcollection(
          subcollection,
          input.provider
        );
        const existing = get().savedItems.find((item) =>
          matchesSavedCandidate(item, {
            externalId: input.externalId,
            title: input.title,
            subcollection,
          })
        );

        if (existing) {
          return { savedItem: existing, alreadyExisted: true };
        }

        const now = input.now ?? new Date().toISOString();
        const savedItem: SavedItem = {
          id: crypto.randomUUID(),
          externalId: input.externalId,
          title: input.title.trim(),
          subtitle: input.subtitle,
          releaseYear: input.releaseYear,
          coverUrl: input.coverUrl,
          fallbackCoverUrl: input.fallbackCoverUrl,
          provider,
          subcollection,
          sourceCollectionName: input.sourceCollectionName,
          sourceOwnerUsername: input.sourceOwnerUsername,
          sourceOwnerName: input.sourceOwnerName,
          meta: input.meta ? { ...input.meta } : {},
          savedAt: now,
          updatedAt: now,
        };

        set((state) => ({
          savedItems: [savedItem, ...state.savedItems],
          deletedSavedIds: state.deletedSavedIds.filter(
            (id) => id !== savedItem.id
          ),
        }));

        return { savedItem, alreadyExisted: false };
      },

      removeSavedItem: (id) =>
        set((state) => ({
          savedItems: state.savedItems.filter((item) => item.id !== id),
          deletedSavedIds: state.deletedSavedIds.includes(id)
            ? state.deletedSavedIds
            : [...state.deletedSavedIds, id],
        })),

      removeSavedItemByMatch: (candidate) =>
        set((state) => {
          const matchedIds = state.savedItems
            .filter((item) => matchesSavedCandidate(item, candidate))
            .map((item) => item.id);
          if (matchedIds.length === 0) {
            return state;
          }
          const matchedSet = new Set(matchedIds);
          return {
            savedItems: state.savedItems.filter(
              (item) => !matchedSet.has(item.id)
            ),
            deletedSavedIds: Array.from(
              new Set([...state.deletedSavedIds, ...matchedIds])
            ),
          };
        }),

      updateVisualConfig: (patch, now) =>
        set((state) => ({
          visualConfig: {
            color: patch.color?.trim() || state.visualConfig.color,
            icon: patch.icon?.trim() || state.visualConfig.icon,
            updatedAt: now ?? new Date().toISOString(),
          },
        })),

      clearDeletedSavedIds: (ids) => {
        if (ids.length === 0) return;
        const cleared = new Set(ids);
        set((state) => ({
          deletedSavedIds: state.deletedSavedIds.filter(
            (id) => !cleared.has(id)
          ),
        }));
      },

      hydrateSavedState: (payload) =>
        set((state) => ({
          savedItems: Array.isArray(payload.savedItems)
            ? payload.savedItems
            : state.savedItems,
          visualConfig: payload.visualConfig ?? state.visualConfig,
          deletedSavedIds: Array.isArray(payload.deletedSavedIds)
            ? payload.deletedSavedIds
            : state.deletedSavedIds,
        })),

      clearSavedItems: () =>
        set({
          savedItems: [],
          deletedSavedIds: [],
          visualConfig: { ...DEFAULT_SAVED_VISUAL_CONFIG },
        }),
    }),
    {
      name: 'hoardex-saved-items',
      storage: createAuthAwareStorage<{
        savedItems: SavedItem[];
        deletedSavedIds: string[];
        visualConfig: SavedCollectionConfig;
      }>(),
      partialize: (state) => ({
        savedItems: state.savedItems,
        deletedSavedIds: state.deletedSavedIds,
        visualConfig: state.visualConfig,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as
          | Partial<SavedItemsState>
          | undefined;
        return {
          ...currentState,
          savedItems: Array.isArray(persisted?.savedItems)
            ? persisted.savedItems
            : [],
          deletedSavedIds: Array.isArray(persisted?.deletedSavedIds)
            ? persisted.deletedSavedIds
            : [],
          visualConfig:
            persisted?.visualConfig &&
            typeof persisted.visualConfig.color === 'string' &&
            typeof persisted.visualConfig.icon === 'string'
              ? persisted.visualConfig
              : { ...DEFAULT_SAVED_VISUAL_CONFIG },
        };
      },
    }
  )
);
