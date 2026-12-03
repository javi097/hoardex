import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMediaDetailsCache,
  fetchEnrichedMediaDetails,
  stripHtmlTags,
} from './mediaDetailsService';

describe('mediaDetailsService', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    clearMediaDetailsCache();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');
    vi.stubEnv('VITE_RAWG_API_KEY', 'rawg-test-key');
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('strips HTML tags and decodes entities cleanly', () => {
    expect(
      stripHtmlTags('<p>Un RPG &amp; aventura<br/>en &quot;Hyrule&quot;.</p>')
    ).toBe('Un RPG & aventura\nen "Hyrule".');
  });

  it('fetches TMDB Spanish details + ES flatrate watch providers and caches results in memory', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/3/movie/27205/watch/providers')) {
        return {
          ok: true,
          json: async () => ({
            results: {
              ES: {
                link: 'https://www.themoviedb.org/movie/27205/watch?locale=ES',
                flatrate: [
                  {
                    provider_id: 8,
                    provider_name: 'Netflix',
                    logo_path: '/netflix.jpg',
                    display_priority: 1,
                  },
                  {
                    provider_id: 119,
                    provider_name: 'Amazon Prime Video',
                    logo_path: '/prime.jpg',
                    display_priority: 2,
                  },
                ],
              },
            },
          }),
        };
      }

      if (url.includes('/3/movie/27205')) {
        return {
          ok: true,
          json: async () => ({
            id: 27205,
            title: 'Origen',
            original_title: 'Inception',
            tagline: 'Tu mente es el escenario del crimen.',
            overview: 'Un ladrón especializado en extraer secretos del subconsciente.',
            poster_path: '/origen.jpg',
            release_date: '2010-07-16',
            runtime: 148,
            genres: [
              { id: 28, name: 'Acción' },
              { id: 878, name: 'Ciencia ficción' },
            ],
            credits: {
              crew: [{ name: 'Christopher Nolan', job: 'Director' }],
              cast: [
                { name: 'Leonardo DiCaprio', order: 0 },
                { name: 'Joseph Gordon-Levitt', order: 1 },
              ],
            },
            vote_average: 8.4,
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const first = await fetchEnrichedMediaDetails({
      title: 'Origen',
      externalId: 'tmdb:movie:27205',
      provider: 'tmdb',
      meta: { tmdbId: 27205, mediaType: 'movie' },
    });

    expect(first.source).toBe('api');
    expect(first.title).toBe('Origen');
    expect(first.originalTitle).toBe('Inception');
    expect(first.tagline).toBe('Tu mente es el escenario del crimen.');
    expect(first.directorOrCreator).toBe('Christopher Nolan');
    expect(first.cast).toEqual(['Leonardo DiCaprio', 'Joseph Gordon-Levitt']);
    expect(first.releaseYear).toBe(2010);
    expect(first.durationOrLength).toBe('148 min');
    expect(first.averageRating).toBe(8.4);
    expect(first.ratingScale).toBe(10);
    expect(first.ratingSource).toBe('TMDB');
    expect(first.genres).toEqual(['Acción', 'Ciencia ficción']);
    expect(first.watchProviders).toEqual([
      {
        providerId: 8,
        providerName: 'Netflix',
        logoUrl: 'https://image.tmdb.org/t/p/w92/netflix.jpg',
      },
      {
        providerId: 119,
        providerName: 'Amazon Prime Video',
        logoUrl: 'https://image.tmdb.org/t/p/w92/prime.jpg',
      },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain('language=es-ES');

    // Segunda consulta del mismo ítem debe venir de la caché en memoria
    const second = await fetchEnrichedMediaDetails({
      title: 'Origen',
      externalId: 'tmdb:movie:27205',
      provider: 'tmdb',
      meta: { tmdbId: 27205, mediaType: 'movie' },
    });

    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches RAWG game details with cleaned HTML synopsis translated to Spanish, platforms, developer and Metacritic', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/translate') {
        return {
          ok: true,
          json: async () => ({
            translatedText:
              'Un RPG de fantasía oscura creado por FromSoftware para explorar las Tierras Intermedias.',
          }),
        };
      }

      return {
        ok: true,
        json: async () => ({
          id: 326292,
          name: 'Elden Ring',
          released: '2022-02-25',
          background_image: 'https://media.rawg.io/elden.jpg',
          description:
            '<p>The new dark fantasy RPG from <strong>FromSoftware</strong> for players who explore the Lands Between.</p>',
          metacritic: 96,
          rating: 4.52,
          platforms: [
            { platform: { id: 4, name: 'PC', slug: 'pc' } },
            { platform: { id: 187, name: 'PlayStation 5', slug: 'playstation5' } },
          ],
          genres: [
            { id: 4, name: 'Action' },
            { id: 5, name: 'RPG' },
          ],
          developers: [{ id: 1, name: 'FromSoftware' }],
          publishers: [{ id: 2, name: 'Bandai Namco' }],
        }),
      };
    });

    const result = await fetchEnrichedMediaDetails({
      title: 'Elden Ring',
      externalId: '326292',
      provider: 'rawg',
      coverUrl: 'https://cdn.akamai.steamstatic.com/steam/apps/1245620/library_600x900.jpg',
      meta: { rawgId: 326292, steamAppId: '1245620' },
    });

    expect(result.source).toBe('api');
    expect(result.title).toBe('Elden Ring');
    expect(result.synopsis).toBe(
      'Un RPG de fantasía oscura creado por FromSoftware para explorar las Tierras Intermedias.'
    );
    expect(result.platforms).toEqual(['PC', 'PlayStation 5']);
    expect(result.genres).toEqual(['Action', 'RPG']);
    expect(result.creatorOrStudio).toBe('FromSoftware');
    expect(result.metacriticScore).toBe(96);
    expect(result.averageRating).toBe(4.5);
    expect(result.ratingSource).toBe('RAWG');
    expect(result.posterUrl).toBe(
      'https://cdn.akamai.steamstatic.com/steam/apps/1245620/library_600x900.jpg'
    );
  });

  it('falls back to TMDB en-US overview and translates to Spanish when es-ES overview is empty', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/translate')) {
        return {
          ok: true,
          json: async () => ({
            translatedText: 'Una historia sobre un mundo dividido por la guerra.',
          }),
        };
      }
      if (url.includes('/3/movie/101/watch/providers')) {
        return { ok: true, json: async () => ({ results: {} }) };
      }
      if (url.includes('language=en-US')) {
        return {
          ok: true,
          json: async () => ({
            id: 101,
            overview: 'A story about a world divided by war and hope.',
            tagline: 'Hope never dies.',
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          id: 101,
          title: 'Película Indie',
          overview: '',
          tagline: '',
          vote_average: 7.6,
        }),
      };
    });

    const result = await fetchEnrichedMediaDetails({
      title: 'Película Indie',
      provider: 'tmdb',
      meta: { tmdbId: 101, mediaType: 'movie' },
    });

    expect(result.synopsis).toBe(
      'Una historia sobre un mundo dividido por la guerra.'
    );
    expect(result.ratingSource).toBe('TMDB');
    expect(result.averageRating).toBe(7.6);
  });

  it('returns safe fallback details for manual items or when external APIs fail', async () => {
    const manualDetails = await fetchEnrichedMediaDetails({
      title: 'Figura Artesanal Goku',
      provider: 'manual',
      releaseYear: 2024,
      coverUrl: 'https://example.com/goku.jpg',
      meta: {},
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(manualDetails.source).toBe('fallback');
    expect(manualDetails.title).toBe('Figura Artesanal Goku');
    expect(manualDetails.releaseYear).toBe(2024);
    expect(manualDetails.posterUrl).toBe('https://example.com/goku.jpg');

    fetchMock.mockRejectedValue(new Error('Network down'));
    const failedApiDetails = await fetchEnrichedMediaDetails({
      title: 'Juego Sin Conexión',
      provider: 'rawg',
      coverUrl: 'https://example.com/game.jpg',
      meta: { rawgId: 999999, platforms: 'PC, Switch' },
    });

    expect(failedApiDetails.source).toBe('fallback');
    expect(failedApiDetails.title).toBe('Juego Sin Conexión');
    expect(failedApiDetails.platforms).toEqual(['PC', 'Switch']);
  });
});
