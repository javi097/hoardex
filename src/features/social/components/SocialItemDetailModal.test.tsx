import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SocialItemDetailModal } from './SocialItemDetailModal';
import { clearMediaDetailsCache } from '@/providers/mediaDetailsService';

describe('SocialItemDetailModal', () => {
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

  it('initializes cover immediately with target.coverUrl (eager/sync) without blank skeleton and shows TMDB rich fields + source', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/watch/providers')) {
        return {
          ok: true,
          json: async () => ({
            results: {
              ES: {
                flatrate: [
                  {
                    provider_id: 337,
                    provider_name: 'Disney Plus',
                    logo_path: '/disney.jpg',
                    display_priority: 1,
                  },
                ],
              },
            },
          }),
        };
      }

      return {
        ok: true,
        json: async () => ({
          id: 155,
          title: 'El caballero oscuro',
          original_title: 'The Dark Knight',
          tagline: '¿Por qué tan serio?',
          overview: 'Batman eleva la apuesta en su lucha contra el crimen.',
          poster_path: '/better-poster.jpg',
          release_date: '2008-07-18',
          runtime: 152,
          genres: [{ id: 28, name: 'Acción' }],
          credits: {
            crew: [{ name: 'Christopher Nolan', job: 'Director' }],
            cast: [
              { name: 'Christian Bale', order: 0 },
              { name: 'Heath Ledger', order: 1 },
            ],
          },
          vote_average: 8.5,
        }),
      };
    });

    render(
      <MemoryRouter>
        <SocialItemDetailModal
          open={true}
          onOpenChange={vi.fn()}
          target={{
            id: 'itm-dark',
            title: 'El caballero oscuro',
            coverUrl: 'https://example.com/instant-cover.jpg',
            provider: 'tmdb',
            collectionName: 'Películas y Series',
            collectionIcon: 'Film',
            collectionAccentColor: '#ec4899',
            externalId: 'tmdb:movie:155',
            meta: { tmdbId: 155, mediaType: 'movie' },
            rating: 4.5,
            notes: 'Obra cumbre.',
            ownerName: 'Alex',
            ownerUsername: 'alex',
          }}
        />
      </MemoryRouter>
    );

    // Portada inicializada de inmediato con loading="eager", decoding="sync" y sin skeleton gris
    const coverImg = screen.getByRole('img', { name: 'El caballero oscuro' });
    expect(coverImg.getAttribute('src')).toBe(
      'https://example.com/instant-cover.jpg'
    );
    expect(coverImg.getAttribute('loading')).toBe('eager');
    expect(coverImg.getAttribute('decoding')).toBe('sync');
    expect(screen.queryByTestId('cover-skeleton')).toBeNull();

    // Estrellas alineadas con media estrella (4.5)
    expect(
      screen.getByRole('img', { name: 'Valoración: 4.5 de 5 estrellas' })
    ).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('¿Por qué tan serio?')).toBeDefined();
    });
    expect(screen.getByText('Christopher Nolan')).toBeDefined();
    expect(screen.getByText('Christian Bale, Heath Ledger')).toBeDefined();
    expect(screen.getByText('TMDB 8.5 / 10')).toBeDefined();
    expect(screen.getByText('Disney Plus')).toBeDefined();
  });

  it('displays RAWG source label alongside Metacritic score for video games', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: 22511,
        name: 'The Legend of Zelda: Breath of the Wild',
        released: '2017-03-03',
        background_image: 'https://media.rawg.io/zelda.jpg',
        description: '<p>Una aventura épica en Hyrule con mundo abierto.</p>',
        metacritic: 97,
        rating: 4.4,
        platforms: [
          { platform: { id: 7, name: 'Nintendo Switch', slug: 'nintendo-switch' } },
        ],
        genres: [{ id: 3, name: 'Adventure' }],
        developers: [{ id: 1, name: 'Nintendo' }],
      }),
    });

    render(
      <MemoryRouter>
        <SocialItemDetailModal
          open={true}
          onOpenChange={vi.fn()}
          target={{
            id: 'itm-botw',
            title: 'The Legend of Zelda: Breath of the Wild',
            coverUrl: 'https://media.rawg.io/zelda.jpg',
            provider: 'rawg',
            collectionName: 'Videojuegos',
            collectionIcon: 'Gamepad2',
            externalId: '22511',
            meta: { rawgId: 22511 },
            ownerName: 'Alex',
            ownerUsername: 'alex',
          }}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('RAWG 4.4 / 5')).toBeDefined();
    });
    expect(screen.getByText('Metacritic 97')).toBeDefined();
    expect(screen.getByText('Nintendo Switch')).toBeDefined();
  });
});
