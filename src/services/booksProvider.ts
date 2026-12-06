import type {
  SearchOptions,
  SearchProvider,
  SearchResult,
} from '@/interfaces/provider.interface';
import {
  normalizeBookCoverUrl,
  openLibraryProvider,
} from '@/providers/openLibrary';

export { normalizeBookCoverUrl };

export interface GoogleBooksIndustryIdentifier {
  type?: string;
  identifier?: string;
}

export interface GoogleBooksImageLinks {
  extraLarge?: string;
  large?: string;
  medium?: string;
  small?: string;
  thumbnail?: string;
  smallThumbnail?: string;
}

export interface GoogleBooksVolumeInfo {
  title?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  industryIdentifiers?: GoogleBooksIndustryIdentifier[];
  pageCount?: number;
  categories?: string[];
  imageLinks?: GoogleBooksImageLinks;
  language?: string;
}

export interface GoogleBooksVolume {
  id: string;
  volumeInfo?: GoogleBooksVolumeInfo;
}

export interface GoogleBooksResponse {
  totalItems?: number;
  items?: GoogleBooksVolume[];
}

export interface BookMetadataLookupParams {
  title: string;
  author?: string;
  isbn?: string;
  releaseYear?: number;
  signal?: AbortSignal;
}

const MAX_RESULTS_DEFAULT = 12;
const MAX_COMBINED_RESULTS = 15;
const MIN_PRIMARY_RESULTS_FOR_SKIP_FALLBACK = 5;
const MIN_PRIMARY_COVERS_IN_TOP_5 = 3;
const MAX_SYNOPSIS_LENGTH = 1200;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === 'AbortError'
    : err instanceof Error && err.name === 'AbortError';
}

function cleanBookText(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return undefined;
  if (cleaned.length <= MAX_SYNOPSIS_LENGTH) {
    return cleaned;
  }
  return `${cleaned.slice(0, MAX_SYNOPSIS_LENGTH - 1).trimEnd()}…`;
}

function extractPublishedYear(publishedDate?: string): number | undefined {
  if (!publishedDate) return undefined;
  const match = /\b(\d{4})\b/.exec(publishedDate.trim());
  if (!match) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 2100) {
    return undefined;
  }
  return parsed;
}

function cleanIsbnValue(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (cleaned.length === 10 || cleaned.length === 13) {
    return cleaned;
  }
  return undefined;
}

function normalizeComparisonText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getFirstAuthorNormalized(subtitleOrAuthors?: string): string {
  if (!subtitleOrAuthors) return '';
  const firstAuthor = subtitleOrAuthors.split(',')[0] ?? '';
  return normalizeComparisonText(firstAuthor);
}

function buildTitleAuthorKey(result: SearchResult): string {
  const normTitle = normalizeComparisonText(result.title);
  const metaAuthors =
    typeof result.meta?.authors === 'string'
      ? result.meta.authors
      : result.subtitle;
  const normAuthor = getFirstAuthorNormalized(metaAuthors);
  return normAuthor ? `${normTitle}::${normAuthor}` : normTitle;
}

function getIsbn13Key(result: SearchResult): string | undefined {
  const isbn13Raw =
    typeof result.meta?.isbn13 === 'string' ? result.meta.isbn13 : undefined;
  const clean13 = cleanIsbnValue(isbn13Raw);
  if (clean13 && clean13.length === 13) {
    return clean13;
  }
  const isbnRaw =
    typeof result.meta?.isbn === 'string' ? result.meta.isbn : undefined;
  const cleanAny = cleanIsbnValue(isbnRaw);
  if (cleanAny && cleanAny.length === 13) {
    return cleanAny;
  }
  return undefined;
}

function mergeBookEntries(
  base: SearchResult,
  incoming: SearchResult
): SearchResult {
  const mergedCover = base.coverUrl ?? incoming.coverUrl;
  const distinctFallbackCover =
    base.coverUrl &&
    incoming.coverUrl &&
    base.coverUrl !== incoming.coverUrl
      ? incoming.coverUrl
      : undefined;

  const baseMeta = base.meta ?? {};
  const incomingMeta = incoming.meta ?? {};

  const mergedMeta: Record<string, string | number | boolean> = {
    ...incomingMeta,
    ...baseMeta,
  };

  if (
    !mergedMeta.fallbackCoverUrl &&
    distinctFallbackCover
  ) {
    mergedMeta.fallbackCoverUrl = distinctFallbackCover;
  }

  return {
    ...base,
    subtitle: base.subtitle ?? incoming.subtitle,
    releaseYear: base.releaseYear ?? incoming.releaseYear,
    coverUrl: mergedCover,
    meta: mergedMeta,
  };
}

