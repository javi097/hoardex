import type { ProviderType } from '@/interfaces/collection.interface';
import type {
  EnrichedMediaDetails,
  WatchProviderInfo,
} from '@/interfaces/provider.interface';
import { isMoviesOrSeriesCollection } from '@/features/collections/core/templates';
import {
  buildSteamVerticalCoverUrl,
  extractSteamAppId,
  type RawgGenre,
  type RawgPlatform,
  type RawgResponse,
  type RawgStoreEntry,
} from './rawg';
import type { TmdbMultiItem, TmdbMultiResponse } from './tmdb';
import {
  buildCommonsThumbnailUrl,
  type BoardgamesProxyResponse,
  type WikidataSparqlBindingValue,
} from './bgg';
import { normalizeBookCoverUrl } from './openLibrary';
import { searchGoogleBooks } from '@/services/booksProvider';

export interface MediaDetailsInput {
  title: string;
  subtitle?: string;
  releaseYear?: number;
  externalId?: string;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  provider?: ProviderType;
  collectionName?: string;
  collectionIcon?: string;
  meta?: Record<string, string | number | boolean>;
}

interface TmdbGenre {
  id: number;
  name: string;
}

interface TmdbWatchProviderEntry {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
}

interface TmdbWatchProvidersRegion {
  link?: string;
  flatrate?: TmdbWatchProviderEntry[];
}

interface TmdbWatchProvidersResponse {
  results?: {
    ES?: TmdbWatchProvidersRegion;
  };
}

interface TmdbCrewMember {
  name?: string;
  job?: string;
}

interface TmdbCastMember {
  name?: string;
  order?: number;
}

interface TmdbCredits {
  cast?: TmdbCastMember[];
  crew?: TmdbCrewMember[];
}

interface TmdbCreator {
  name?: string;
}

interface TmdbDetailResponse {
  id: number;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  tagline?: string | null;
  overview?: string | null;
  poster_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  genres?: TmdbGenre[];
  vote_average?: number | null;
  created_by?: TmdbCreator[];
  credits?: TmdbCredits;
  'watch/providers'?: TmdbWatchProvidersResponse;
}

interface TvMazeDetailResponse {
  id: number;
  name: string;
  premiered?: string | null;
  summary?: string | null;
  genres?: string[];
  averageRuntime?: number | null;
  rating?: { average?: number | null } | null;
  image?: { medium?: string | null; original?: string | null } | null;
}

interface RawgNamedEntity {
  id: number;
  name: string;
}

interface RawgGameDetailResponse {
  id: number;
  name: string;
  released?: string | null;
  background_image?: string | null;
  description_raw?: string | null;
  description?: string | null;
  metacritic?: number | null;
  rating?: number | null;
  platforms?: RawgPlatform[] | null;
  genres?: RawgGenre[] | null;
  developers?: RawgNamedEntity[] | null;
  publishers?: RawgNamedEntity[] | null;
  stores?: RawgStoreEntry[] | null;
}

interface OpenLibrarySearchDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  publisher?: string[];
  number_of_pages_median?: number;
  subject?: string[];
}

interface OpenLibrarySearchResponse {
  docs?: OpenLibrarySearchDoc[];
}

interface OpenLibraryWorkResponse {
  title?: string;
  description?: string | { value?: string };
  subjects?: string[];
}

interface ItunesSearchResponse {
  results?: Array<{
    collectionName?: string;
    artistName?: string;
    primaryGenreName?: string;
    trackCount?: number;
    releaseDate?: string;
    artworkUrl100?: string;
  }>;
}

interface MusicBrainzDetailResponse {
  id: string;
  title?: string;
  'primary-type'?: string;
  'first-release-date'?: string;
  'artist-credit'?: Array<{
    name?: string;
    artist?: { name?: string };
  }>;
  genres?: Array<{ name?: string }>;
  tags?: Array<{ name?: string }>;
}

interface MusicBrainzSearchResponse {
  'release-groups'?: MusicBrainzDetailResponse[];
}

interface WikidataBoardgameDetailResponse {
  results?: {
    bindings?: Array<{
      bggId?: WikidataSparqlBindingValue;
      itemLabel?: WikidataSparqlBindingValue;
      itemDescription?: WikidataSparqlBindingValue;
      creatorLabel?: WikidataSparqlBindingValue;
      pubDate?: WikidataSparqlBindingValue;
      image?: WikidataSparqlBindingValue;
      minPlayers?: WikidataSparqlBindingValue;
      maxPlayers?: WikidataSparqlBindingValue;
      playingTime?: WikidataSparqlBindingValue;
      genreLabel?: WikidataSparqlBindingValue;
    }>;
  };
}

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
const TMDB_LOGO_BASE = 'https://image.tmdb.org/t/p/w92';

const detailsCache = new Map<string, Promise<EnrichedMediaDetails>>();
const translationCache = new Map<string, string>();

/**
 * Limpia la caché en memoria del servicio de detalles y traducciones (útil en tests).
 */
export function clearMediaDetailsCache(): void {
  detailsCache.clear();
  translationCache.clear();
}

const SPANISH_ACCENT_REGEX = /[áéíóúüñ¿¡]/i;
const SPANISH_STOPWORDS_REGEX =
  /\b(el|la|los|las|un|una|unos|unas|del|al|con|por|para|que|como|sobre|entre|durante|tras|mientras|historia|vida|mundo|cuando|donde|quien|pero|sin|desde|hasta|después|antes)\b/gi;
const ENGLISH_STOPWORDS_REGEX =
  /\b(the|and|with|for|from|that|this|into|after|before|while|where|when|which|their|his|her|you|your|player|players|game|story|world|set|an|is|are|was|were|has|have|who|they|must|through|against)\b/gi;

