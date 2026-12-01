import type { ProviderType } from '@/interfaces/collection.interface';
import type { SearchProvider } from '@/interfaces/provider.interface';
import { bggProvider } from './bgg';
import { manualProvider } from './manual';
import { mockProvider } from './mock';
import { musicbrainzProvider } from './musicbrainz';
import { openLibraryProvider } from './openLibrary';
import { rawgProvider } from './rawg';
import { tmdbProvider } from './tmdb';

export { bggProvider } from './bgg';
export { manualProvider } from './manual';
export { mockProvider } from './mock';
export { musicbrainzProvider } from './musicbrainz';
export { openLibraryProvider } from './openLibrary';
export { rawgProvider } from './rawg';
export { tmdbProvider } from './tmdb';

export function getSearchProvider(type: ProviderType): SearchProvider {
  switch (type) {
    case 'rawg':
      return rawgProvider;
    case 'openLibrary':
      return openLibraryProvider;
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
