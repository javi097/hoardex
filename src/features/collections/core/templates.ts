import type {
  Collection,
  CollectionStatus,
  CollectionTemplate,
  CreateCollectionParams,
  ProviderType,
} from '@/interfaces/collection.interface';

export type { CreateCollectionParams };

const MOVIE_SERIES_ICONS = new Set(['Film', 'Clapperboard', 'Tv', 'Video']);
const MOVIE_SERIES_KEYWORDS = ['pelicula', 'serie', 'cine', 'movie'];
const BOOKS_ICONS = new Set(['BookOpen', 'Book']);
const BOOKS_KEYWORDS_REGEX =
  /\b(libros?|books?|lecturas?|novelas?|goodreads|biblioteca)\b/i;

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Detecta de forma robusta si una colección corresponde a Películas y Series,
 * incluso si tras una sincronización previa el campo provider quedó como 'manual' o vacío.
 */
export function isMoviesOrSeriesCollection(
  collection: Pick<Collection, 'icon' | 'name'> & { provider?: string }
): boolean {
  const rawProvider = String(collection.provider ?? '').toLowerCase();
  if (rawProvider === 'tmdb' || rawProvider === 'tvmaze') {
    return true;
  }
  if (MOVIE_SERIES_ICONS.has(collection.icon)) {
    return true;
  }
  const normalizedName = normalizeSearchText(collection.name);
  return MOVIE_SERIES_KEYWORDS.some((keyword) =>
    normalizedName.includes(keyword)
  );
}

/**
 * Detecta de forma robusta si una colección corresponde a Libros.
 */
export function isBooksCollection(
  collection: Pick<Collection, 'icon' | 'name'> & { provider?: string }
): boolean {
  const rawProvider = String(collection.provider ?? '').toLowerCase();
  if (rawProvider === 'openlibrary') {
    return true;
  }
  if (BOOKS_ICONS.has(collection.icon)) {
    return true;
  }
  const normalizedName = normalizeSearchText(collection.name);
  return BOOKS_KEYWORDS_REGEX.test(normalizedName);
}

/**
 * Devuelve el proveedor efectivo de la colección, recuperando 'tmdb' para
 * colecciones de Películas y Series o 'openLibrary' para Libros cuyo provider
 * se hubiera degradado a 'manual'.
 */
export function resolveEffectiveProvider(
  collection: Pick<Collection, 'provider' | 'icon' | 'name'>
): ProviderType {
  if (collection.provider && collection.provider !== 'manual') {
    return collection.provider;
  }
  if (isMoviesOrSeriesCollection(collection)) {
    return 'tmdb';
  }
  if (isBooksCollection(collection)) {
    return 'openLibrary';
  }
  return collection.provider ?? 'manual';
}

export function validateStatuses(statuses: CollectionStatus[]): void {
  const completed = statuses.filter((status) => status.isCompleted);
  if (completed.length !== 1) {
    throw new Error(
      `La colección debe tener exactamente un estado marcado como completado. Recibidos: ${completed.length}.`
    );
  }
}

export function createCollection(
  params: CreateCollectionParams,
  now: string
): Collection {
  validateStatuses(params.statuses);

  return {
    id: crypto.randomUUID(),
    name: params.name,
    description: params.description,
    icon: params.icon,
    accentColor: params.accentColor,
    provider: params.provider,
    statuses: params.statuses,
    isPublic: params.isPublic ?? true,
    createdAt: now,
  };
}

export const COLLECTION_TEMPLATES: readonly CollectionTemplate[] = Object.freeze([
  {
    id: 'videogames',
    name: 'Videojuegos',
    description: 'Catálogo de videojuegos por plataforma y estado de juego.',
    icon: 'Gamepad2',
    accentColor: '#6366f1',
    provider: 'rawg',
    defaultStatuses: [
      { id: 'vg-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'vg-playing', label: 'En curso', isCompleted: false, order: 1 },
      { id: 'vg-completed', label: 'Completado', isCompleted: true, order: 2 },
      { id: 'vg-dropped', label: 'Abandonado', isCompleted: false, order: 3 },
    ],
  },
  {
    id: 'books',
    name: 'Libros',
    description: 'Biblioteca de lecturas, autores y libros pendientes.',
    icon: 'BookOpen',
    accentColor: '#10b981',
    provider: 'openLibrary',
    defaultStatuses: [
      { id: 'bk-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'bk-reading', label: 'Leyendo', isCompleted: false, order: 1 },
      { id: 'bk-completed', label: 'Leído', isCompleted: true, order: 2 },
      { id: 'bk-dropped', label: 'Abandonado', isCompleted: false, order: 3 },
    ],
  },
  {
    id: 'boardgames',
    name: 'Juegos de mesa',
    description: 'Ludoteca personal y seguimiento de partidas.',
    icon: 'Dice5',
    accentColor: '#f59e0b',
    provider: 'bgg',
    defaultStatuses: [
      { id: 'bg-want', label: 'Quiero jugarlo', isCompleted: false, order: 0 },
      { id: 'bg-played', label: 'Jugado', isCompleted: true, order: 1 },
    ],
  },
  {
    id: 'movies',
    name: 'Películas y Series',
    description: 'Catálogo de películas, series y watchlist personal.',
    icon: 'Film',
    accentColor: '#ec4899',
    provider: 'tmdb',
    defaultStatuses: [
      { id: 'mv-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'mv-watching', label: 'Viendo', isCompleted: false, order: 1 },
      { id: 'mv-completed', label: 'Vista', isCompleted: true, order: 2 },
      { id: 'mv-dropped', label: 'Abandonada', isCompleted: false, order: 3 },
    ],
  },
  {
    id: 'music',
    name: 'Discos',
    description: 'Discografía en vinilo, CD o formato digital.',
    icon: 'Disc3',
    accentColor: '#14b8a6',
    provider: 'musicbrainz',
    defaultStatuses: [
      { id: 'mu-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'mu-listening', label: 'Escuchando', isCompleted: false, order: 1 },
      { id: 'mu-completed', label: 'Escuchado', isCompleted: true, order: 2 },
    ],
  },
  {
    id: 'custom',
    name: 'Personalizada',
    description: 'Crea una colección a tu medida con tus propios estados.',
    icon: 'LayoutGrid',
    accentColor: '#8b5cf6',
    provider: 'manual',
    defaultStatuses: [
      { id: 'cs-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'cs-completed', label: 'Hecho', isCompleted: true, order: 1 },
    ],
  },
]);
