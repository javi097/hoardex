import type { Collection, CollectionStatus } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import type { SearchResult } from '@/interfaces/provider.interface';
import { parseCsvRecords } from './letterboxdImporter';

export type GoodreadsShelf = 'read' | 'currently-reading' | 'to-read' | 'other';

export interface GoodreadsEntry {
  key: string;
  bookId?: string;
  title: string;
  author: string;
  isbn?: string;
  isbn13?: string;
  rating?: number;
  publisher?: string;
  pages?: number;
  releaseYear?: number;
  dateRead?: string;
  dateAdded?: string;
  shelf: GoodreadsShelf;
  review?: string;
  coverUrl?: string;
  rowIndex: number;
}

export interface GoodreadsParseResult {
  entries: GoodreadsEntry[];
  warnings: string[];
  error?: string;
}

export interface GoodreadsDedupeResult {
  entries: GoodreadsEntry[];
  skippedDuplicatesCount: number;
  totalParsedCount: number;
}

export interface GoodreadsBuildOptions {
  collection: Collection;
  now: string;
  importBatchId?: string;
  enrichmentByKey?: Record<string, SearchResult | null | undefined>;
}

const VALID_GOODREADS_SHELVES = new Set<GoodreadsShelf>([
  'read',
  'currently-reading',
  'to-read',
]);

function normalizeKeyText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getHeaderIndexMap(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((cell, idx) => {
    const clean = cell.trim().toLowerCase();
    if (clean && !map.has(clean)) {
      map.set(clean, idx);
    }
  });
  return map;
}

function readCell(
  row: string[],
  headers: Map<string, number>,
  ...candidates: string[]
): string {
  for (const name of candidates) {
    const idx = headers.get(name.toLowerCase());
    if (idx !== undefined && idx < row.length) {
      return row[idx].trim();
    }
  }
  return '';
}

/**
 * Limpia el formato típico de Goodreads `="0123456789"` o `=""` y valida longitudes 10 o 13.
 */
export function cleanGoodreadsIsbn(raw: string): string | undefined {
  if (!raw) return undefined;
  const unwrapped = raw
    .trim()
    .replace(/^=+/, '')
    .replace(/^"+|"+$/g, '')
    .replace(/[^0-9Xx]/g, '')
    .toUpperCase();

  if (unwrapped.length === 10 || unwrapped.length === 13) {
    return unwrapped;
  }
  return undefined;
}

/**
 * Convierte fechas de Goodreads (`YYYY/MM/DD` o `YYYY-MM-DD`) en `YYYY-MM-DD`.
 */
