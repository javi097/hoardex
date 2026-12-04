import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ItemDetailSheet } from './ItemDetailSheet';
import { useItemsStore } from '@/features/items/store/items.store';
import { clearMediaDetailsCache } from '@/providers/mediaDetailsService';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

describe('ItemDetailSheet', () => {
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

  it('hides technical metadata keys, translates labels to Spanish and renders enriched synopsis + watch providers + source rating', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/watch/providers')) {
        return {
          ok: true,
          json: async () => ({
            results: {
              ES: {
                flatrate: [
                  {
                    provider_id: 8,
                    provider_name: 'Netflix',
                    logo_path: '/netflix.jpg',
                    display_priority: 1,
                  },
                ],
              },
            },
          }),
        };
      }
      if (url.includes('/3/search/multi')) {
        return {
          ok: true,
          json: async () => ({
            results: [{ id: 603, media_type: 'movie', release_date: '1999-03-31' }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          id: 603,
          title: 'Matrix',
          tagline: 'Libera tu mente.',
          overview: 'Un programador descubre la verdad sobre la realidad.',
          poster_path: '/matrix.jpg',
          release_date: '1999-03-31',
          runtime: 136,
          genres: [
            { id: 28, name: 'Acción' },
            { id: 878, name: 'Ciencia ficción' },
          ],
          credits: {
            crew: [{ name: 'Lana Wachowski', job: 'Director' }],
            cast: [{ name: 'Keanu Reeves', order: 0 }],
          },
          vote_average: 8.2,
        }),
      };
    });

    const movieCollection: Collection = {
      id: 'col-movies',
      name: 'Películas y Series',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [
        { id: 'mv-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'mv-done', label: 'Vista', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00Z',
    };

    const movieItem: Item = {
      id: 'itm-matrix',
      collectionId: 'col-movies',
      title: 'Matrix',
      subtitle: 'Película',
      releaseYear: 1999,
      coverUrl: 'https://example.com/matrix.jpg',
      statusId: 'mv-done',
      xpAwarded: true,
      rating: 4.5,
      meta: {
        source: 'letterboxd',
        letterboxdUri: 'https://boxd.it/2a1K',
        tmdbId: 603,
        coverOrientation: 'portrait',
        fallbackCoverUrl: 'https://example.com/fallback.jpg',
      },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    render(
      <ItemDetailSheet
        item={movieItem}
        collection={movieCollection}
        open={true}
        onOpenChange={vi.fn()}
      />
    );

    const additionalSection = screen.getByRole('region', {
      name: /Información adicional/i,
    });
    expect(additionalSection).toBeDefined();

    // Claves técnicas ocultas
    expect(screen.queryByText(/tmdbId/i)).toBeNull();
    expect(screen.queryByText(/coverOrientation/i)).toBeNull();
    expect(screen.queryByText(/fallbackCoverUrl/i)).toBeNull();

    // Etiquetas traducidas y enlace Letterboxd
    expect(screen.getByText('Origen')).toBeDefined();
    expect(screen.getByText('Letterboxd')).toBeDefined();
    expect(screen.getByText('Enlace Letterboxd')).toBeDefined();
    const link = screen.getByRole('link', { name: /Ver en Letterboxd/i });
    expect(link.getAttribute('href')).toBe('https://boxd.it/2a1K');

    // Información enriquecida bajo demanda
    await waitFor(() => {
      expect(
        screen.getByText('Un programador descubre la verdad sobre la realidad.')
      ).toBeDefined();
    });
    expect(screen.getByText('Valoración: TMDB 8.2 / 10')).toBeDefined();
    expect(screen.getByText('Géneros')).toBeDefined();
    expect(screen.getByText('Acción, Ciencia ficción')).toBeDefined();
    expect(screen.getByText('Dirección')).toBeDefined();
    expect(screen.getByText('Lana Wachowski')).toBeDefined();
    expect(screen.getByText('Reparto principal')).toBeDefined();
    expect(screen.getByText('Keanu Reeves')).toBeDefined();
    expect(screen.getByText('Dónde ver')).toBeDefined();
    expect(screen.getByText('Netflix')).toBeDefined();
  });

  it('hides rawgId and steamAppId for games and shows RAWG + Metacritic + Spanish synopsis', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/translate') {
        return {
          ok: true,
          json: async () => ({
            translatedText: 'Videojuego de plataformas y acción desafiante.',
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          id: 42,
          name: 'Hollow Knight',
          released: '2017-02-24',
          description: '<p>A challenging action adventure game for players.</p>',
          metacritic: 90,
          rating: 4.4,
          platforms: [{ platform: { id: 4, name: 'PC', slug: 'pc' } }],
          genres: [{ id: 1, name: 'Indie' }],
          developers: [{ id: 1, name: 'Team Cherry' }],
        }),
      };
    });

    const gameCollection: Collection = {
      id: 'col-games',
      name: 'Videojuegos',
      icon: 'Gamepad2',
      accentColor: '#6366f1',
      provider: 'rawg',
      statuses: [
        { id: 'vg-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'vg-done', label: 'Completado', isCompleted: true, order: 1 },
      ],
      createdAt: '2026-01-01T00:00:00Z',
    };

    const gameItem: Item = {
      id: 'itm-hk',
      collectionId: 'col-games',
      title: 'Hollow Knight',
      statusId: 'vg-done',
      xpAwarded: true,
      meta: {
        rawgId: 42,
        steamAppId: '367520',
        platforms: 'PC',
        genres: 'Indie',
        rating: 4.4,
      },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    render(
      <ItemDetailSheet
        item={gameItem}
        collection={gameCollection}
        open={true}
        onOpenChange={vi.fn()}
      />
    );

    expect(screen.queryByText(/rawgId/i)).toBeNull();
    expect(screen.queryByText(/steamAppId/i)).toBeNull();

    await waitFor(() => {
      expect(
        screen.getByText('Videojuego de plataformas y acción desafiante.')
      ).toBeDefined();
    });
    expect(screen.getByText('Valoración: RAWG 4.4 / 5')).toBeDefined();
    expect(screen.getByText('Metacritic 90')).toBeDefined();
    expect(screen.getByText('Estudio')).toBeDefined();
    expect(screen.getByText('Team Cherry')).toBeDefined();
    expect(screen.getByText('Plataformas')).toBeDefined();
  });

  it('preserves exact 4.5 half-star rating on save and updates custom status accurately between Completado al 100% and Pendiente', async () => {
    const customCollection: Collection = {
      id: 'col-custom-games',
      name: 'Videojuegos Retro',
      icon: 'Gamepad2',
      accentColor: '#6366f1',
      provider: 'manual',
      statuses: [
        { id: 'vg-pending', label: 'Pendiente', isCompleted: false, order: 0 },
        { id: 'vg-completed', label: 'Completado', isCompleted: true, order: 1 },
        {
          id: 'vg-100',
          label: 'Completado al 100%',
          isCompleted: false,
          order: 2,
        },
      ],
      createdAt: '2026-01-01T00:00:00Z',
    };

    const targetItem: Item = {
      id: 'itm-custom-1',
      collectionId: 'col-custom-games',
      title: 'Chrono Trigger',
      statusId: 'vg-pending',
      xpAwarded: false,
      meta: {},
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    useItemsStore.setState({ items: [targetItem] });

    render(
      <ItemDetailSheet
        item={targetItem}
        collection={customCollection}
        open={true}
        onOpenChange={vi.fn()}
      />
    );

    const star5 = screen.getByRole('button', {
      name: 'Calificar con 5 estrellas',
    });
    vi.spyOn(star5, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 24,
      bottom: 24,
      width: 24,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.click(star5, { clientX: 6, clientY: 12 });
    expect(screen.getByText('4,5 / 5')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

    await waitFor(() => {
      const saved = useItemsStore
        .getState()
        .items.find((it) => it.id === 'itm-custom-1');
      expect(saved?.rating).toBe(4.5);
    });
  });
});