export function normalizeGoogleBooksVolume(
  volume: GoogleBooksVolume
): SearchResult | null {
  const info = volume.volumeInfo;
  const title = info?.title?.trim();
  if (!volume.id || !title || !info) {
    return null;
  }

  const authors = (info.authors ?? []).map((a) => a.trim()).filter(Boolean);
  const subtitle = authors.length > 0 ? authors.join(', ') : undefined;
  const releaseYear = extractPublishedYear(info.publishedDate);

  const rawCover =
    info.imageLinks?.extraLarge ??
    info.imageLinks?.large ??
    info.imageLinks?.medium ??
    info.imageLinks?.thumbnail ??
    info.imageLinks?.smallThumbnail;
  const coverUrl = normalizeBookCoverUrl(rawCover);

  let isbn13: string | undefined;
  let isbn10: string | undefined;
  for (const idEntry of info.industryIdentifiers ?? []) {
    const clean = cleanIsbnValue(idEntry.identifier);
    if (!clean) continue;
    if (idEntry.type === 'ISBN_13' || clean.length === 13) {
      isbn13 ??= clean;
    } else if (idEntry.type === 'ISBN_10' || clean.length === 10) {
      isbn10 ??= clean;
    }
  }

  const meta: Record<string, string | number | boolean> = {
    source: 'googleBooks',
    googleBooksId: volume.id,
  };

  if (authors.length > 0) {
    meta.authors = authors.join(', ');
  }
  if (info.publisher?.trim()) {
    meta.publisher = info.publisher.trim();
  }
  if (typeof info.pageCount === 'number' && info.pageCount > 0) {
    meta.pages = info.pageCount;
  }
  if (isbn13) {
    meta.isbn13 = isbn13;
  }
  const primaryIsbn = isbn13 ?? isbn10;
  if (primaryIsbn) {
    meta.isbn = primaryIsbn;
  }
  const categories = (info.categories ?? []).map((c) => c.trim()).filter(Boolean);
  if (categories.length > 0) {
    meta.genres = categories.slice(0, 3).join(', ');
  }
  const synopsis = cleanBookText(info.description);
  if (synopsis) {
    meta.synopsis = synopsis;
  }

  return {
    externalId: volume.id,
    title,
    subtitle,
    releaseYear,
    coverUrl,
    meta,
  };
}

/**
 * Fusiona resultados de Google Books y Open Library eliminando duplicados por ISBN-13 o título+autor.
 */
export function deduplicateBookResults(
  primary: SearchResult[],
  fallback: SearchResult[]
): SearchResult[] {
  const combined: SearchResult[] = [];
  const isbnToIndex = new Map<string, number>();
  const titleAuthorToIndex = new Map<string, number>();

  const registerOrMerge = (candidate: SearchResult) => {
    const isbn13 = getIsbn13Key(candidate);
    const titleAuthorKey = buildTitleAuthorKey(candidate);

    const existingIdxByIsbn = isbn13 ? isbnToIndex.get(isbn13) : undefined;
    const existingIdxByTitle = titleAuthorKey
      ? titleAuthorToIndex.get(titleAuthorKey)
      : undefined;
    const existingIdx = existingIdxByIsbn ?? existingIdxByTitle;

    if (existingIdx !== undefined) {
      const merged = mergeBookEntries(combined[existingIdx], candidate);
      combined[existingIdx] = merged;
      const mergedIsbn = getIsbn13Key(merged);
      if (mergedIsbn) {
        isbnToIndex.set(mergedIsbn, existingIdx);
      }
      if (titleAuthorKey) {
        titleAuthorToIndex.set(titleAuthorKey, existingIdx);
      }
      return;
    }

    const nextIdx = combined.length;
    combined.push(candidate);
    if (isbn13) {
      isbnToIndex.set(isbn13, nextIdx);
    }
    if (titleAuthorKey) {
      titleAuthorToIndex.set(titleAuthorKey, nextIdx);
    }
  };

  for (const item of primary) {
    registerOrMerge(item);
  }
  for (const item of fallback) {
    registerOrMerge(item);
  }

  return combined;
}

