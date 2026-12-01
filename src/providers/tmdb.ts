import type {
  SearchOptions,
  SearchProvider,
  SearchResult,
} from '@/interfaces/provider.interface';

export interface TmdbMultiItem {
  id: number;
  media_type: 'movie' | 'tv' | 'person' | string;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  vote_average?: number;
}

export interface TmdbMultiResponse {
  results?: TmdbMultiItem[];
}

export interface TvMazeSearchEntry {
  score: number;
  show: {
    id: number;
    name: string;
    premiered?: string | null;
    genres?: string[];
    image?: {
      medium?: string | null;
      original?: string | null;
    } | null;
    rating?: {
      average?: number | null;
    } | null;
  };
}

function parseYear(dateStr?: string | null): number | undefined {
  if (!dateStr || dateStr.length < 4) return undefined;
  const parsed = Number.parseInt(dateStr.slice(0, 4), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function normalizeTmdbResult(item: TmdbMultiItem): SearchResult | null {
  if (item.media_type !== 'movie' && item.media_type !== 'tv') {
    return null;
  }

  const isMovie = item.media_type === 'movie';
  const title = isMovie
    ? (item.title ?? item.original_title ?? 'Sin título')
    : (item.name ?? item.original_name ?? 'Sin título');

  const releaseYear = parseYear(isMovie ? item.release_date : item.first_air_date);
  const coverUrl = item.poster_path
    ? `https://image.tmdb.org/t/p/w500${item.poster_path}`
    : undefined;

  const meta: Record<string, string | number | boolean> = {
    tmdbId: item.id,
    mediaType: item.media_type,
  };

  if (typeof item.vote_average === 'number' && item.vote_average > 0) {
    meta.tmdbRating = Number(item.vote_average.toFixed(1));
  }

  return {
    externalId: `tmdb:${item.media_type}:${item.id}`,
    title,
    subtitle: isMovie ? 'Película' : 'Serie',
    releaseYear,
    coverUrl,
    meta,
  };
}

export function normalizeTvMazeShow(entry: TvMazeSearchEntry): SearchResult {
  const { show } = entry;
  const genres = show.genres?.filter(Boolean) ?? [];
  const subtitle =
    genres.length > 0 ? `Serie · ${genres.slice(0, 2).join(', ')}` : 'Serie';

  const rawImage = show.image?.medium ?? show.image?.original ?? undefined;
  const coverUrl = rawImage
    ? rawImage.replace(/^http:\/\//i, 'https://')
    : undefined;

  const meta: Record<string, string | number | boolean> = {
    tvmazeId: show.id,
    mediaType: 'tv',
  };

  if (typeof show.rating?.average === 'number' && show.rating.average > 0) {
    meta.tvmazeRating = show.rating.average;
  }

  return {
    externalId: `tvmaze:${show.id}`,
    title: show.name,
    subtitle,
    releaseYear: parseYear(show.premiered),
    coverUrl,
    meta,
  };
}

/**
 * Proveedor de búsqueda para Películas y Series:
 * usa TMDB (/3/search/multi?language=es-ES) si VITE_TMDB_API_KEY está configurada,
 * o hace fallback automático a TVMaze (sin API key) en caso contrario.
 */
export const tmdbProvider: SearchProvider = {
  async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return [];
    }

    const apiKey = (import.meta.env.VITE_TMDB_API_KEY as string | undefined)?.trim();

    if (apiKey) {
      const endpoint = `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(
        apiKey
      )}&language=es-ES&query=${encodeURIComponent(cleanQuery)}&include_adult=false`;

      const response = await fetch(endpoint, { signal: options?.signal });
      if (!response.ok) {
        throw new Error(
          `Error al consultar TMDB (código HTTP ${response.status}).`
        );
      }

      const data = (await response.json()) as TmdbMultiResponse;
      return (data.results ?? [])
        .map(normalizeTmdbResult)
        .filter((item): item is SearchResult => item !== null)
        .slice(0, 10);
    }

    // Fallback automático a TVMaze cuando VITE_TMDB_API_KEY no está configurada
    const tvmazeEndpoint = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(
      cleanQuery
    )}`;
    const response = await fetch(tvmazeEndpoint, { signal: options?.signal });
    if (!response.ok) {
      throw new Error(
        `Error al consultar TVMaze (código HTTP ${response.status}).`
      );
    }

    const data = (await response.json()) as TvMazeSearchEntry[];
    return (Array.isArray(data) ? data : [])
      .slice(0, 10)
      .map(normalizeTvMazeShow);
  },
};
