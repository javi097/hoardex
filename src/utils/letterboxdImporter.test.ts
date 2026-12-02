import { describe, expect, it } from 'vitest';
import {
  buildItemsFromLetterboxdEntries,
  deduplicateLetterboxdEntries,
  extractLetterboxdCsvsFromZip,
  normalizeLetterboxdRating,
  parseLetterboxdCsv,
  parseLetterboxdFiles,
} from './letterboxdImporter';
import type { Collection } from '@/interfaces/collection.interface';
import { mapItemToRow } from '@/features/sync/core/mappers';

const WATCHED_CSV = `Date,Name,Year,Letterboxd URI
2025-11-10,Parasite,2019,https://boxd.it/hoho
2025-11-12,"Everything Everywhere, All at Once",2022,https://boxd.it/eeao
`;

const WATCHLIST_CSV = `Date,Name,Year,Letterboxd URI
2026-01-05,Dune: Part Two,2024,https://boxd.it/dune2
2026-01-06,Parasite,2019,https://boxd.it/hoho
`;

const RATINGS_CSV = `Date,Name,Year,Letterboxd URI,Rating
2025-11-10,Parasite,2019,https://boxd.it/hoho,4.5
2025-11-15,Spirited Away,2001,https://boxd.it/sa,3.5
`;