export async function searchGoogleBooks(
  query: string,
  signal?: AbortSignal,
  options?: { maxResults?: number }
): Promise<SearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const maxResults = options?.maxResults ?? MAX_RESULTS_DEFAULT;

  const parseVolumes = (data: GoogleBooksResponse): SearchResult[] => {
    const items = Array.isArray(data.items) ? data.items : [];
    const normalized: SearchResult[] = [];
    for (const volume of items) {
      const entry = normalizeGoogleBooksVolume(volume);
      if (entry) {
        normalized.push(entry);
      }
    }
    return normalized;
  };

  // 1. Intentar primero mediante el proxy /api/books
  try {
    const proxyRes = await fetch(
      `/api/books?q=${encodeURIComponent(cleanQuery)}&maxResults=${maxResults}`,
      { signal }
    );
    if (proxyRes.ok) {
      const data = (await proxyRes.json()) as GoogleBooksResponse;
      return parseVolumes(data);
    }
  } catch (err: unknown) {
    if (isAbortError(err) || signal?.aborted) {
      throw err;
    }
    // En tests unitarios o despliegues sin proxy, caeremos a consulta directa
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  // 2. Fallback directo a Google Books API
  const directUrl = new URL('https://www.googleapis.com/books/v1/volumes');
  directUrl.searchParams.set('q', cleanQuery);
  directUrl.searchParams.set('printType', 'books');
  directUrl.searchParams.set('maxResults', String(maxResults));

  const clientApiKey = import.meta.env.VITE_GOOGLE_BOOKS_API_KEY?.trim();
  if (clientApiKey) {
    directUrl.searchParams.set('key', clientApiKey);
  }

  const directRes = await fetch(directUrl.toString(), { signal });
  if (!directRes.ok) {
    throw new Error(
      `Error al consultar Google Books (código HTTP ${directRes.status}).`
    );
  }

  const directData = (await directRes.json()) as GoogleBooksResponse;
  return parseVolumes(directData);
}

function shouldQueryOpenLibraryFallback(primaryResults: SearchResult[]): boolean {
  if (primaryResults.length < MIN_PRIMARY_RESULTS_FOR_SKIP_FALLBACK) {
    return true;
  }
  const topFive = primaryResults.slice(0, 5);
  const coveredCount = topFive.filter((item) => Boolean(item.coverUrl)).length;
  return coveredCount < MIN_PRIMARY_COVERS_IN_TOP_5;
}

export const booksProvider: SearchProvider = {
  async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return [];
    }

    let googleResults: SearchResult[] = [];
    let googleError: unknown = null;

    try {
      googleResults = await searchGoogleBooks(cleanQuery, options?.signal);
    } catch (err: unknown) {
      if (isAbortError(err) || options?.signal?.aborted) {
        throw err;
      }
      googleError = err;
    }

    const needsFallback =
      googleError !== null || shouldQueryOpenLibraryFallback(googleResults);

    if (!needsFallback) {
      return deduplicateBookResults(googleResults, []).slice(
        0,
        MAX_COMBINED_RESULTS
      );
    }

    let openLibraryResults: SearchResult[] = [];
    let openLibraryError: unknown = null;

    try {
      openLibraryResults = await openLibraryProvider.search(cleanQuery, options);
    } catch (err: unknown) {
      if (isAbortError(err) || options?.signal?.aborted) {
        throw err;
      }
      openLibraryError = err;
    }

    if (googleError !== null && openLibraryError !== null) {
      throw googleError instanceof Error
        ? googleError
        : new Error('No se pudo consultar el catálogo de libros.');
    }

    return deduplicateBookResults(googleResults, openLibraryResults).slice(
      0,
      MAX_COMBINED_RESULTS
    );
  },
};

