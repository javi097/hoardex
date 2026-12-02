import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchMoviePoster,
  normalizeTmdbResult,
  normalizeTvMazeShow,
  tmdbProvider,
} from './tmdb';

describe('tmdbProvider', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_TMDB_API_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns empty array for blank query without fetching', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await tmdbProvider.search('   ')).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalizes TMDB movie and tv results and skips person entries', () => {
    expect(
      normalizeTmdbResult({
        id: 1,
        media_type: 'person',
        name: 'Christopher Nolan',
      })
    ).toBeNull();

    expect(
      normalizeTmdbResult({
        id: 27205,
        media_type: 'movie',
        title: 'Origen',
        release_date: '2010-07-15',
        poster_path: '/poster.jpg',
        vote_average: 8.36,
      })
    ).toEqual({
      externalId: 'tmdb:movie:27205',
      title: 'Origen',
      subtitle: 'Película',
      releaseYear: 2010,
      coverUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      meta: {
        tmdbId: 27205,
        mediaType: 'movie',
        tmdbRating: 8.4,
      },
    });
  });

  it('queries TMDB /3/search/multi?language=es-ES when VITE_TMDB_API_KEY is configured', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            id: 1396,
            media_type: 'tv',
            name: 'Breaking Bad',
            first_air_date: '2008-01-20',
            poster_path: '/bb.jpg',
          },
          {
            id: 99,
            media_type: 'person',
            name: 'Bryan Cranston',
          },
        ],
      }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const results = await tmdbProvider.search('Breaking Bad');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('https://api.themoviedb.org/3/search/multi');
    expect(url).toContain('language=es-ES');
    expect(url).toContain('api_key=tmdb-test-key');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      externalId: 'tmdb:tv:1396',
      title: 'Breaking Bad',
      subtitle: 'Serie',
      releaseYear: 2008,
      coverUrl: 'https://image.tmdb.org/t/p/w500/bb.jpg',
    });
  });

  it('falls back automatically to TVMaze when VITE_TMDB_API_KEY is not set', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          score: 0.9,
          show: {
            id: 169,
            name: 'Severance',
            premiered: '2022-02-18',
            genres: ['Drama', 'Thriller'],
            image: {
              medium: 'http://static.tvmaze.com/uploads/images/medium_portrait/1.jpg',
            },
            rating: { average: 8.7 },
          },
        },
      ],
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const results = await tmdbProvider.search('Severance');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.tvmaze.com/search/shows?q=Severance'
    );
    expect(results).toEqual([
      normalizeTvMazeShow({
        score: 0.9,
        show: {
          id: 169,
          name: 'Severance',
          premiered: '2022-02-18',
          genres: ['Drama', 'Thriller'],
          image: {
            medium: 'http://static.tvmaze.com/uploads/images/medium_portrait/1.jpg',
          },
          rating: { average: 8.7 },
        },
      }),
    ]);
    expect(results[0].coverUrl).toMatch(/^https:\/\//);
  });

  describe('fetchMoviePoster', () => {
    it('returns poster immediately when /3/search/movie with exact year finds one', async () => {
      vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          results: [{ id: 1, poster_path: '/parasite.jpg' }],
        }),
      } as unknown as Response);
      vi.stubGlobal('fetch', fetchMock);

      const poster = await fetchMoviePoster('Parasite', 2019);

      expect(poster).toBe('https://image.tmdb.org/t/p/w500/parasite.jpg');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const url = fetchMock.mock.calls[0][0] as string;
      expect(url).toContain('/3/search/movie');
      expect(url).toContain('year=2019');
      expect(url).toContain('language=es-ES');
    });

    it('falls back to /3/search/movie without year when year search returns no poster', async () => {
      vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ results: [] }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            results: [{ id: 2, poster_path: '/festival-film.jpg' }],
          }),
        } as unknown as Response);
      vi.stubGlobal('fetch', fetchMock);

      const poster = await fetchMoviePoster('Festival Film', 2023);

      expect(poster).toBe('https://image.tmdb.org/t/p/w500/festival-film.jpg');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][0]).toContain('year=2023');
      expect(fetchMock.mock.calls[1][0]).toContain('/3/search/movie');
      expect(fetchMock.mock.calls[1][0]).not.toContain('year=');
    });

    it('falls back to /3/search/tv when movie searches return no poster', async () => {
      vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ results: [] }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ results: [] }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            results: [{ id: 87108, poster_path: '/chernobyl.jpg' }],
          }),
        } as unknown as Response);
      vi.stubGlobal('fetch', fetchMock);

      const poster = await fetchMoviePoster('Chernobyl', 2019);

      expect(poster).toBe('https://image.tmdb.org/t/p/w500/chernobyl.jpg');
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[2][0]).toContain('/3/search/tv');
    });
  });
});
