import { describe, expect, it } from 'vitest';
import type { Collection } from '@/interfaces/collection.interface';
import {
  buildItemsFromGoodreadsEntries,
  cleanGoodreadsIsbn,
  deduplicateGoodreadsEntries,
  parseGoodreadsCsv,
  resolveGoodreadsStatus,
} from './goodreadsCsvParser';

const booksCollection: Collection = {
  id: 'col-books',
  name: 'Libros',
  icon: 'BookOpen',
  accentColor: '#10b981',
  provider: 'openLibrary',
  statuses: [
    { id: 'bk-pending', label: 'Pendiente', isCompleted: false, order: 0 },
    { id: 'bk-reading', label: 'Leyendo', isCompleted: false, order: 1 },
    { id: 'bk-completed', label: 'Leído', isCompleted: true, order: 2 },
  ],
  createdAt: '2026-01-01T00:00:00Z',
};

const SAMPLE_GOODREADS_CSV = [
  'Book Id,Title,Author,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review',
  '42,"El Imperio Final","Brandon Sanderson","=""8466658890""","=""9788466658898""",5,4.48,"Nova","Hardcover",688,2016,2006,2024/05/12,2024/01/03,"read",read,"Un sistema de magia brillante.<br/>Muy recomendado."',
  '99,"Alchemised","SenLinYu","=""0593972708""","=""9780593972700""",0,4.60,"Del Rey","Hardcover",1024,2025,2025,,2025/10/01,"currently-reading",currently-reading,""',
  '105,"Proyecto Hail Mary","Andy Weir","=""""","=""""",0,4.51,"Nova","Paperback",544,2021,2021,,2026/02/15,"to-read",to-read,""',
].join('\n');

describe('goodreadsCsvParser', () => {
  it('cleans Goodreads ="..." ISBN wrapping', () => {
    expect(cleanGoodreadsIsbn('="9788466658898"')).toBe('9788466658898');
    expect(cleanGoodreadsIsbn('="0593972708"')).toBe('0593972708');
    expect(cleanGoodreadsIsbn('=""')).toBeUndefined();
    expect(cleanGoodreadsIsbn('')).toBeUndefined();
  });

  it('parses Goodreads CSV rows including shelves, 0 rating as undefined, years, dates and reviews', () => {
    const parsed = parseGoodreadsCsv(SAMPLE_GOODREADS_CSV);

    expect(parsed.error).toBeUndefined();
    expect(parsed.entries).toHaveLength(3);

    expect(parsed.entries[0]).toMatchObject({
      bookId: '42',
      title: 'El Imperio Final',
      author: 'Brandon Sanderson',
      isbn: '8466658890',
      isbn13: '9788466658898',
      rating: 5,
      publisher: 'Nova',
      pages: 688,
      releaseYear: 2006,
      dateRead: '2024-05-12',
      shelf: 'read',
      review: 'Un sistema de magia brillante.\nMuy recomendado.',
    });

    expect(parsed.entries[1]).toMatchObject({
      title: 'Alchemised',
      shelf: 'currently-reading',
      rating: undefined,
      releaseYear: 2025,
    });

    expect(parsed.entries[2]).toMatchObject({
      title: 'Proyecto Hail Mary',
      shelf: 'to-read',
      isbn: undefined,
      isbn13: undefined,
    });
  });

  it('returns clear error for empty CSV or missing Title column', () => {
    expect(parseGoodreadsCsv('').error).toMatch(/vacío/i);
    expect(parseGoodreadsCsv('Author,Year\nFoo,2020').error).toMatch(/Title/i);
  });

  it('deduplicates entries against existing collection items by ISBN or title+author', () => {
    const parsed = parseGoodreadsCsv(SAMPLE_GOODREADS_CSV);
    const deduped = deduplicateGoodreadsEntries(parsed.entries, [
      {
        title: 'El Imperio Final',
        subtitle: 'Brandon Sanderson',
        meta: { isbn13: '9788466658898' },
      },
    ]);

    expect(deduped.totalParsedCount).toBe(3);
    expect(deduped.skippedDuplicatesCount).toBe(1);
    expect(deduped.entries.map((e) => e.title)).toEqual([
      'Alchemised',
      'Proyecto Hail Mary',
    ]);
  });

  it('maps shelves accurately and builds Item records with enriched metadata and importBatchId', () => {
    expect(resolveGoodreadsStatus('read', booksCollection.statuses)).toEqual({
      statusId: 'bk-completed',
      isCompleted: true,
    });
    expect(
      resolveGoodreadsStatus('currently-reading', booksCollection.statuses)
    ).toEqual({
      statusId: 'bk-reading',
      isCompleted: false,
    });
    expect(resolveGoodreadsStatus('to-read', booksCollection.statuses)).toEqual({
      statusId: 'bk-pending',
      isCompleted: false,
    });

    const parsed = parseGoodreadsCsv(SAMPLE_GOODREADS_CSV);
    const now = '2026-12-06T18:00:00.000Z';
    const items = buildItemsFromGoodreadsEntries(parsed.entries, {
      collection: booksCollection,
      now,
      importBatchId: now,
      enrichmentByKey: {
        [parsed.entries[1].key]: {
          externalId: 'gb-alchemised',
          title: 'Alchemised',
          coverUrl: 'https://books.google.com/alchemised.jpg',
          meta: {
            source: 'googleBooks',
            googleBooksId: 'gb-alchemised',
            genres: 'Fantasy',
            synopsis: 'Sinopsis de Alchemised.',
          },
        },
      },
    });

    expect(items).toHaveLength(3);
    expect(items[0].statusId).toBe('bk-completed');
    expect(items[0].xpAwarded).toBe(true);
    expect(items[0].completedAt).toBe('2024-05-12T12:00:00.000Z');
    expect(items[0].notes).toBe(
      'Un sistema de magia brillante.\nMuy recomendado.'
    );
    expect(items[0].meta).toMatchObject({
      source: 'goodreads',
      importSource: 'goodreads',
      importBatchId: now,
      isbn13: '9788466658898',
    });

    expect(items[1].statusId).toBe('bk-reading');
    expect(items[1].coverUrl).toBe('https://books.google.com/alchemised.jpg');
    expect(items[1].meta.googleBooksId).toBe('gb-alchemised');
    expect(items[1].xpAwarded).toBe(false);

    expect(items[2].statusId).toBe('bk-pending');
  });
});