const REVIEWS_CSV = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date
2025-11-10,Parasite,2019,https://boxd.it/hoho,5,No,"Obra maestra, ""increíble"" de principio a fin.",drama,2025-11-10
`;

function createStoredZipBuffer(files: Record<string, string>): ArrayBuffer {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const centralDirChunks: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);

    // Local file header (30 bytes + name)
    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(8, 0, true); // stored
    localView.setUint32(18, dataBytes.length, true);
    localView.setUint32(22, dataBytes.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    chunks.push(local, dataBytes);

    // Central directory header (46 bytes + name)
    const cd = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(cd.buffer);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(10, 0, true); // stored
    cdView.setUint32(20, dataBytes.length, true);
    cdView.setUint32(24, dataBytes.length, true);
    cdView.setUint16(28, nameBytes.length, true);
    cdView.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    centralDirChunks.push(cd);

    offset += local.length + dataBytes.length;
  }

  const centralDirSize = centralDirChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, Object.keys(files).length, true);
  eocdView.setUint16(10, Object.keys(files).length, true);
  eocdView.setUint32(12, centralDirSize, true);
  eocdView.setUint32(16, offset, true);

  const totalLen = offset + centralDirSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of [...chunks, ...centralDirChunks, eocd]) {
    out.set(c, pos);
    pos += c.length;
  }
  return out.buffer;
}

describe('letterboxdImporter', () => {
  it('preserves Letterboxd half-star ratings (1 to 5 in 0.5 steps, clamping 0.5 to 1)', () => {
    expect(normalizeLetterboxdRating('0.5')).toBe(1);
    expect(normalizeLetterboxdRating('1.5')).toBe(1.5);
    expect(normalizeLetterboxdRating('3.5')).toBe(3.5);
    expect(normalizeLetterboxdRating('4.5')).toBe(4.5);
    expect(normalizeLetterboxdRating('5')).toBe(5);
    expect(normalizeLetterboxdRating('')).toBeUndefined();
  });

  it('parses watched.csv, watchlist.csv, and ratings.csv with quoted commas and statuses', () => {
    const watched = parseLetterboxdCsv(WATCHED_CSV, 'watched.csv');
    expect(watched).toHaveLength(2);
    expect(watched[0]).toMatchObject({
      title: 'Parasite',
      releaseYear: 2019,
      targetStatus: 'completed',
    });
    expect(watched[1]).toMatchObject({
      title: 'Everything Everywhere, All at Once',
      releaseYear: 2022,
      targetStatus: 'completed',
    });

    const watchlist = parseLetterboxdCsv(WATCHLIST_CSV, 'watchlist.csv');
    expect(watchlist).toHaveLength(2);
    expect(watchlist[0]).toMatchObject({
      title: 'Dune: Part Two',
      releaseYear: 2024,
      targetStatus: 'pending',
    });

    const ratings = parseLetterboxdCsv(RATINGS_CSV, 'ratings.csv');
    expect(ratings).toHaveLength(2);
    expect(ratings[0].rating).toBe(4.5);
    expect(ratings[1].rating).toBe(3.5);
  });

  it('merges overlapping entries across files prioritizing completed status, rating and review notes', () => {
    const { entries, detectedFiles } = parseLetterboxdFiles({
      'watchlist.csv': WATCHLIST_CSV,
      'watched.csv': WATCHED_CSV,
      'ratings.csv': RATINGS_CSV,
      'reviews.csv': REVIEWS_CSV,
    });

    expect(detectedFiles).toEqual([
      'watchlist.csv',
      'watched.csv',
      'ratings.csv',
      'reviews.csv',
    ]);
    // Parasite, Everything Everywhere, Dune: Part Two, Spirited Away -> 4 unique
    expect(entries).toHaveLength(4);

    const parasite = entries.find((e) => e.title === 'Parasite')!;
    expect(parasite.targetStatus).toBe('completed');
    expect(parasite.rating).toBe(5);
    expect(parasite.notes).toBe('Obra maestra, "increíble" de principio a fin.');

    const dune = entries.find((e) => e.title === 'Dune: Part Two')!;
    expect(dune.targetStatus).toBe('pending');
  });

  it('deduplicates against existing collection items by normalized title and year', () => {
    const { entries, detectedFiles } = parseLetterboxdFiles({
      'watched.csv': WATCHED_CSV,
      'watchlist.csv': WATCHLIST_CSV,
    });

    const preview = deduplicateLetterboxdEntries(
      entries,
      [{ title: '  parasite  ', releaseYear: 2019 }],
      detectedFiles
    );

    expect(preview.totalParsedCount).toBe(3);
    expect(preview.skippedDuplicatesCount).toBe(1);
    expect(preview.entries).toHaveLength(2);
    expect(preview.entries.map((e) => e.title)).not.toContain('Parasite');
  });

  it('extracts relevant CSV files from a ZIP archive and builds collection items', async () => {
    const zipBuffer = createStoredZipBuffer({
      'letterboxd-export/watched.csv': WATCHED_CSV,
      'letterboxd-export/watchlist.csv': WATCHLIST_CSV,
      'letterboxd-export/profile.csv': 'Username,Date\njdoe,2025-01-01\n',
    });

    const extracted = await extractLetterboxdCsvsFromZip(zipBuffer);
    expect(Object.keys(extracted).sort()).toEqual([
      'watched.csv',
      'watchlist.csv',
    ]);

    const { entries } = parseLetterboxdFiles(extracted);
    const mockCollection: Collection = {
      id: 'col-movies',
      name: 'Películas y Series',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [
        { id: 'mv-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'mv-completed', label: 'Vista', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const built = buildItemsFromLetterboxdEntries(
      entries,
      mockCollection,
      '2026-12-02T20:00:00.000Z'
    );
    expect(built).toHaveLength(3);
    expect(built.find((it) => it.title === 'Parasite')?.statusId).toBe(
      'mv-completed'
    );
    expect(built.find((it) => it.title === 'Dune: Part Two')?.statusId).toBe(
      'mv-pending'
    );
  });

  it('preserves Date and deterministic row-index tie-breaker so newest entries have strictly higher createdAt', () => {
    const csvWithSameAndDifferentDates = `Date,Name,Year,Letterboxd URI
