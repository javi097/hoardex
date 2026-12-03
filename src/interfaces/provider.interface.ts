export interface SearchResult {
  externalId: string;
  title: string;
  subtitle?: string;
  releaseYear?: number;
  coverUrl?: string;
  meta: Record<string, string | number | boolean>;
}

export interface SearchOptions {
  signal?: AbortSignal;
}

export interface SearchProvider {
  search(query: string, options?: SearchOptions): Promise<SearchResult[]>;
}

export interface WatchProviderInfo {
  providerId: number;
  providerName: string;
  logoUrl?: string;
}

export interface EnrichedMediaDetails {
  source: 'api' | 'fallback';
  provider: string;
  title: string;
  originalTitle?: string;
  tagline?: string;
  posterUrl?: string;
  fallbackPosterUrl?: string;
  releaseYear?: number;
  synopsis?: string;
  genres: string[];
  platforms: string[];
  watchProviders: WatchProviderInfo[];
  watchLink?: string;
  directorOrCreator?: string;
  cast: string[];
  creatorOrStudio?: string;
  publisher?: string;
  durationOrLength?: string;
  averageRating?: number;
  ratingScale?: 5 | 10;
  ratingSource?: 'TMDB' | 'TVMaze' | 'RAWG';
  metacriticScore?: number;
  tags: string[];
}
