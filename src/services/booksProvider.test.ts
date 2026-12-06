import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  booksProvider,
  deduplicateBookResults,
  fetchBookMetadata,
  normalizeBookCoverUrl,
  normalizeGoogleBooksVolume,
} from './booksProvider';
import { openLibraryProvider } from '@/providers/openLibrary';

describe('booksProvider & Google Books integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('normalizeBookCoverUrl', () => {
    it('upgrades http to https and strips edge=curl from Google Books thumbnails', () => {
      const normalized = normalizeBookCoverUrl(
        'http://books.google.com/books/content?id=abc123&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api'
      );
      expect(normalized).toBe(
        'https://books.google.com/books/content?id=abc123&printsec=frontcover&img=1&zoom=1&source=gbs_api'
      );
    });

    it('preserves valid https URLs without edge=curl and rejects empty/invalid values', () => {
      expect(
        normalizeBookCoverUrl('https://covers.openlibrary.org/b/id/42-L.jpg')
      ).toBe('https://covers.openlibrary.org/b/id/42-L.jpg');
      expect(normalizeBookCoverUrl('')).toBeUndefined();
      expect(normalizeBookCoverUrl(null)).toBeUndefined();
      expect(normalizeBookCoverUrl('ftp://example.com/book.jpg')).toBeUndefined();
    });
  });

  describe('normalizeGoogleBooksVolume', () => {
    it('normalizes title, authors, year, normalized cover and ISBN-13/publisher metadata', () => {
      const result = normalizeGoogleBooksVolume({
        id: 'vol-alchemised',
        volumeInfo: {
          title: 'Alchemised',
          authors: ['SenLinYu'],
          publisher: 'Del Rey',
          publishedDate: '2025-09-23',
          pageCount: 1024,
          categories: ['Fiction / Fantasy'],
          description: '<p>A dark fantasy <strong>novel</strong>.</p>',
          industryIdentifiers: [
            { type: 'ISBN_10', identifier: '0593972708' },
            { type: 'ISBN_13', identifier: '9780593972700' },
          ],
          imageLinks: {
            thumbnail:
              'http://books.google.com/books/content?id=vol-alchemised&img=1&edge=curl',
            large:
              'http://books.google.com/books/content?id=vol-alchemised&img=1&zoom=2&edge=curl',
          },
        },
      });

      expect(result).not.toBeNull();
      expect(result?.externalId).toBe('vol-alchemised');
      expect(result?.title).toBe('Alchemised');
      expect(result?.subtitle).toBe('SenLinYu');
      expect(result?.releaseYear).toBe(2025);
      expect(result?.coverUrl).toBe(
        'https://books.google.com/books/content?id=vol-alchemised&img=1&zoom=2'
      );
      expect(result?.meta?.isbn13).toBe('9780593972700');
      expect(result?.meta?.isbn).toBe('9780593972700');
      expect(result?.meta?.pages).toBe(1024);
      expect(result?.meta?.publisher).toBe('Del Rey');
      expect(result?.meta?.synopsis).toBe('A dark fantasy novel .');
      expect(result?.meta?.googleBooksId).toBe('vol-alchemised');
    });
  });

  describe('deduplicateBookResults', () => {
    it('deduplicates by ISBN-13 or title+author and merges missing fields + fallbackCoverUrl', () => {
      const merged = deduplicateBookResults(
        [
          {
            externalId: 'gb-1',
            title: 'Dune',
            subtitle: 'Frank Herbert',
            coverUrl: 'https://books.google.com/dune.jpg',
            meta: { source: 'googleBooks', isbn13: '9780441172719' },
          },
          {
            externalId: 'gb-2',
            title: 'El Nombre del Viento',
            subtitle: 'Patrick Rothfuss',
            meta: { source: 'googleBooks' },
          },
        ],
        [
          {
            externalId: '/works/OL1W',
            title: 'Dune (Edición)',
            subtitle: 'Frank Herbert',
            releaseYear: 1965,
            coverUrl: 'https://covers.openlibrary.org/b/id/1-M.jpg',
            meta: {
              openLibraryKey: '/works/OL1W',
              isbn13: '9780441172719',
              pages: 688,
            },
          },
          {
            externalId: '/works/OL2W',
            title: 'El nombre del viento',
            subtitle: 'Patrick Rothfuss',
            coverUrl: 'https://covers.openlibrary.org/b/id/2-M.jpg',
            meta: { openLibraryKey: '/works/OL2W', pages: 880 },
          },
        ]
      );

      expect(merged).toHaveLength(2);
      expect(merged[0].coverUrl).toBe('https://books.google.com/dune.jpg');
      expect(merged[0].meta?.fallbackCoverUrl).toBe(
        'https://covers.openlibrary.org/b/id/1-M.jpg'
      );
      expect(merged[0].releaseYear).toBe(1965);
      expect(merged[0].meta?.pages).toBe(688);

      expect(merged[1].coverUrl).toBe(
        'https://covers.openlibrary.org/b/id/2-M.jpg'
      );
      expect(merged[1].meta?.pages).toBe(880);
    });
  });

  describe('booksProvider.search', () => {
    it('uses Google Books via /api/books without calling Open Library when >= 5 well-covered results arrive', async () => {
      const gbItems = Array.from({ length: 5 }, (_, idx) => ({
        id: `gb-${idx}`,
        volumeInfo: {
          title: `Libro ${idx + 1}`,
          authors: ['Autor Test'],
          publishedDate: '2025',
          imageLinks: {
            thumbnail: `http://books.google.com/cover-${idx}.jpg?edge=curl`,
          },
        },
      }));

      const fetchSpy = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ items: gbItems }),
      });
      vi.stubGlobal('fetch', fetchSpy);

      const olSpy = vi.spyOn(openLibraryProvider, 'search');

      const results = await booksProvider.search('Libro');

      expect(results).toHaveLength(5);
      expect(results[0].coverUrl).toBe('https://books.google.com/cover-0.jpg');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/books?q=Libro');
      expect(olSpy).not.toHaveBeenCalled();
    });

    it('falls back automatically to Open Library when /api/books and direct Google Books fail', async () => {
      const fetchSpy = vi
        .fn()
        .mockRejectedValue(new Error('Google Books unavailable'));
      vi.stubGlobal('fetch', fetchSpy);

      const olSpy = vi
        .spyOn(openLibraryProvider, 'search')
        .mockResolvedValue([
          {
            externalId: '/works/OL999W',
            title: 'Respaldo Open Library',
            subtitle: 'Autora',
            coverUrl: 'https://covers.openlibrary.org/b/id/999-M.jpg',
            meta: { openLibraryKey: '/works/OL999W' },
          },
        ]);

      const results = await booksProvider.search('Respaldo');

      expect(olSpy).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('Respaldo Open Library');
    });
  });

  describe('fetchBookMetadata', () => {
    it('queries Google Books by ISBN first and falls back to Open Library ISBN cover when missing', async () => {
      const fetchSpy = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'gb-isbn-hit',
              volumeInfo: {
                title: 'Proyecto Hail Mary',
                authors: ['Andy Weir'],
                publishedDate: '2021',
                imageLinks: {
                  thumbnail:
                    'http://books.google.com/books/content?id=phm&zoom=1&edge=curl',
                },
              },
            },
          ],
        }),
      });
      vi.stubGlobal('fetch', fetchSpy);

      const found = await fetchBookMetadata({
        title: 'Proyecto Hail Mary',
        author: 'Andy Weir',
        isbn: '9780593135204',
      });

      expect(String(fetchSpy.mock.calls[0][0])).toContain(
        '/api/books?q=isbn%3A9780593135204'
      );
      expect(found?.coverUrl).toBe(
        'https://books.google.com/books/content?id=phm&zoom=1'
      );

      // Si ambas búsquedas no devuelven portada, recurre al endpoint directo de Open Library por ISBN
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ items: [] }),
        })
      );
      vi.spyOn(openLibraryProvider, 'search').mockResolvedValue([]);

      const isbnFallback = await fetchBookMetadata({
        title: 'Libro Raro',
        isbn: '9788498387087',
      });

      expect(isbnFallback?.coverUrl).toBe(
        'https://covers.openlibrary.org/b/isbn/9788498387087-L.jpg'
      );
    });
  });
});