export function parseGoodreadsDate(raw: string): string | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(clean);
  if (!match) return undefined;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return undefined;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(
    2,
    '0'
  )}-${String(day).padStart(2, '0')}`;
}

/**
 * Normaliza HTML básico de reseñas de Goodreads (`<br/>`, entidades) a texto plano legible.
 */
export function cleanGoodreadsReview(raw: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned.length > 0 ? cleaned : undefined;
}

export function normalizeGoodreadsShelf(raw: string): GoodreadsShelf {
  const clean = raw.trim().toLowerCase() as GoodreadsShelf;
  if (VALID_GOODREADS_SHELVES.has(clean)) {
    return clean;
  }
  return 'other';
}

function parsePositiveInt(raw: string, min = 1, max = 99999): number | undefined {
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return undefined;
  }
  return parsed;
}

function parseGoodreadsRating(raw: string): number | undefined {
  if (!raw) return undefined;
  const parsed = Number.parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 5) {
    return undefined;
  }
  return Math.round(parsed * 2) / 2;
}

function buildEntryIdentityKeys(entry: {
  title: string;
  author?: string;
  isbn?: string;
  isbn13?: string;
}): string[] {
  const keys: string[] = [];
  if (entry.isbn13) keys.push(`isbn13:${entry.isbn13}`);
  if (entry.isbn) keys.push(`isbn:${entry.isbn}`);
  const normTitle = normalizeKeyText(entry.title);
  if (normTitle) {
    const normAuthor = entry.author
      ? normalizeKeyText(entry.author.split(',')[0] ?? '')
      : '';
    keys.push(normAuthor ? `ta:${normTitle}::${normAuthor}` : `t:${normTitle}`);
    keys.push(`t:${normTitle}`);
  }
  return keys;
}

/**
 * Parsea el contenido CSV exportado desde Goodreads (`goodreads_library_export.csv`).
 */
export function parseGoodreadsCsv(csvText: string): GoodreadsParseResult {
  const rows = parseCsvRecords(csvText);
  if (rows.length === 0) {
    return {
      entries: [],
      warnings: [],
      error: 'El archivo CSV está vacío.',
    };
  }

  const headers = getHeaderIndexMap(rows[0]);
  if (!headers.has('title')) {
    return {
      entries: [],
      warnings: [],
      error:
        'El archivo no parece una exportación válida de Goodreads (falta la columna "Title").',
    };
  }

  const entries: GoodreadsEntry[] = [];
  const warnings: string[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const title = readCell(row, headers, 'title');
    if (!title) {
      warnings.push(`Fila ${i + 1} omitida por no tener título.`);
      continue;
    }

    const author = readCell(row, headers, 'author', 'author l-f');
    const bookId = readCell(row, headers, 'book id') || undefined;
    const isbn = cleanGoodreadsIsbn(readCell(row, headers, 'isbn'));
    const isbn13 = cleanGoodreadsIsbn(readCell(row, headers, 'isbn13'));
    const rating = parseGoodreadsRating(readCell(row, headers, 'my rating'));
    const publisher = readCell(row, headers, 'publisher') || undefined;
    const pages = parsePositiveInt(
      readCell(row, headers, 'number of pages'),
      1,
      50000
    );
    const originalYear = parsePositiveInt(
      readCell(row, headers, 'original publication year'),
      1000,
      2100
    );
    const publishedYear = parsePositiveInt(
      readCell(row, headers, 'year published'),
      1000,
      2100
    );
    const releaseYear = originalYear ?? publishedYear;
    const dateRead = parseGoodreadsDate(readCell(row, headers, 'date read'));
    const dateAdded = parseGoodreadsDate(readCell(row, headers, 'date added'));
    const shelf = normalizeGoodreadsShelf(
      readCell(row, headers, 'exclusive shelf', 'bookshelves')
    );
    const review = cleanGoodreadsReview(readCell(row, headers, 'my review'));

    entries.push({
      key: bookId ? `gr:${bookId}:${i}` : `gr-row:${i}`,
      bookId,
      title,
      author,
      isbn,
      isbn13,
      rating,
      publisher,
      pages,
      releaseYear,
      dateRead,
      dateAdded,
      shelf,
      review,
      rowIndex: i - 1,
    });
  }

  if (entries.length === 0) {
    return {
      entries: [],
      warnings,
      error: 'No se encontraron libros válidos en el archivo CSV seleccionado.',
    };
  }

  return { entries, warnings };
}

/**
 * Elimina duplicados dentro del CSV y omite libros que ya existan en la colección.
 */
export function deduplicateGoodreadsEntries(
  entries: GoodreadsEntry[],
  existingItems: Pick<Item, 'title' | 'subtitle' | 'meta'>[]
): GoodreadsDedupeResult {
  const existingKeys = new Set<string>();

  for (const item of existingItems) {
    const itemIsbn =
      typeof item.meta?.isbn === 'string'
        ? cleanGoodreadsIsbn(item.meta.isbn)
        : undefined;
    const itemIsbn13 =
      typeof item.meta?.isbn13 === 'string'
        ? cleanGoodreadsIsbn(item.meta.isbn13)
        : undefined;
    const itemAuthor =
      typeof item.meta?.authors === 'string'
        ? item.meta.authors
        : item.subtitle;

    for (const key of buildEntryIdentityKeys({
      title: item.title,
      author: itemAuthor,
      isbn: itemIsbn,
      isbn13: itemIsbn13,
    })) {
      existingKeys.add(key);
    }
  }

  const deduped: GoodreadsEntry[] = [];
  const seenCsvKeys = new Set<string>();
  let skippedDuplicatesCount = 0;

  for (const entry of entries) {
    const keys = buildEntryIdentityKeys(entry);
    const alreadyExists = keys.some(
      (key) => existingKeys.has(key) || seenCsvKeys.has(key)
    );
    if (alreadyExists) {
      skippedDuplicatesCount += 1;
      continue;
    }

    for (const key of keys) {
      seenCsvKeys.add(key);
    }
    deduped.push(entry);
  }

  return {
    entries: deduped,
    skippedDuplicatesCount,
    totalParsedCount: entries.length,
  };
}

/**
 * Lee un archivo .csv de Goodreads y devuelve los libros nuevos listos para previsualizar.
 */
export async function importGoodreadsFile(
  file: File,
  existingItems: Pick<Item, 'title' | 'subtitle' | 'meta'>[]
): Promise<GoodreadsDedupeResult & { warnings: string[] }> {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    throw new Error(
      'Formato no compatible. Selecciona el archivo .csv exportado desde Goodreads.'
    );
  }

  const text = await file.text();
  const parsed = parseGoodreadsCsv(text);
  if (parsed.error) {
    throw new Error(parsed.error);
  }

  const deduped = deduplicateGoodreadsEntries(parsed.entries, existingItems);
  return {
    ...deduped,
    warnings: parsed.warnings,
  };
}

/**
 * Mapea un estante de Goodreads (`read`, `currently-reading`, `to-read`) al estado más adecuado de la colección.
 */
export function resolveGoodreadsStatus(
  shelf: GoodreadsShelf,
  statuses: CollectionStatus[]
): { statusId: string; isCompleted: boolean } {
  const completedStatus =
    statuses.find((status) => status.isCompleted) ?? statuses[0];
  const inProgressStatus =
    statuses.find(
      (status) =>
        !status.isCompleted &&
        /(leyendo|en\s*curso|progreso|reading|actual)/i.test(status.label)
    ) ??
    statuses.find((status) => !status.isCompleted && status.order === 1);
  const pendingStatus =
    statuses.find(
      (status) =>
        !status.isCompleted && /(pendiente|quiero|to-read)/i.test(status.label)
    ) ??
    statuses.find((status) => !status.isCompleted) ??
    statuses[0];

  if (shelf === 'read') {
    return {
      statusId: completedStatus.id,
      isCompleted: Boolean(completedStatus.isCompleted),
    };
  }
  if (shelf === 'currently-reading' && inProgressStatus) {
    return {
      statusId: inProgressStatus.id,
      isCompleted: Boolean(inProgressStatus.isCompleted),
    };
  }

  return {
    statusId: pendingStatus.id,
    isCompleted: Boolean(pendingStatus.isCompleted),
  };
}

export function computeGoodreadsTimestamp(
  entry: Pick<GoodreadsEntry, 'dateRead' | 'dateAdded' | 'rowIndex'>,
  fallbackNow: string,
  fallbackIndex = 0
): string {
  const parsedFallback = Date.parse(fallbackNow);
  const safeFallbackMs = Number.isFinite(parsedFallback) ? parsedFallback : 0;
  const preferredDate = entry.dateRead ?? entry.dateAdded;
  const parsedDate = preferredDate
    ? Date.parse(`${preferredDate}T12:00:00Z`)
    : safeFallbackMs;
  const baseMs = Number.isFinite(parsedDate) ? parsedDate : safeFallbackMs;
  const tieBreakerIndex = entry.rowIndex ?? fallbackIndex;
  return new Date(baseMs + tieBreakerIndex * 1000).toISOString();
}

export function getGoodreadsStatusBadgeLabel(shelf: GoodreadsShelf): string {
  switch (shelf) {
    case 'read':
      return 'Completado';
    case 'currently-reading':
      return 'En progreso';
    default:
      return 'Pendiente';
  }
}

/**
 * Construye entidades `Item` listas para `useItemsStore.addItems()` a partir de entradas de Goodreads.
 */
export function buildItemsFromGoodreadsEntries(
  entries: GoodreadsEntry[],
  options: GoodreadsBuildOptions
): Item[] {
  const { collection, now, enrichmentByKey } = options;
  const importBatchId = options.importBatchId ?? now;

  return entries.map((entry, index) => {
    const resolvedStatus = resolveGoodreadsStatus(
      entry.shelf,
      collection.statuses
    );
    const itemTimestamp = computeGoodreadsTimestamp(entry, now, index);
    const enriched = enrichmentByKey?.[entry.key] ?? undefined;

    const meta: Record<string, string | number | boolean> = {
      source: 'goodreads',
      importSource: 'goodreads',
      importBatchId,
    };

    if (entry.bookId) {
      meta.goodreadsBookId = entry.bookId;
    }
    if (entry.author) {
      meta.authors = entry.author;
    }
    const isbn13 =
      entry.isbn13 ??
      (typeof enriched?.meta?.isbn13 === 'string'
        ? enriched.meta.isbn13
        : undefined);
    const primaryIsbn =
      isbn13 ??
      entry.isbn ??
      (typeof enriched?.meta?.isbn === 'string'
        ? enriched.meta.isbn
        : undefined);

    if (isbn13) meta.isbn13 = isbn13;
    if (primaryIsbn) meta.isbn = primaryIsbn;

    const publisher =
      entry.publisher ??
      (typeof enriched?.meta?.publisher === 'string'
        ? enriched.meta.publisher
        : undefined);
    if (publisher) meta.publisher = publisher;

    const pages =
      entry.pages ??
      (typeof enriched?.meta?.pages === 'number'
        ? enriched.meta.pages
        : undefined);
    if (typeof pages === 'number' && pages > 0) meta.pages = pages;

    if (entry.dateRead) meta.dateRead = entry.dateRead;
    if (typeof enriched?.meta?.synopsis === 'string') {
      meta.synopsis = enriched.meta.synopsis;
    }
    if (typeof enriched?.meta?.genres === 'string') {
      meta.genres = enriched.meta.genres;
    }
    if (typeof enriched?.meta?.googleBooksId === 'string') {
      meta.googleBooksId = enriched.meta.googleBooksId;
    }
    if (typeof enriched?.meta?.openLibraryKey === 'string') {
      meta.openLibraryKey = enriched.meta.openLibraryKey;
    }

    const coverUrl = entry.coverUrl ?? enriched?.coverUrl;
    const releaseYear = entry.releaseYear ?? enriched?.releaseYear;
    const subtitle = entry.author || enriched?.subtitle;
    const cleanNotes = entry.review?.trim() || undefined;
    const validRating =
      typeof entry.rating === 'number' &&
      Number.isFinite(entry.rating) &&
      entry.rating > 0
        ? entry.rating
        : undefined;

    return {
      id: crypto.randomUUID(),
      collectionId: collection.id,
      externalId: enriched?.externalId,
      title: entry.title,
      subtitle,
      releaseYear,
      coverUrl,
      statusId: resolvedStatus.statusId,
      rating: validRating,
      notes: cleanNotes,
      meta,
      xpAwarded: resolvedStatus.isCompleted,
      reviewXpAwarded: Boolean(cleanNotes || validRating),
      completedAt: resolvedStatus.isCompleted ? itemTimestamp : undefined,
      createdAt: itemTimestamp,
      updatedAt: itemTimestamp,
    };
  });
}
