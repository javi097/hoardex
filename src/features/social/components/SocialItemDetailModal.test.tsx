import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { toast } from 'sonner';
import {
  SocialItemDetailModal,
  type SocialItemDetailTarget,
} from './SocialItemDetailModal';
import { clearMediaDetailsCache } from '@/providers/mediaDetailsService';
import { useItemsStore } from '@/features/items/store/items.store';
import { useSavedItemsStore } from '@/stores/savedItems.store';

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {location.pathname}
      {location.search}
    </div>
  );
}

describe('SocialItemDetailModal', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    clearMediaDetailsCache();
    useItemsStore.setState({ items: [] });
    useSavedItemsStore.getState().clearSavedItems();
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

  it('handles Guardar en Guardados with Ver aquí toast action and Ver en Guardados navigating to /saved without deleting, separate Quitar de Guardados, and disabled ✓ Ya en tu colección', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success');
    const toastDismissSpy = vi.spyOn(toast, 'dismiss');
    const onOpenChange = vi.fn();

    const baseTarget = {
      id: 'itm-hades',
      externalId: 'rawg:58751',
      title: 'Hades',
      coverUrl: 'https://example.com/hades.jpg',
      provider: 'rawg' as const,
      collectionName: 'Mis videojuegos de 2025',
      ownerName: 'Alex',
      ownerUsername: 'alex',
    };

    const { rerender } = render(
      <MemoryRouter initialEntries={['/social']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <LocationProbe />
                <SocialItemDetailModal
                  open={true}
                  onOpenChange={onOpenChange}
                  target={baseTarget}
                />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    const saveBtn = screen.getByRole('button', { name: /Guardar en Guardados/i });
    fireEvent.click(saveBtn);

    expect(useSavedItemsStore.getState().savedItems).toHaveLength(1);
    expect(useSavedItemsStore.getState().savedItems[0].subcollection).toBe(
      'Videojuegos'
    );

    expect(toastSuccessSpy).toHaveBeenCalledWith(
      'Guardado en Guardados · Videojuegos',
      expect.objectContaining({
        action: expect.objectContaining({
          label: 'Ver aquí',
          onClick: expect.any(Function),
        }),
      })
    );

    // Pulsar "Ver aquí" en el toast cierra modal y navega sin eliminar el ítem
    const toastOptions = toastSuccessSpy.mock.calls[0]?.[1] as {
      action?: { label: string; onClick: () => void };
    };
    act(() => {
      toastOptions.action?.onClick();
    });

    expect(toastDismissSpy).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(1);
    await waitFor(() => {
      expect(screen.getByTestId('location-probe').textContent).toBe(
        '/saved?tab=Videojuegos'
      );
    });

    // Pulsar "Ver en Guardados" navega a /saved manteniendo el ítem guardado
    const viewSavedBtn = screen.getByRole('button', {
      name: /Ver en Guardados/i,
    });
    act(() => {
      fireEvent.click(viewSavedBtn);
    });
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Solo el botón discreto "Quitar de Guardados" elimina el ítem
    const removeSavedBtn = screen.getByRole('button', {
      name: /Quitar de Guardados/i,
    });
    fireEvent.click(removeSavedBtn);
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(0);

    // Si ya está en una colección principal del usuario
    useItemsStore.setState({
      items: [
        {
          id: 'own-hades',
          collectionId: 'col-own',
          externalId: 'rawg:58751',
          title: 'Hades',
          statusId: 'st-1',
          xpAwarded: true,
          meta: {},
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });

    rerender(
      <MemoryRouter initialEntries={['/social']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <LocationProbe />
                <SocialItemDetailModal
                  open={true}
                  onOpenChange={onOpenChange}
                  target={baseTarget}
                />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    const inColBtn = screen.getByRole('button', {
      name: /✓ Ya en tu colección/i,
    }) as HTMLButtonElement;
    expect(inColBtn.disabled).toBe(true);
  });

  it('triggers fetchEnrichedMediaDetails on first render for Letterboxd items without aborting on parent re-render', async () => {
    const mediaService = await import('@/providers/mediaDetailsService');
    const fetchSpy = vi
      .spyOn(mediaService, 'fetchEnrichedMediaDetails')
      .mockResolvedValue({
        source: 'api',
        provider: 'tmdb',
        title: 'Parásitos',
        originalTitle: 'Gisaengchung',
        synopsis: 'Una familia humilde se infiltra en una casa adinerada.',
        releaseYear: 2019,
        durationOrLength: '132 min',
        averageRating: 8.5,
        ratingScale: 10,
        ratingSource: 'TMDB',
        genres: ['Suspense'],
        platforms: [],
        watchProviders: [{ providerId: 8, providerName: 'Netflix' }],
        cast: ['Song Kang-ho'],
        creatorOrStudio: 'Bong Joon-ho',
        tags: [],
      });

    const letterboxdTarget: SocialItemDetailTarget = {
      id: 'lb-movie-1',
      title: 'Parasite',
      releaseYear: 2019,
      provider: 'tmdb',
      collectionName: 'Películas',
      meta: { source: 'letterboxd' },
      notes: 'Obra maestra.',
      ownerName: 'Alex Gamer',
      ownerUsername: 'alex',
    };

    const { rerender } = render(
      <MemoryRouter>
        <SocialItemDetailModal
          open={true}
          onOpenChange={vi.fn()}
          target={letterboxdTarget}
        />
      </MemoryRouter>
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Parasite',
        releaseYear: 2019,
        meta: { source: 'letterboxd' },
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    // Re-render con una nueva referencia de objeto target idéntica en datos no debe abortar ni relanzar
    rerender(
      <MemoryRouter>
        <SocialItemDetailModal
          open={true}
          onOpenChange={vi.fn()}
          target={{ ...letterboxdTarget, meta: { source: 'letterboxd' } }}
        />
      </MemoryRouter>
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(
        screen.getByText(/Una familia humilde se infiltra en una casa adinerada/i)
      ).toBeDefined();
    });
    expect(screen.getByText('Título original: Gisaengchung')).toBeDefined();
    expect(screen.getByText('Netflix')).toBeDefined();

    fetchSpy.mockRestore();
  });
});