function scoreBookMatch(
  candidate: SearchResult,
  targetTitle: string,
  targetAuthor?: string,
  targetYear?: number
): number {
  let score = 0;
  const normCandidateTitle = normalizeComparisonText(candidate.title);
  const normTargetTitle = normalizeComparisonText(targetTitle);

  if (normCandidateTitle === normTargetTitle) {
    score += 100;
  } else if (
    normCandidateTitle.includes(normTargetTitle) ||
    normTargetTitle.includes(normCandidateTitle)
  ) {
    score += 55;
  }

  if (targetAuthor) {
    const normAuthor = getFirstAuthorNormalized(targetAuthor);
    const candidateAuthor = getFirstAuthorNormalized(candidate.subtitle);
    if (normAuthor && candidateAuthor) {
      if (candidateAuthor === normAuthor) {
        score += 45;
      } else if (
        candidateAuthor.includes(normAuthor) ||
        normAuthor.includes(candidateAuthor)
      ) {
        score += 25;
      }
    }
  }

  if (
    typeof targetYear === 'number' &&
    typeof candidate.releaseYear === 'number' &&
    Math.abs(candidate.releaseYear - targetYear) <= 1
  ) {
    score += 20;
  }

  if (candidate.coverUrl) {
    score += 15;
  }

  return score;
}

/**
 * Resuelve metadatos y portada de un libro concreto (por ISBN primero, y luego título + autor).
 */
export async function fetchBookMetadata(
  params: BookMetadataLookupParams
): Promise<SearchResult | null> {
  const cleanTitle = params.title.trim();
  const cleanIsbn = cleanIsbnValue(params.isbn);
  const { signal } = params;

  if (!cleanTitle && !cleanIsbn) {
    return null;
  }

  let bestIsbnMatch: SearchResult | null = null;
  if (cleanIsbn) {
    try {
      const isbnResults = await searchGoogleBooks(`isbn:${cleanIsbn}`, signal, {
        maxResults: 3,
      });
      bestIsbnMatch =
        isbnResults.find((item) => Boolean(item.coverUrl)) ??
        isbnResults[0] ??
        null;
      if (bestIsbnMatch?.coverUrl) {
        return bestIsbnMatch;
      }
    } catch (err: unknown) {
      if (isAbortError(err) || signal?.aborted) {
        throw err;
      }
    }
  }

  if (cleanTitle) {
    const query = [cleanTitle, params.author?.trim()].filter(Boolean).join(' ');
    try {
      const candidates = await booksProvider.search(query, { signal });
      if (candidates.length > 0) {
        let bestCandidate = candidates[0];
        let bestScore = scoreBookMatch(
          bestCandidate,
          cleanTitle,
          params.author,
          params.releaseYear
        );

        for (let i = 1; i < candidates.length; i += 1) {
          const candidate = candidates[i];
          const score = scoreBookMatch(
            candidate,
            cleanTitle,
            params.author,
            params.releaseYear
          );
          if (score > bestScore) {
            bestScore = score;
            bestCandidate = candidate;
          }
        }

        if (bestIsbnMatch && !bestIsbnMatch.coverUrl && bestCandidate.coverUrl) {
          return mergeBookEntries(bestIsbnMatch, bestCandidate);
        }

        if (bestCandidate.coverUrl || !bestIsbnMatch) {
          return bestCandidate;
        }
      }
    } catch (err: unknown) {
      if (isAbortError(err) || signal?.aborted) {
        throw err;
      }
    }
  }

  if (cleanIsbn) {
    const openLibraryIsbnCover = normalizeBookCoverUrl(
      `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-L.jpg`
    );
    if (bestIsbnMatch) {
      return {
        ...bestIsbnMatch,
        coverUrl: bestIsbnMatch.coverUrl ?? openLibraryIsbnCover,
      };
    }
    return {
      externalId: `isbn:${cleanIsbn}`,
      title: cleanTitle || cleanIsbn,
      subtitle: params.author?.trim() || undefined,
      releaseYear: params.releaseYear,
      coverUrl: openLibraryIsbnCover,
      meta: {
        source: 'openLibrary',
        isbn: cleanIsbn,
        ...(cleanIsbn.length === 13 ? { isbn13: cleanIsbn } : {}),
      },
    };
  }

  return bestIsbnMatch;
}