/**
 * Heurística determinista para detectar si un texto está redactado en inglés.
 */
export function isLikelyEnglishText(text?: string | null): boolean {
  if (!text || text.trim().length < 8) return false;
  if (SPANISH_ACCENT_REGEX.test(text)) {
    return false;
  }

  const spanishMatches = text.match(SPANISH_STOPWORDS_REGEX)?.length ?? 0;
  const englishMatches = text.match(ENGLISH_STOPWORDS_REGEX)?.length ?? 0;

  return englishMatches >= 2 && englishMatches > spanishMatches;
}

/**
 * Traduce un texto al español mediante `/api/translate` con caché en memoria cuando está en inglés
 * (o cuando `force` es verdadero), devolviendo el texto original si el endpoint no responde.
 */
export async function translateToSpanishIfNeeded(
  text?: string,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<string | undefined> {
  const clean = text?.trim();
  if (!clean) return undefined;

  if (!options?.force && !isLikelyEnglishText(clean)) {
    return clean;
  }

  const cached = translationCache.get(clean);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: clean, tl: 'es' }),
      signal: options?.signal,
    });

    if (!response.ok) {
      return clean;
    }

    const data = (await response.json()) as { translatedText?: unknown };
    const translated =
      typeof data.translatedText === 'string' &&
      data.translatedText.trim().length > 0
        ? data.translatedText.trim()
        : clean;

    translationCache.set(clean, translated);
    return translated;
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    return clean;
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

/**
 * Elimina etiquetas HTML crudas y normaliza entidades comunes para mostrar sinopsis limpias.
 */
export function stripHtmlTags(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');

  const decoded = withBreaks
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');

  const cleaned = decoded
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned.length > 0 ? cleaned : undefined;
}

