import type { ProviderType } from '@/interfaces/collection.interface';
import type { SearchProvider } from '@/interfaces/provider.interface';
import {
  booksProvider,
  fetchBookMetadata,
  normalizeBookCoverUrl,
} from '@/services/booksProvider';
import { bggProvider } from './bgg';
import { manualProvider } from './manual';
import { mockProvider } from './mock';
import { musicbrainzProvider } from './musicbrainz';
import { rawgProvider } from './rawg';
import { fetchMoviePoster, tmdbProvider } from './tmdb';

export { bggProvider } from './bgg';
export { manualProvider } from './manual';
export { mockProvider } from './mock';
export { musicbrainzProvider } from './musicbrainz';
export { openLibraryProvider } from './openLibrary';
export { rawgProvider } from './rawg';
export { fetchMoviePoster, tmdbProvider } from './tmdb';
export { booksProvider, fetchBookMetadata, normalizeBookCoverUrl };
export {
  buildFallbackDetails,
  clearMediaDetailsCache,
  fetchEnrichedMediaDetails,
  isLikelyEnglishText,
  resolveDetailProvider,
  stripHtmlTags,
  translateToSpanishIfNeeded,
  type MediaDetailsInput,
} from './mediaDetailsService';

export function getSearchProvider(type: ProviderType): SearchProvider {
  switch (type) {
    case 'rawg':
      return rawgProvider;
    case 'openLibrary':
      return booksProvider;
    case 'tmdb':
      return tmdbProvider;
    case 'musicbrainz':
      return musicbrainzProvider;
    case 'bgg':
      return bggProvider;
    case 'manual':
      return manualProvider;
    default:
      return mockProvider;
  }
}

/**
 * Busca la portada más adecuada en el proveedor externo de la colección.
 */
export async function fetchCoverForProvider(
  provider: ProviderType,
  title: string,
  year?: number,
  signal?: AbortSignal
): Promise<string | undefined> {
  const cleanTitle = title.trim();
  if (!cleanTitle || provider === 'manual') {
    return undefined;
  }

  if (provider === 'tmdb') {
    return fetchMoviePoster(cleanTitle, year, signal);
  }

  if (provider === 'openLibrary') {
    const book = await fetchBookMetadata({
      title: cleanTitle,
      releaseYear: year,
      signal,
    });
    return book?.coverUrl;
  }

  const searchProvider = getSearchProvider(provider);
  const results = await searchProvider.search(cleanTitle, { signal });
  const match =
    (typeof year === 'number'
      ? results.find((r) => Boolean(r.coverUrl) && r.releaseYear === year)
      : undefined) ?? results.find((r) => Boolean(r.coverUrl));

  return match?.coverUrl;
}