2025-11-10,Película Antigua,2020,https://boxd.it/1
2025-11-12,Primera del día,2021,https://boxd.it/2
2025-11-12,Segunda del día (más reciente),2022,https://boxd.it/3
`;
    const parsed = parseLetterboxdCsv(csvWithSameAndDifferentDates, 'watched.csv');
    const mockCollection: Collection = {
      id: 'col-movies',
      name: 'Películas y Series',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [
        { id: 'mv-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'mv-completed', label: 'Vista', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const items = buildItemsFromLetterboxdEntries(
      parsed,
      mockCollection,
      '2026-12-02T20:00:00.000Z'
    );

    const oldMs = Date.parse(items[0].createdAt);
    const firstSameDayMs = Date.parse(items[1].createdAt);
    const secondSameDayMs = Date.parse(items[2].createdAt);

    expect(items[0].createdAt).toBe('2025-11-10T12:00:00.000Z');
    expect(items[1].createdAt).toBe('2025-11-12T12:00:01.000Z');
    expect(items[2].createdAt).toBe('2025-11-12T12:00:02.000Z');
    expect(secondSameDayMs).toBeGreaterThan(firstSameDayMs);
    expect(firstSameDayMs).toBeGreaterThan(oldMs);
  });

  it('preserves 0.5 half-star ratings (e.g. 3.5) and notes when merging ratings.csv, reviews.csv and watched.csv', () => {
    const ratingsCsv = `Date,Name,Year,Letterboxd URI,Rating
2025-12-01,Arrival,2016,https://boxd.it/arr,3.5
`;
    const reviewsCsv = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date
2025-12-01,Arrival,2016,https://boxd.it/arr,,,,sci-fi,2025-12-01
`;
    const reviewsWithTextCsv = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date
2025-12-01,Arrival,2016,https://boxd.it/arr,3.5,,Obra maestra de ciencia ficción,,2025-12-01
`;
    const watchedNoRatingCsv = `Date,Name,Year,Letterboxd URI
2025-12-02,Arrival,2016,https://boxd.it/arr
`;

    // Orden crítico: ratings.csv tiene 3.5 -> watched.csv (sin Rating) llega después -> no debe borrar 3.5 ni la reseña
    const { entries } = parseLetterboxdFiles({
      'ratings.csv': ratingsCsv,
      'reviews.csv': reviewsWithTextCsv,
      'watched.csv': watchedNoRatingCsv,
      'diary.csv': reviewsCsv,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].rating).toBe(3.5);
    expect(entries[0].notes).toBe('Obra maestra de ciencia ficción');

    const mockCollection: Collection = {
      id: 'col-movies',
      name: 'Películas y Series',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [
        { id: 'mv-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'mv-completed', label: 'Vista', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const items = buildItemsFromLetterboxdEntries(
      entries,
      mockCollection,
      '2026-12-02T20:00:00.000Z'
    );
    expect(items[0].rating).toBe(3.5);
    expect(items[0].notes).toBe('Obra maestra de ciencia ficción');
  });

  it('generates valid v4 UUIDs and Supabase-compatible payloads for all imported items', () => {
    const ratingsCsv = `Date,Name,Year,Letterboxd URI,Rating
2025-11-10,Parasite,2019,https://boxd.it/hoho,4.5
2025-11-12,Dune: Part Two,2024,https://boxd.it/dune2,3.5
`;
    const { entries } = parseLetterboxdFiles({
      'ratings.csv': ratingsCsv,
      'watched.csv': WATCHED_CSV,
    });
    const mockCollection: Collection = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Películas y Series',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [
        { id: 'mv-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'mv-completed', label: 'Vista', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const items = buildItemsFromLetterboxdEntries(
      entries,
      mockCollection,
      '2026-12-02T20:00:00.000Z'
    );

    const uuidV4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    for (const item of items) {
      expect(item.id).toMatch(uuidV4Regex);
      const row = mapItemToRow(
        item,
        '22222222-2222-4222-8222-222222222222',
        '2026-12-02T20:00:00.000Z'
      );

      expect(row.id).toBe(item.id);
      expect(row.collection_id).toBe(mockCollection.id);
      expect(row.user_id).toBe('22222222-2222-4222-8222-222222222222');
      expect(typeof row.title).toBe('string');
      expect(row.rating === null || typeof row.rating === 'number').toBe(true);
      expect(Number.isNaN(row.rating)).toBe(false);
      expect(Number.isFinite(Date.parse(row.created_at))).toBe(true);
      expect(Number.isFinite(Date.parse(row.updated_at))).toBe(true);
      expect(Object.values(row.meta).every((v) => v !== undefined)).toBe(true);
    }
  });
});