function parseYear(dateStr?: string | number | null): number | undefined {
  if (typeof dateStr === 'number') {
    return Number.isInteger(dateStr) && dateStr > 0 ? dateStr : undefined;
  }
  if (!dateStr || typeof dateStr !== 'string' || dateStr.length < 4) {
    return undefined;
  }
  const match = /(\d{4})/.exec(dateStr);
  if (!match) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function splitMetaList(val: unknown): string[] {
  if (typeof val !== 'string') return [];
  return val
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

/**
 * Resuelve el proveedor efectivo del ítem social a partir del proveedor de colección,
 * metadatos almacenados o pistas de la categoría.
 */
export function resolveDetailProvider(input: MediaDetailsInput): ProviderType {
  if (input.provider && input.provider !== 'manual') {
    return input.provider;
  }

  const meta = input.meta ?? {};
  const ext = input.externalId ?? '';

  if (
    typeof meta.tmdbId === 'number' ||
    typeof meta.tmdbId === 'string' ||
    typeof meta.tvmazeId === 'number' ||
    meta.source === 'letterboxd' ||
    Boolean(meta.letterboxdUri) ||
    ext.startsWith('tmdb:') ||
    ext.startsWith('tvmaze:')
  ) {
    return 'tmdb';
  }
  if (typeof meta.rawgId === 'number' || typeof meta.steamAppId === 'string') {
    return 'rawg';
  }
  if (typeof meta.openLibraryKey === 'string' || ext.startsWith('/works/')) {
    return 'openLibrary';
  }
  if (typeof meta.musicbrainzId === 'string' || ext.startsWith('mb:')) {
    return 'musicbrainz';
  }
  if (
    typeof meta.bggId === 'string' ||
    meta.source === 'bgg' ||
    meta.source === 'wikidata'
  ) {
    return 'bgg';
  }

  if (
    isMoviesOrSeriesCollection({
      name: input.collectionName ?? '',
      icon: input.collectionIcon ?? '',
      provider: input.provider ?? 'manual',
    })
  ) {
    return 'tmdb';
  }

  const icon = input.collectionIcon ?? '';
  if (icon === 'Gamepad2') return 'rawg';
  if (icon === 'BookOpen') return 'openLibrary';
  if (icon === 'Disc3') return 'musicbrainz';
  if (icon === 'Dice5') return 'bgg';

  return 'manual';
}

/**
 * Construye una ficha de respaldo segura con los datos ya presentes en el ítem/evento.
 */
export function buildFallbackDetails(
  input: MediaDetailsInput,
  providerOverride?: ProviderType
): EnrichedMediaDetails {
  const provider = providerOverride ?? resolveDetailProvider(input);
  const meta = input.meta ?? {};

  const platforms = splitMetaList(meta.platforms);
  const genres = splitMetaList(meta.genres);
  const creatorOrStudio =
    typeof meta.authors === 'string'
      ? meta.authors
      : typeof meta.artist === 'string'
        ? meta.artist
        : typeof meta.creator === 'string'
          ? meta.creator
          : typeof meta.developer === 'string'
            ? meta.developer
            : provider === 'openLibrary' ||
                provider === 'musicbrainz' ||
                provider === 'bgg'
              ? input.subtitle
              : undefined;

  const publisher =
    typeof meta.publisher === 'string' ? meta.publisher : undefined;

  let durationOrLength: string | undefined;
  if (typeof meta.pages === 'number' && meta.pages > 0) {
    durationOrLength = `${meta.pages} páginas`;
  } else if (typeof meta.runtime === 'number' && meta.runtime > 0) {
    durationOrLength = `${meta.runtime} min`;
  }

  let averageRating: number | undefined;
  let ratingScale: 5 | 10 | undefined;
  let ratingSource: EnrichedMediaDetails['ratingSource'];
  if (typeof meta.tmdbRating === 'number' && meta.tmdbRating > 0) {
    averageRating = meta.tmdbRating;
    ratingScale = 10;
    ratingSource = 'TMDB';
  } else if (typeof meta.tvmazeRating === 'number' && meta.tvmazeRating > 0) {
    averageRating = meta.tvmazeRating;
    ratingScale = 10;
    ratingSource = 'TVMaze';
  } else if (typeof meta.rating === 'number' && meta.rating > 0) {
    averageRating = meta.rating;
    ratingScale = 5;
    if (provider === 'rawg') {
      ratingSource = 'RAWG';
    }
  }

  const tags: string[] = [];
  if (typeof meta.releaseType === 'string') {
    tags.push(meta.releaseType);
  }

  return {
    source: 'fallback',
    provider,
    title: input.title,
    posterUrl: input.coverUrl,
    fallbackPosterUrl:
      input.fallbackCoverUrl ??
      (typeof meta.fallbackCoverUrl === 'string'
        ? meta.fallbackCoverUrl
        : undefined),
    releaseYear: parseYear(input.releaseYear),
    synopsis:
      typeof meta.synopsis === 'string'
        ? stripHtmlTags(meta.synopsis)
        : undefined,
    genres,
    platforms,
    watchProviders: [],
    cast: [],
    creatorOrStudio,
    publisher,
    durationOrLength,
    averageRating,
    ratingScale,
    ratingSource,
    metacriticScore:
      typeof meta.metacritic === 'number' ? meta.metacritic : undefined,
    tags,
  };
}

function parseTmdbRef(input: MediaDetailsInput): {
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
} {
  const meta = input.meta ?? {};
  const ext = input.externalId ?? '';
  const match = /^tmdb:(movie|tv):(\d+)$/i.exec(ext);
  if (match) {
    return {
      mediaType: match[1].toLowerCase() as 'movie' | 'tv',
      tmdbId: Number.parseInt(match[2], 10),
    };
  }

  const rawId = meta.tmdbId;
  const tmdbId =
    typeof rawId === 'number'
      ? rawId
      : typeof rawId === 'string' && /^\d+$/.test(rawId)
        ? Number.parseInt(rawId, 10)
        : undefined;
  const mediaType =
    meta.mediaType === 'movie' || meta.mediaType === 'tv'
      ? meta.mediaType
      : undefined;

  return { tmdbId, mediaType };
}

function extractEsWatchProviders(
  providersData?: TmdbWatchProvidersResponse
): { watchProviders: WatchProviderInfo[]; watchLink?: string } {
  const esRegion = providersData?.results?.ES;
  if (!esRegion) {
    return { watchProviders: [] };
  }

  const seen = new Set<number>();
  const flatrate = [...(esRegion.flatrate ?? [])].sort(
    (a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999)
  );

  const watchProviders: WatchProviderInfo[] = [];
  for (const entry of flatrate) {
    if (!entry.provider_id || !entry.provider_name || seen.has(entry.provider_id)) {
      continue;
    }
    seen.add(entry.provider_id);
    watchProviders.push({
      providerId: entry.provider_id,
      providerName: entry.provider_name,
      logoUrl: entry.logo_path
        ? `${TMDB_LOGO_BASE}${entry.logo_path}`
        : undefined,
    });
  }

  return {
    watchProviders,
    watchLink: esRegion.link,
  };
}

function pickBestTmdbMatch(
  items: TmdbMultiItem[],
  releaseYear?: number
): TmdbMultiItem | undefined {
  const mediaItems = items.filter(
    (item) => item.media_type === 'movie' || item.media_type === 'tv'
  );
  if (mediaItems.length === 0) return undefined;

  if (releaseYear) {
    const exactYearMatch = mediaItems.find((item) => {
      const y = parseYear(item.release_date ?? item.first_air_date);
      return y === releaseYear;
    });
    if (exactYearMatch) return exactYearMatch;
  }

  return mediaItems[0];
}

async function fetchTmdbDetails(
  input: MediaDetailsInput,
  fallback: EnrichedMediaDetails,
  signal?: AbortSignal
): Promise<EnrichedMediaDetails> {
  const apiKey = (import.meta.env.VITE_TMDB_API_KEY as string | undefined)?.trim();
  const ext = input.externalId ?? '';
  const tvmazeIdFromExt = /^tvmaze:(\d+)$/i.exec(ext)?.[1];
  const tvmazeId =
    typeof input.meta?.tvmazeId === 'number'
      ? input.meta.tvmazeId
      : tvmazeIdFromExt
        ? Number.parseInt(tvmazeIdFromExt, 10)
        : undefined;

  if (apiKey) {
    const encodedKey = encodeURIComponent(apiKey);
    let { tmdbId, mediaType } = parseTmdbRef(input);

    if (!tmdbId || !mediaType) {
      const searchUrl = `https://api.themoviedb.org/3/search/multi?api_key=${encodedKey}&language=es-ES&query=${encodeURIComponent(
        input.title.trim()
      )}&include_adult=false`;
      const searchRes = await fetch(searchUrl, { signal });
      if (searchRes.ok) {
        const searchData = (await searchRes.json()) as TmdbMultiResponse;
        const best = pickBestTmdbMatch(
          searchData.results ?? [],
          input.releaseYear
        );
        if (best && (best.media_type === 'movie' || best.media_type === 'tv')) {
          tmdbId = best.id;
          mediaType = best.media_type;
        }
      }
    }

    if (tmdbId && mediaType) {
      const detailUrl = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${encodedKey}&language=es-ES&append_to_response=credits`;
      const providersUrl = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}/watch/providers?api_key=${encodedKey}`;

      const [detailRes, providersRes] = await Promise.all([
        fetch(detailUrl, { signal }),
        fetch(providersUrl, { signal }).catch(() => null),
      ]);

      if (detailRes.ok) {
        const detail = (await detailRes.json()) as TmdbDetailResponse;
        let providersData: TmdbWatchProvidersResponse | undefined =
          detail['watch/providers'];

        if (providersRes && providersRes.ok) {
          providersData =
            (await providersRes.json()) as TmdbWatchProvidersResponse;
        }

        const isMovie = mediaType === 'movie';
        let rawOverview = detail.overview?.trim() || '';
        let rawTagline = detail.tagline?.trim() || '';
        let forceTranslateOverview = false;

        if (!rawOverview) {
          const enDetailUrl = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${encodedKey}&language=en-US`;
          const enRes = await fetch(enDetailUrl, { signal }).catch(() => null);
          if (enRes && enRes.ok) {
            const enDetail = (await enRes.json()) as TmdbDetailResponse;
            if (enDetail.overview?.trim()) {
              rawOverview = enDetail.overview.trim();
              forceTranslateOverview = true;
            }
            if (!rawTagline && enDetail.tagline?.trim()) {
              rawTagline = enDetail.tagline.trim();
            }
          }
        }

        const [translatedSynopsis, translatedTagline] = await Promise.all([
          translateToSpanishIfNeeded(rawOverview || undefined, {
            force: forceTranslateOverview,
            signal,
          }),
          translateToSpanishIfNeeded(rawTagline || undefined, { signal }),
        ]);

        const localizedTitle =
          (isMovie ? detail.title : detail.name)?.trim() || input.title;
        const rawOriginal = (
          isMovie ? detail.original_title : detail.original_name
        )?.trim();
        const originalTitle =
          rawOriginal &&
          rawOriginal.toLowerCase() !== localizedTitle.toLowerCase()
            ? rawOriginal
            : undefined;

        const year =
          parseYear(isMovie ? detail.release_date : detail.first_air_date) ??
          fallback.releaseYear;
        const posterUrl = detail.poster_path
          ? `${TMDB_IMAGE_BASE}${detail.poster_path}`
          : fallback.posterUrl;

        let durationOrLength = fallback.durationOrLength;
        if (isMovie && typeof detail.runtime === 'number' && detail.runtime > 0) {
          durationOrLength = `${detail.runtime} min`;
        } else if (!isMovie && typeof detail.number_of_seasons === 'number' && detail.number_of_seasons > 0) {
          const seasonsLabel =
            detail.number_of_seasons === 1 ? '1 temporada' : `${detail.number_of_seasons} temporadas`;
          durationOrLength =
            typeof detail.number_of_episodes === 'number' && detail.number_of_episodes > 0
              ? `${seasonsLabel} · ${detail.number_of_episodes} ep.`
              : seasonsLabel;
        }

        const crewList = detail.credits?.crew ?? [];
        const directors = uniqueStrings(
          crewList
            .filter((member) => member.job === 'Director' && member.name)
            .map((member) => member.name ?? '')
        );
        const creators = uniqueStrings(
          (detail.created_by ?? []).map((creator) => creator.name ?? '')
        );
        const directorOrCreator = isMovie
          ? directors.slice(0, 2).join(', ') || undefined
          : creators.slice(0, 2).join(', ') ||
            directors.slice(0, 2).join(', ') ||
            undefined;

        const cast = uniqueStrings(
          (detail.credits?.cast ?? [])
            .slice()
            .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
            .slice(0, 6)
            .map((actor) => actor.name ?? '')
        );

        const { watchProviders, watchLink } =
          extractEsWatchProviders(providersData);

        return {
          ...fallback,
          source: 'api',
          provider: 'tmdb',
          title: localizedTitle,
          originalTitle,
          tagline: translatedTagline,
          posterUrl,
          releaseYear: year,
          synopsis: translatedSynopsis ?? fallback.synopsis,
          genres: uniqueStrings(
            detail.genres?.map((g) => g.name) ?? fallback.genres
          ),
          directorOrCreator,
          cast,
          durationOrLength,
          averageRating:
            typeof detail.vote_average === 'number' && detail.vote_average > 0
              ? Number(detail.vote_average.toFixed(1))
              : fallback.averageRating,
          ratingScale:
            typeof detail.vote_average === 'number' && detail.vote_average > 0
              ? 10
              : fallback.ratingScale,
          ratingSource:
            typeof detail.vote_average === 'number' && detail.vote_average > 0
              ? 'TMDB'
              : fallback.ratingSource,
          watchProviders,
          watchLink,
          tags: [isMovie ? 'Película' : 'Serie'],
        };
      }
    }
  }

  // Fallback a TVMaze si no hay TMDB key o si es una serie de TVMaze
  const tvmazeUrl = tvmazeId
    ? `https://api.tvmaze.com/shows/${tvmazeId}`
    : `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(
        input.title.trim()
      )}`;
  const tvRes = await fetch(tvmazeUrl, { signal });
  if (tvRes.ok) {
    const show = (await tvRes.json()) as TvMazeDetailResponse;
    const rawCover = show.image?.original ?? show.image?.medium ?? undefined;
    const posterUrl = rawCover
      ? rawCover.replace(/^http:\/\//i, 'https://')
      : fallback.posterUrl;
    const avgRating =
      typeof show.rating?.average === 'number' && show.rating.average > 0
        ? Number(show.rating.average.toFixed(1))
        : fallback.averageRating;
    const cleanTvSynopsis = stripHtmlTags(show.summary);
    const translatedTvSynopsis = await translateToSpanishIfNeeded(
      cleanTvSynopsis,
      { signal }
    );

    return {
      ...fallback,
      source: 'api',
      provider: 'tmdb',
      title: show.name || fallback.title,
      posterUrl,
      releaseYear: parseYear(show.premiered) ?? fallback.releaseYear,
      synopsis: translatedTvSynopsis ?? fallback.synopsis,
      genres: uniqueStrings(show.genres ?? fallback.genres),
      durationOrLength:
        typeof show.averageRuntime === 'number' && show.averageRuntime > 0
          ? `${show.averageRuntime} min / ep.`
          : fallback.durationOrLength,
      averageRating: avgRating,
      ratingScale: avgRating ? 10 : fallback.ratingScale,
      ratingSource: avgRating ? 'TVMaze' : fallback.ratingSource,
      tags: ['Serie'],
    };
  }

  return fallback;
}

async function fetchRawgDetails(
  input: MediaDetailsInput,
  fallback: EnrichedMediaDetails,
  signal?: AbortSignal
): Promise<EnrichedMediaDetails> {
  const apiKey = (import.meta.env.VITE_RAWG_API_KEY as string | undefined)?.trim();
  if (!apiKey) {
    return fallback;
  }

  const encodedKey = encodeURIComponent(apiKey);
  const meta = input.meta ?? {};
  let rawgId: number | undefined =
    typeof meta.rawgId === 'number'
      ? meta.rawgId
      : typeof meta.rawgId === 'string' && /^\d+$/.test(meta.rawgId)
        ? Number.parseInt(meta.rawgId, 10)
        : input.externalId && /^\d+$/.test(input.externalId)
          ? Number.parseInt(input.externalId, 10)
          : undefined;

  if (!rawgId) {
    const searchUrl = `https://api.rawg.io/api/games?key=${encodedKey}&search=${encodeURIComponent(
      input.title.trim()
    )}&page_size=5`;
    const searchRes = await fetch(searchUrl, { signal });
    if (searchRes.ok) {
      const searchData = (await searchRes.json()) as RawgResponse;
      const results = searchData.results ?? [];
      const yearMatch = input.releaseYear
        ? results.find((g) => parseYear(g.released) === input.releaseYear)
        : undefined;
      rawgId = (yearMatch ?? results[0])?.id;
    }
  }

  if (!rawgId) {
    return fallback;
  }

  const detailUrl = `https://api.rawg.io/api/games/${rawgId}?key=${encodedKey}`;
  const detailRes = await fetch(detailUrl, { signal });
  if (!detailRes.ok) {
    return fallback;
  }

  const game = (await detailRes.json()) as RawgGameDetailResponse;
  const platforms = uniqueStrings(
    game.platforms?.map((p) => p.platform.name) ?? fallback.platforms
  );
  const genres = uniqueStrings(
    game.genres?.map((g) => g.name) ?? fallback.genres
  );
  const developers =
    game.developers?.map((d) => d.name).filter(Boolean) ?? [];
  const publishers =
    game.publishers?.map((p) => p.name).filter(Boolean) ?? [];
  const creatorOrStudio =
    developers.length > 0
      ? developers.join(', ')
      : publishers.length > 0
        ? publishers.join(', ')
        : fallback.creatorOrStudio;

  const steamAppId =
    (typeof meta.steamAppId === 'string' ? meta.steamAppId : undefined) ??
    extractSteamAppId(game.stores);
  const rawgBg = game.background_image || undefined;
  const posterUrl =
    fallback.posterUrl ??
    (steamAppId ? buildSteamVerticalCoverUrl(steamAppId) : rawgBg);
  const rawSynopsis = stripHtmlTags(
    game.description_raw || game.description
  );
  const translatedSynopsis = await translateToSpanishIfNeeded(rawSynopsis, {
    signal,
  });

  return {
    ...fallback,
    source: 'api',
    provider: 'rawg',
    title: game.name || fallback.title,
    posterUrl,
    fallbackPosterUrl: fallback.fallbackPosterUrl ?? rawgBg,
    releaseYear: parseYear(game.released) ?? fallback.releaseYear,
    synopsis: translatedSynopsis ?? fallback.synopsis,
    platforms,
    genres,
    creatorOrStudio,
    publisher: publishers[0] ?? fallback.publisher,
    metacriticScore:
      typeof game.metacritic === 'number' && game.metacritic > 0
        ? game.metacritic
        : fallback.metacriticScore,
    averageRating:
      typeof game.rating === 'number' && game.rating > 0
        ? Number(game.rating.toFixed(1))
        : fallback.averageRating,
    ratingScale:
      typeof game.rating === 'number' && game.rating > 0
        ? 5
        : fallback.ratingScale,
    ratingSource:
      typeof game.rating === 'number' && game.rating > 0
        ? 'RAWG'
        : fallback.ratingSource,
  };
}

async function fetchOpenLibraryDetails(
  input: MediaDetailsInput,
  fallback: EnrichedMediaDetails,
  signal?: AbortSignal
): Promise<EnrichedMediaDetails> {
  const isbn =
    typeof input.meta?.isbn13 === 'string'
      ? input.meta.isbn13
      : typeof input.meta?.isbn === 'string'
        ? input.meta.isbn
        : undefined;
  const authorHint =
    typeof input.meta?.authors === 'string'
      ? input.meta.authors
      : input.subtitle;

  let synopsis = fallback.synopsis;
  let genres = [...fallback.genres];
  let durationOrLength = fallback.durationOrLength;
  let creatorOrStudio = fallback.creatorOrStudio ?? authorHint;
  let publisher = fallback.publisher;
  let releaseYear = fallback.releaseYear;
  let posterUrl = normalizeBookCoverUrl(fallback.posterUrl) ?? fallback.posterUrl;
  let hasGoogleData = false;

  // 1. Google Books como fuente principal de ficha y portada
  try {
    const gbQuery = isbn
      ? `isbn:${isbn.replace(/[^0-9Xx]/g, '')}`
      : [input.title.trim(), authorHint?.split(',')[0]?.trim()]
          .filter(Boolean)
          .join(' ');
    const gbResults = gbQuery
      ? await searchGoogleBooks(gbQuery, signal, { maxResults: 3 })
      : [];
    const gbMatch =
      gbResults.find(
        (candidate) =>
          Boolean(candidate.coverUrl) &&
          typeof candidate.meta?.synopsis === 'string'
      ) ??
      gbResults.find((candidate) => Boolean(candidate.coverUrl)) ??
      gbResults[0];

    if (gbMatch) {
      hasGoogleData = true;
      if (!synopsis && typeof gbMatch.meta?.synopsis === 'string') {
        synopsis = stripHtmlTags(gbMatch.meta.synopsis) ?? gbMatch.meta.synopsis;
      }
      if (!creatorOrStudio && gbMatch.subtitle) {
        creatorOrStudio = gbMatch.subtitle;
      }
      if (!publisher && typeof gbMatch.meta?.publisher === 'string') {
        publisher = gbMatch.meta.publisher;
      }
      if (
        !durationOrLength &&
        typeof gbMatch.meta?.pages === 'number' &&
        gbMatch.meta.pages > 0
      ) {
        durationOrLength = `${gbMatch.meta.pages} páginas`;
      }
      if (genres.length === 0 && typeof gbMatch.meta?.genres === 'string') {
        genres = uniqueStrings(splitMetaList(gbMatch.meta.genres).slice(0, 4));
      }
      releaseYear = releaseYear ?? gbMatch.releaseYear;
      posterUrl = posterUrl ?? normalizeBookCoverUrl(gbMatch.coverUrl);
    }
  } catch (err: unknown) {
    if (isAbortError(err)) {
      throw err;
    }
  }

  // 2. Complementar con Open Library si aún faltan sinopsis, géneros o portada
  let workKey =
    typeof input.meta?.openLibraryKey === 'string'
      ? input.meta.openLibraryKey
      : input.externalId?.startsWith('/works/')
        ? input.externalId
        : undefined;

  let docMatch: OpenLibrarySearchDoc | undefined;
  let workData: OpenLibraryWorkResponse | undefined;

  const needsOpenLibrary =
    Boolean(workKey) || !synopsis || genres.length === 0 || !posterUrl;

  if (needsOpenLibrary) {
    if (!workKey) {
      const searchUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(
        input.title.trim()
      )}&limit=3&fields=key,title,author_name,first_publish_year,cover_i,publisher,number_of_pages_median,subject`;
      const searchRes = await fetch(searchUrl, { signal }).catch(() => null);
      if (searchRes && searchRes.ok) {
        const data = (await searchRes.json()) as OpenLibrarySearchResponse;
        const docs = data.docs ?? [];
        docMatch =
          (input.releaseYear
            ? docs.find((d) => d.first_publish_year === input.releaseYear)
            : undefined) ?? docs[0];
        workKey = docMatch?.key;
      }
    }

    if (workKey) {
      const normalizedKey = workKey.startsWith('/') ? workKey : `/${workKey}`;
      const workRes = await fetch(`https://openlibrary.org${normalizedKey}.json`, {
        signal,
      }).catch(() => null);
      if (workRes && workRes.ok) {
        workData = (await workRes.json()) as OpenLibraryWorkResponse;
      }
    }

    const rawWorkDesc =
      typeof workData?.description === 'string'
        ? workData.description
        : workData?.description?.value;
    synopsis = synopsis ?? stripHtmlTags(rawWorkDesc);
    if (genres.length === 0) {
      genres = uniqueStrings(
        (workData?.subjects ?? docMatch?.subject ?? []).slice(0, 5)
      );
    }
    durationOrLength =
      durationOrLength ??
      (typeof docMatch?.number_of_pages_median === 'number' &&
      docMatch.number_of_pages_median > 0
        ? `${docMatch.number_of_pages_median} páginas`
        : undefined);
    creatorOrStudio =
      creatorOrStudio ??
      (docMatch?.author_name && docMatch.author_name.length > 0
        ? docMatch.author_name.join(', ')
        : undefined);
    publisher = publisher ?? docMatch?.publisher?.[0];
    releaseYear = releaseYear ?? parseYear(docMatch?.first_publish_year);
    posterUrl =
      posterUrl ??
      (typeof docMatch?.cover_i === 'number' && docMatch.cover_i > 0
        ? normalizeBookCoverUrl(
            `https://covers.openlibrary.org/b/id/${docMatch.cover_i}-L.jpg`
          )
        : undefined);
  }

  const translatedBookSynopsis = await translateToSpanishIfNeeded(synopsis, {
    signal,
  });

  const hasApiData = Boolean(
    hasGoogleData ||
      workData ||
      docMatch ||
      translatedBookSynopsis ||
      genres.length > 0
  );

  return {
    ...fallback,
    source: hasApiData ? 'api' : 'fallback',
    provider: 'openLibrary',
    posterUrl,
    releaseYear,
    synopsis: translatedBookSynopsis ?? fallback.synopsis,
    genres: genres.length > 0 ? genres : fallback.genres,
    creatorOrStudio,
    publisher,
    durationOrLength,
  };
}

async function fetchMusicDetails(
  input: MediaDetailsInput,
  fallback: EnrichedMediaDetails,
  signal?: AbortSignal
): Promise<EnrichedMediaDetails> {
  const mbId =
    typeof input.meta?.musicbrainzId === 'string'
      ? input.meta.musicbrainzId
      : input.externalId?.startsWith('mb:')
        ? input.externalId.slice(3)
        : undefined;

  let artist = fallback.creatorOrStudio;
  let releaseYear = fallback.releaseYear;
  let genres = [...fallback.genres];
  let tags = [...fallback.tags];
  let durationOrLength = fallback.durationOrLength;
  let posterUrl = fallback.posterUrl;
  let hasApiData = false;

  // 1. iTunes Search (rápido y con CORS abierto para género, pistas y año)
  const term = artist ? `${input.title} ${artist}` : input.title;
  const itunesRes = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(
      term.trim()
    )}&entity=album&limit=3&country=es`,
    { signal }
  ).catch(() => null);

  if (itunesRes && itunesRes.ok) {
    const itunesData = (await itunesRes.json()) as ItunesSearchResponse;
    const album = itunesData.results?.[0];
    if (album) {
      hasApiData = true;
      artist = artist ?? album.artistName;
      releaseYear = releaseYear ?? parseYear(album.releaseDate);
      if (album.primaryGenreName) {
        genres = uniqueStrings([...genres, album.primaryGenreName]);
      }
      if (typeof album.trackCount === 'number' && album.trackCount > 0) {
        durationOrLength = `${album.trackCount} pistas`;
      }
      if (!posterUrl && album.artworkUrl100) {
        posterUrl = album.artworkUrl100.replace('100x100bb', '600x600bb');
      }
    }
  }

  // 2. MusicBrainz por ID o búsqueda si falta artista/etiquetas
  if (mbId || !hasApiData) {
    const mbUrl = mbId
      ? `https://musicbrainz.org/ws/2/release-group/${encodeURIComponent(
          mbId
        )}?inc=artists+genres+tags&fmt=json`
      : `https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(
          input.title.trim()
        )}&fmt=json&limit=3`;

    const mbRes = await fetch(mbUrl, {
      headers: { Accept: 'application/json' },
      signal,
    }).catch(() => null);

    if (mbRes && mbRes.ok) {
      const rawJson = (await mbRes.json()) as
        | MusicBrainzDetailResponse
        | MusicBrainzSearchResponse;
      const rg =
        'release-groups' in rawJson
          ? rawJson['release-groups']?.[0]
          : (rawJson as MusicBrainzDetailResponse);

      if (rg && rg.id) {
        hasApiData = true;
        const mbArtists = (rg['artist-credit'] ?? [])
          .map((c) => c.name ?? c.artist?.name ?? '')
          .filter(Boolean);
        if (!artist && mbArtists.length > 0) {
          artist = mbArtists.join(', ');
        }
        releaseYear = releaseYear ?? parseYear(rg['first-release-date']);
        const mbGenres = (rg.genres ?? [])
          .map((g) => g.name ?? '')
          .filter(Boolean);
        const mbTags = (rg.tags ?? [])
          .map((t) => t.name ?? '')
          .filter(Boolean)
          .slice(0, 5);
        genres = uniqueStrings([...genres, ...mbGenres]);
        tags = uniqueStrings([
          ...tags,
          ...(rg['primary-type'] ? [rg['primary-type']] : []),
          ...mbTags,
        ]);
        if (!posterUrl) {
          posterUrl = `https://coverartarchive.org/release-group/${encodeURIComponent(
            rg.id
          )}/front-500`;
        }
      }
    }
  }

  return {
    ...fallback,
    source: hasApiData ? 'api' : 'fallback',
    provider: 'musicbrainz',
    posterUrl,
    releaseYear,
    creatorOrStudio: artist,
    durationOrLength,
    genres,
    tags,
  };
}

function buildBoardgameDetailSparql(query: string, bggId?: string): string {
  const safeQuery = query.trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const idFilter = bggId
    ? `FILTER(STR(?bggId) = "${bggId.replace(/"/g, '')}")`
    : '';
  return `
SELECT DISTINCT ?bggId ?itemLabel ?itemDescription ?creatorLabel ?pubDate ?image ?minPlayers ?maxPlayers ?playingTime ?genreLabel WHERE {
  SERVICE wikibase:mwapi {
    bd:serviceParam wikibase:api "EntitySearch" .
    bd:serviceParam wikibase:endpoint "www.wikidata.org" .
    bd:serviceParam mwapi:search "${safeQuery}" .
    bd:serviceParam mwapi:language "en" .
    ?item wikibase:apiOutputItem mwapi:item .
  }
  ?item wdt:P31/wdt:P279* wd:Q131436 .
  ?item wdt:P2339 ?bggId .
  ${idFilter}
  OPTIONAL { ?item wdt:P287 ?designer . }
  OPTIONAL { ?item wdt:P123 ?publisher . }
  BIND(COALESCE(?designer, ?publisher) AS ?creator)
  OPTIONAL { ?item wdt:P577 ?pubDate . }
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?item wdt:P1872 ?minPlayers . }
  OPTIONAL { ?item wdt:P1873 ?maxPlayers . }
  OPTIONAL { ?item wdt:P2047 ?playingTime . }
  OPTIONAL { ?item wdt:P136 ?genre . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en" . }
}
LIMIT 5
`.trim();
}

