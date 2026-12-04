import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

export type LetterboxdTargetStatus = 'completed' | 'pending';

export interface LetterboxdParsedEntry {
  title: string;
  releaseYear?: number;
  rating?: number;
  notes?: string;
  coverUrl?: string;
  targetStatus: LetterboxdTargetStatus;
  letterboxdUri?: string;
  watchedDate?: string;
  rowIndex?: number;
  sourceFiles: string[];
}

export interface LetterboxdImportPreview {
  entries: LetterboxdParsedEntry[];
  skippedDuplicatesCount: number;
  totalParsedCount: number;
  detectedFiles: string[];
}

const RELEVANT_LETTERBOXD_FILES = new Set([
  'watched.csv',
  'watchlist.csv',
  'ratings.csv',
  'diary.csv',
  'reviews.csv',
]);

/**
 * Parsea registros CSV RFC 4180 (soporta comas, comillas escapadas "" y saltos de línea dentro de comillas).
 */
export function parseCsvRecords(input: string): string[][] {
  const clean = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = clean[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function getBaseFileName(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/');
  return (parts[parts.length - 1] ?? filePath).trim().toLowerCase();
}

export function normalizeLetterboxdRating(
  rawRating: string | undefined
): number | undefined {
  if (!rawRating) return undefined;
  const parsed = Number.parseFloat(rawRating.trim().replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }
  const halfStep = Math.round(parsed * 2) / 2;
  return Math.min(5, Math.max(1, halfStep));
}

function parseReleaseYear(rawYear: string | undefined): number | undefined {
  if (!rawYear) return undefined;
  const trimmed = rawYear.trim();
  if (!/^\d{4}$/.test(trimmed)) return undefined;
  const year = Number.parseInt(trimmed, 10);
  return year >= 1888 && year <= 2100 ? year : undefined;
}

function resolveTargetStatus(fileName: string): LetterboxdTargetStatus {
  const base = getBaseFileName(fileName);
  return base === 'watchlist.csv' ? 'pending' : 'completed';
}

function buildDedupeKey(title: string, releaseYear?: number): string {
  const normalizedTitle = title.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${normalizedTitle}::${releaseYear ?? ''}`;
}

/**
 * Parsea un único archivo CSV de Letterboxd.
 */
export function parseLetterboxdCsv(
  csvText: string,
  fileName: string
): LetterboxdParsedEntry[] {
  const rows = parseCsvRecords(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const nameIdx = headers.indexOf('name');
  if (nameIdx === -1) return [];

  const yearIdx = headers.indexOf('year');
  const ratingIdx = headers.indexOf('rating');
  const reviewIdx = headers.indexOf('review');
  const uriIdx = headers.indexOf('letterboxd uri');
  const watchedDateIdx = headers.indexOf('watched date');
  const dateIdx = headers.indexOf('date');

  const baseFile = getBaseFileName(fileName);
  const targetStatus = resolveTargetStatus(baseFile);
  const parsedEntries: LetterboxdParsedEntry[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const title = row[nameIdx]?.trim();
    if (!title) continue;

    const releaseYear = yearIdx >= 0 ? parseReleaseYear(row[yearIdx]) : undefined;
    const rating =
      ratingIdx >= 0 ? normalizeLetterboxdRating(row[ratingIdx]) : undefined;
    const rawNotes = reviewIdx >= 0 ? row[reviewIdx]?.trim() : undefined;
    const notes = rawNotes && rawNotes.length > 0 ? rawNotes : undefined;
    const rawUri = uriIdx >= 0 ? row[uriIdx]?.trim() : undefined;
    const letterboxdUri = rawUri && rawUri.length > 0 ? rawUri : undefined;
    const rawWatchedDate =
      (watchedDateIdx >= 0 ? row[watchedDateIdx]?.trim() : undefined) ||
      (dateIdx >= 0 ? row[dateIdx]?.trim() : undefined);
    const watchedDate =
      rawWatchedDate && /^\d{4}-\d{2}-\d{2}/.test(rawWatchedDate)
        ? rawWatchedDate.slice(0, 10)
        : undefined;

    parsedEntries.push({
      title,
      releaseYear,
      rating,
      notes,
      targetStatus,
      letterboxdUri,
      watchedDate,
      rowIndex: i - 1,
      sourceFiles: [baseFile],
    });
  }

  return parsedEntries;
}

/**
 * Combina entradas provenientes de múltiples archivos de Letterboxd (p. ej. dentro de un .zip),
 * priorizando el estado 'completed' (Vista) sobre 'pending' (Pendiente) y fusionando valoración y reseña.
 */
export function mergeLetterboxdEntries(
  entries: LetterboxdParsedEntry[]
): LetterboxdParsedEntry[] {
  const merged = new Map<string, LetterboxdParsedEntry>();

  for (const entry of entries) {
    const key = buildDedupeKey(entry.title, entry.releaseYear);
    const existing = merged.get(key);

    if (!existing) {
      merged.set(key, {
        ...entry,
        sourceFiles: [...entry.sourceFiles],
      });
      continue;
    }

    const nextStatus: LetterboxdTargetStatus =
      existing.targetStatus === 'completed' ||
      entry.targetStatus === 'completed'
        ? 'completed'
        : 'pending';

    const preferIncomingDate =
      entry.targetStatus === 'completed' &&
      existing.targetStatus === 'pending' &&
      Boolean(entry.watchedDate);

    const preservedRating =
      typeof entry.rating === 'number' && entry.rating > 0
        ? entry.rating
        : existing.rating;
    const incomingNotes = entry.notes?.trim();
    const preservedNotes =
      incomingNotes && incomingNotes.length > 0 ? incomingNotes : existing.notes;

    merged.set(key, {
      title: existing.title,
      releaseYear: existing.releaseYear ?? entry.releaseYear,
      rating: preservedRating,
      notes: preservedNotes,
      coverUrl: existing.coverUrl ?? entry.coverUrl,
      targetStatus: nextStatus,
      letterboxdUri: existing.letterboxdUri ?? entry.letterboxdUri,
      watchedDate: preferIncomingDate
        ? entry.watchedDate
        : existing.watchedDate ?? entry.watchedDate,
      rowIndex: preferIncomingDate
        ? (entry.rowIndex ?? existing.rowIndex)
        : (existing.rowIndex ?? entry.rowIndex),
      sourceFiles: Array.from(
        new Set([...existing.sourceFiles, ...entry.sourceFiles])
      ),
    });
  }

  return Array.from(merged.values());
}

/**
 * Parsea un conjunto de archivos CSV de Letterboxd ({ nombreArchivo: contenido }).
 */
export function parseLetterboxdFiles(
  files: Record<string, string>
): { entries: LetterboxdParsedEntry[]; detectedFiles: string[] } {
  const allEntries: LetterboxdParsedEntry[] = [];
  const detectedFiles: string[] = [];

  for (const [fileName, content] of Object.entries(files)) {
    const parsed = parseLetterboxdCsv(content, fileName);
    if (parsed.length > 0) {
      detectedFiles.push(getBaseFileName(fileName));
      allEntries.push(...parsed);
    }
  }

  const merged = mergeLetterboxdEntries(allEntries).sort((a, b) => {
    const msA = Date.parse(computeLetterboxdTimestamp(a, '1970-01-01T00:00:00Z'));
    const msB = Date.parse(computeLetterboxdTimestamp(b, '1970-01-01T00:00:00Z'));
    return msB - msA;
  });

  return {
    entries: merged,
    detectedFiles: Array.from(new Set(detectedFiles)),
  };
}

/**
 * Filtra entradas duplicadas comprobando título normalizado y año contra los ítems ya existentes.
 */
export function deduplicateLetterboxdEntries(
  entries: LetterboxdParsedEntry[],
  existingItems: Pick<Item, 'title' | 'releaseYear'>[],
  detectedFiles: string[] = []
): LetterboxdImportPreview {
  const existingKeys = new Set<string>(
    existingItems.map((item) => buildDedupeKey(item.title, item.releaseYear))
  );

  const uniqueNewEntries: LetterboxdParsedEntry[] = [];
  let skippedDuplicatesCount = 0;

  for (const entry of entries) {
    const key = buildDedupeKey(entry.title, entry.releaseYear);
    if (existingKeys.has(key)) {
      skippedDuplicatesCount += 1;
    } else {
      existingKeys.add(key);
      uniqueNewEntries.push(entry);
    }
  }

  return {
    entries: uniqueNewEntries,
    skippedDuplicatesCount,
    totalParsedCount: entries.length,
    detectedFiles,
  };
}

async function inflateDeflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'Este navegador no soporta descompresión ZIP nativa (DecompressionStream).'
    );
  }

  const normalized = new Uint8Array(compressed.byteLength);
  normalized.set(compressed);

  const stream = new Blob([normalized])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Extractor ligero PKZIP en TypeScript puro sin dependencias externas.
 * Lee el directorio central del archivo .zip y extrae los CSV relevantes de Letterboxd.
 */
export async function extractLetterboxdCsvsFromZip(
  buffer: ArrayBuffer
): Promise<Record<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Buscar firma End of Central Directory (0x06054b50) desde el final
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('El archivo ZIP no es válido o está dañado.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  const decoder = new TextDecoder('utf-8');
  const extracted: Record<string, string> = {};
  let cursor = centralDirOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      break;
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const fileName = decoder.decode(
      bytes.subarray(cursor + 46, cursor + 46 + fileNameLen)
    );
    cursor += 46 + fileNameLen + extraLen + commentLen;

    const baseName = getBaseFileName(fileName);
    if (!baseName.endsWith('.csv') || !RELEVANT_LETTERBOXD_FILES.has(baseName)) {
      continue;
    }

    if (
      localHeaderOffset + 30 > bytes.length ||
      view.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      continue;
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let uncompressed: Uint8Array;
    if (compressionMethod === 0) {
      uncompressed = dataSlice;
    } else if (compressionMethod === 8) {
      uncompressed = await inflateDeflateRaw(dataSlice);
    } else {
      continue;
    }

    extracted[baseName] = decoder.decode(uncompressed);
  }

  return extracted;
}

/**
 * Lee un File (.csv o .zip) exportado desde Letterboxd y devuelve la vista previa deduplicada.
 */
export async function importLetterboxdFile(
  file: File,
  existingItems: Pick<Item, 'title' | 'releaseYear'>[]
): Promise<LetterboxdImportPreview> {
  const lowerName = file.name.toLowerCase();

  let filesMap: Record<string, string>;
  if (lowerName.endsWith('.zip')) {
    const buffer = await file.arrayBuffer();
    filesMap = await extractLetterboxdCsvsFromZip(buffer);
    if (Object.keys(filesMap).length === 0) {
      throw new Error(
        'No se encontraron archivos de Letterboxd (watched.csv, watchlist.csv, ratings.csv, diary.csv o reviews.csv) dentro del ZIP.'
      );
    }
  } else if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    filesMap = { [getBaseFileName(file.name)]: text };
  } else {
    throw new Error('Formato no compatible. Selecciona un archivo .csv o .zip de Letterboxd.');
  }

  const { entries, detectedFiles } = parseLetterboxdFiles(filesMap);
  if (entries.length === 0) {
    throw new Error(
      'No se encontraron películas válidas en el archivo seleccionado.'
    );
  }

  return deduplicateLetterboxdEntries(entries, existingItems, detectedFiles);
}

/**
 * Calcula un timestamp ISO determinista respetando Date ('YYYY-MM-DD') y desempate por fila.
 */
export function computeLetterboxdTimestamp(
  entry: Pick<LetterboxdParsedEntry, 'watchedDate' | 'rowIndex'>,
  fallbackNow: string,
  fallbackIndex = 0
): string {
  const parsedFallback = Date.parse(fallbackNow);
  const safeFallbackMs = Number.isFinite(parsedFallback) ? parsedFallback : 0;
  const parsedDate = entry.watchedDate
    ? Date.parse(`${entry.watchedDate}T12:00:00Z`)
    : safeFallbackMs;
  const baseMs = Number.isFinite(parsedDate) ? parsedDate : safeFallbackMs;
  const tieBreakerIndex = entry.rowIndex ?? fallbackIndex;
  return new Date(baseMs + tieBreakerIndex * 1000).toISOString();
}

/**
 * Convierte las entradas previsualizadas de Letterboxd en entidades Item listas para el store.
 */
export function buildItemsFromLetterboxdEntries(
  entries: LetterboxdParsedEntry[],
  collection: Collection,
  now: string
): Item[] {
  const completedStatus =
    collection.statuses.find((s) => s.isCompleted) ?? collection.statuses[0];
  const pendingStatus =
    collection.statuses.find(
      (s) => !s.isCompleted && s.label.toLowerCase().includes('pendiente')
    ) ??
    collection.statuses.find((s) => !s.isCompleted) ??
    collection.statuses[0];

  return entries.map((entry, idx) => {
    const isCompleted = entry.targetStatus === 'completed';
    const targetStatus = isCompleted ? completedStatus : pendingStatus;
    const itemCreatedAt = computeLetterboxdTimestamp(entry, now, idx);

    const meta: Record<string, string | number | boolean> = {
      source: 'letterboxd',
      importBatchId: now,
    };
    if (entry.letterboxdUri) {
      meta.letterboxdUri = entry.letterboxdUri;
    }

    const validReleaseYear =
      typeof entry.releaseYear === 'number' && Number.isInteger(entry.releaseYear)
        ? entry.releaseYear
        : undefined;
    const validRating =
      typeof entry.rating === 'number' &&
      Number.isFinite(entry.rating) &&
      entry.rating > 0
        ? Math.round(entry.rating * 10) / 10
        : undefined;
    const cleanNotes =
      typeof entry.notes === 'string' && entry.notes.trim().length > 0
        ? entry.notes.trim()
        : undefined;

    return {
      id: crypto.randomUUID(),
      collectionId: collection.id,
      title: entry.title,
      subtitle: 'Película',
      releaseYear: validReleaseYear,
      coverUrl: entry.coverUrl,
      statusId: targetStatus.id,
      rating: validRating,
      notes: cleanNotes,
      meta,
      xpAwarded: Boolean(targetStatus.isCompleted),
      reviewXpAwarded: Boolean(cleanNotes && validRating),
      completedAt: targetStatus.isCompleted ? itemCreatedAt : undefined,
      createdAt: itemCreatedAt,
      updatedAt: itemCreatedAt,
    };
  });
}