async function fetchBoardgameDetails(
  input: MediaDetailsInput,
  fallback: EnrichedMediaDetails,
  signal?: AbortSignal
): Promise<EnrichedMediaDetails> {
  const bggId =
    typeof input.meta?.bggId === 'string'
      ? input.meta.bggId
      : input.externalId && /^\d+$/.test(input.externalId)
        ? input.externalId
        : undefined;

  let durationOrLength = fallback.durationOrLength;
  let creatorOrStudio = fallback.creatorOrStudio;
  let releaseYear = fallback.releaseYear;
  let posterUrl = fallback.posterUrl;
  let synopsis = fallback.synopsis;
  let genres = [...fallback.genres];
  let hasApiData = false;

  const token = (
    import.meta.env.VITE_BGG_API_TOKEN as string | undefined
  )?.trim();

  if (token) {
    const bggRes = await fetch(
      `/api/boardgames?q=${encodeURIComponent(input.title.trim())}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      }
    ).catch(() => null);
    if (bggRes && bggRes.ok) {
      const data = (await bggRes.json()) as BoardgamesProxyResponse;
      const match =
        (bggId ? data.items?.find((it) => it.id === bggId) : undefined) ??
        data.items?.[0];
      if (match) {
        hasApiData = true;
        posterUrl = posterUrl ?? match.coverUrl;
        releaseYear = releaseYear ?? match.releaseYear;
        if (match.subtitle && match.subtitle !== 'Juego de mesa') {
          durationOrLength = durationOrLength ?? match.subtitle;
        }
      }
    }
  }

  // Enriquecer vía Wikidata estructurada (descripción, jugadores, duración y géneros)
  const sparql = buildBoardgameDetailSparql(input.title, bggId);
  const wikiRes = await fetch(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(
      sparql
    )}`,
    {
      headers: { Accept: 'application/sparql-results+json' },
      signal,
    }
  ).catch(() => null);

  if (wikiRes && wikiRes.ok) {
    const data = (await wikiRes.json()) as WikidataBoardgameDetailResponse;
    const bindings = data.results?.bindings ?? [];
    const first = bindings[0];
    if (first) {
      hasApiData = true;
      const wikiDesc = first.itemDescription?.value?.trim();
      if (wikiDesc && !synopsis) {
        synopsis = wikiDesc;
      }
      const wikiCreator = first.creatorLabel?.value?.trim();
      if (wikiCreator && !/^Q\d+$/.test(wikiCreator)) {
        creatorOrStudio = creatorOrStudio ?? wikiCreator;
      }
      releaseYear = releaseYear ?? parseYear(first.pubDate?.value);
      posterUrl = posterUrl ?? buildCommonsThumbnailUrl(first.image?.value);

      const minP = first.minPlayers?.value;
      const maxP = first.maxPlayers?.value;
      const playMin = first.playingTime?.value;
      const parts: string[] = [];
      if (minP && maxP) {
        parts.push(minP === maxP ? `${minP} jug.` : `${minP}-${maxP} jug.`);
      } else if (minP) {
        parts.push(`${minP}+ jug.`);
      }
      if (playMin) {
        parts.push(`${playMin} min`);
      }
      if (parts.length > 0) {
        durationOrLength = parts.join(' · ');
      }

      const wikiGenres = bindings
        .map((b) => b.genreLabel?.value?.trim() ?? '')
        .filter((g) => Boolean(g) && !/^Q\d+$/.test(g));
      genres = uniqueStrings([...genres, ...wikiGenres]);
    }
  }

  const translatedBggSynopsis = await translateToSpanishIfNeeded(synopsis, {
    signal,
  });

  return {
    ...fallback,
    source: hasApiData ? 'api' : 'fallback',
    provider: 'bgg',
    posterUrl,
    releaseYear,
    synopsis: translatedBggSynopsis ?? fallback.synopsis,
    creatorOrStudio,
    durationOrLength,
    genres,
  };
}

async function resolveMediaDetailsUncached(
  input: MediaDetailsInput,
  provider: ProviderType,
  signal?: AbortSignal
): Promise<EnrichedMediaDetails> {
  const fallback = buildFallbackDetails(input, provider);
  if (!input.title.trim() || provider === 'manual') {
    return fallback;
  }

  try {
    switch (provider) {
      case 'tmdb':
        return await fetchTmdbDetails(input, fallback, signal);
      case 'rawg':
        return await fetchRawgDetails(input, fallback, signal);
      case 'openLibrary':
        return await fetchOpenLibraryDetails(input, fallback, signal);
      case 'musicbrainz':
        return await fetchMusicDetails(input, fallback, signal);
      case 'bgg':
        return await fetchBoardgameDetails(input, fallback, signal);
      default:
        return fallback;
    }
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    return fallback;
  }
}

/**
 * Carga bajo demanda los detalles enriquecidos de un ítem usando caché en memoria
 * y devolviendo siempre un respaldo seguro si la API falla o el ítem es manual.
 */
export async function fetchEnrichedMediaDetails(
  input: MediaDetailsInput,
  options?: { signal?: AbortSignal }
): Promise<EnrichedMediaDetails> {
  const provider = resolveDetailProvider(input);
  const cacheKey = `${provider}:${
    input.externalId?.trim() || input.title.trim().toLowerCase()
  }:${input.releaseYear ?? ''}`;

  const existing = detailsCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const requestPromise = resolveMediaDetailsUncached(
    input,
    provider,
    options?.signal
  ).catch((error) => {
    detailsCache.delete(cacheKey);
    throw error;
  });

  detailsCache.set(cacheKey, requestPromise);
  return requestPromise;
}
