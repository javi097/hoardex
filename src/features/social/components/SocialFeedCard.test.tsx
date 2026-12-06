import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SocialFeedCard } from './SocialFeedCard';
import type {
  FeedEventInteractions,
  SocialFeedEvent,
} from '@/interfaces/social.interface';

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('SocialFeedCard', () => {
  const author = {
    id: 'usr-alex',
    username: 'alex',
    displayName: 'Alex Gamer',
    avatarUrl: null,
    bio: null,
  };

  it('renders completed item card with collection, star rating, notes and profile links', () => {
    const completedEvent: SocialFeedEvent = {
      id: 'item_completed:itm-1',
      type: 'item_completed',
      timestamp: '2026-06-05T14:00:00Z',
      author,
      collection: {
        id: 'col-1',
        name: 'Videojuegos RPG',
        icon: 'Gamepad2',
        accentColor: '#6366f1',
      },
      item: {
        id: 'itm-1',
        title: 'Chrono Trigger',
        coverUrl: 'https://example.com/chrono.jpg',
        rating: 5,
        notes: 'Obra maestra inolvidable.',
      },
    };

    renderWithRouter(<SocialFeedCard event={completedEvent} />);

    expect(screen.getByText('Alex Gamer')).toBeDefined();
    expect(screen.getByText('@alex')).toBeDefined();
    expect(screen.getByText('completó')).toBeDefined();
    expect(screen.getByText('Videojuegos RPG')).toBeDefined();
    expect(screen.getByText('Chrono Trigger')).toBeDefined();
    expect(screen.getByText(/obra maestra inolvidable/i)).toBeDefined();
    expect(
      screen.getByRole('img', { name: /valoración: 5 de 5 estrellas/i })
    ).toBeDefined();

    const authorLink = screen.getByRole('link', { name: 'Alex Gamer' });
    expect(authorLink.getAttribute('href')).toBe('/u/alex');
  });

  it('renders added item defensively without coverUrl, rating or notes (CL-05)', () => {
    const addedEvent: SocialFeedEvent = {
      id: 'item_added:itm-2',
      type: 'item_added',
      timestamp: '2026-06-04T10:00:00Z',
      author,
      collection: {
        id: 'col-2',
        name: 'Libros',
        icon: 'BookOpen',
        accentColor: '#10b981',
      },
      item: {
        id: 'itm-2',
        title: 'Neuromante',
      },
    };

    renderWithRouter(<SocialFeedCard event={addedEvent} />);

    expect(screen.getByText('añadió')).toBeDefined();
    expect(screen.getByText('Neuromante')).toBeDefined();
    expect(screen.getByTestId('cover-placeholder')).toBeDefined();
  });

  it('renders unlocked achievement card with badge and description', () => {
    const achievementEvent: SocialFeedEvent = {
      id: 'achievement:usr-alex:first_item',
      type: 'achievement_unlocked',
      timestamp: '2026-06-03T09:00:00Z',
      author,
      achievement: {
        id: 'first_item',
        title: 'Primer ejemplar',
        description: 'Añade tu primer ítem a cualquier colección.',
        icon: 'PackagePlus',
        tier: 'gold',
      },
    };

    renderWithRouter(<SocialFeedCard event={achievementEvent} />);

    expect(screen.getByText('desbloqueó el logro')).toBeDefined();
    expect(screen.getByText('Primer ejemplar')).toBeDefined();
    expect(screen.getByText('Oro')).toBeDefined();
    expect(
      screen.getByText('Añade tu primer ítem a cualquier colección.')
    ).toBeDefined();
  });

  it('renders accessible like/comment buttons with counts only when > 0 and triggers onToggleLike', () => {
    const onToggleLike = vi.fn();
    const event: SocialFeedEvent = {
      id: 'item:itm-10',
      type: 'item_added',
      timestamp: '2026-06-05T14:00:00Z',
      author,
      item: { id: 'itm-10', title: 'Elden Ring' },
    };

    const interactions: FeedEventInteractions = {
      likeCount: 3,
      likedByMe: true,
      comments: [],
    };

    renderWithRouter(
      <SocialFeedCard
        event={event}
        interactions={interactions}
        currentUserId="usr-me"
        onToggleLike={onToggleLike}
      />
    );

    const likeBtn = screen.getByRole('button', { name: /quitar me gusta/i });
    expect(likeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('3')).toBeDefined();

    const commentBtn = screen.getByRole('button', { name: /comentar/i });
    expect(commentBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('region', { name: /comentarios/i })).toBeNull();

    fireEvent.click(likeBtn);
    expect(onToggleLike).toHaveBeenCalledWith('item:itm-10', 'usr-alex');
  });

  it('keeps comments collapsed by default, toggles thread, submits with Enter or Publish and deletes own comments directly', async () => {
    const onAddComment = vi.fn().mockResolvedValue(true);
    const onDeleteComment = vi.fn().mockResolvedValue(true);

    const event: SocialFeedEvent = {
      id: 'item:itm-20',
      type: 'item_completed',
      timestamp: '2026-06-05T14:00:00Z',
      author,
      item: { id: 'itm-20', title: 'Celeste' },
    };

    const interactions: FeedEventInteractions = {
      likeCount: 0,
      likedByMe: false,
      comments: [
        {
          id: 'c-other',
          targetEventId: 'item:itm-20',
          targetOwnerId: 'usr-alex',
          userId: 'usr-alex',
          content: '¡Menuda joya!',
          createdAt: '2026-06-05T15:00:00Z',
          author,
        },
        {
          id: 'c-mine',
          targetEventId: 'item:itm-20',
          targetOwnerId: 'usr-alex',
          userId: 'usr-me',
          content: 'De mis favoritos',
          createdAt: '2026-06-05T16:00:00Z',
          author: {
            id: 'usr-me',
            username: 'javi',
            displayName: 'Javi',
            avatarUrl: null,
            bio: null,
          },
        },
      ],
    };

    renderWithRouter(
      <SocialFeedCard
        event={event}
        interactions={interactions}
        currentUserId="usr-me"
        onAddComment={onAddComment}
        onDeleteComment={onDeleteComment}
      />
    );

    const commentBtn = screen.getByRole('button', { name: /comentar \(2\)/i });
    expect(commentBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('¡Menuda joya!')).toBeNull();

    // Desplegar comentarios
    fireEvent.click(commentBtn);
    expect(commentBtn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('¡Menuda joya!')).toBeDefined();
    expect(screen.getByText('De mis favoritos')).toBeDefined();
    expect(screen.getByRole('link', { name: '@javi' }).getAttribute('href')).toBe(
      '/u/javi'
    );

    // Solo el comentario propio muestra el botón de eliminar
    const deleteButtons = screen.getAllByRole('button', {
      name: 'Eliminar comentario',
    });
    expect(deleteButtons).toHaveLength(1);
    fireEvent.click(deleteButtons[0]);
    expect(onDeleteComment).toHaveBeenCalledWith('item:itm-20', 'c-mine');

    // Validación de formulario vacío y > 280 chars
    const input = screen.getByLabelText('Escribe un comentario');
    const submitBtn = screen.getByRole('button', { name: 'Publicar' });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('0/280')).toBeDefined();

    fireEvent.change(input, { target: { value: 'a'.repeat(281) } });
    expect(screen.getByText('281/280')).toBeDefined();
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    // Envío válido con Enter (sin Shift)
    fireEvent.change(input, { target: { value: '  Gran reseña  ' } });
    expect(screen.getByText('11/280')).toBeDefined();
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });
    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(
        'item:itm-20',
        'usr-alex',
        'Gran reseña'
      );
    });
    await waitFor(() => {
      expect((input as HTMLTextAreaElement).value).toBe('');
    });
  });

  it('opens comments automatically and highlights card when defaultCommentsOpen and isHighlighted are true', () => {
    const event: SocialFeedEvent = {
      id: 'item_completed:itm-30',
      type: 'item_completed',
      timestamp: '2026-06-05T14:00:00Z',
      author,
      item: { id: 'itm-30', title: 'Sekiro' },
    };

    const interactions: FeedEventInteractions = {
      likeCount: 1,
      likedByMe: false,
      comments: [
        {
          id: 'c-auto',
          targetEventId: 'item_completed:itm-30',
          targetOwnerId: 'usr-alex',
          userId: 'usr-alex',
          content: '¡Juegazo!',
          createdAt: '2026-06-05T15:00:00Z',
          author,
        },
      ],
    };

    const { container, rerender } = renderWithRouter(
      <SocialFeedCard
        event={event}
        interactions={interactions}
        defaultCommentsOpen
        isHighlighted
      />
    );

    const article = container.querySelector('#event-item_completed\\:itm-30');
    expect(article).not.toBeNull();
    expect(article?.className).toContain('ring-2');

    const commentBtn = screen.getByRole('button', { name: /comentar \(1\)/i });
    expect(commentBtn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('¡Juegazo!')).toBeDefined();

    // Cuando isHighlighted pasa a false, se cierra automáticamente el hilo
    rerender(
      <MemoryRouter>
        <SocialFeedCard
          event={event}
          interactions={interactions}
          defaultCommentsOpen={false}
          isHighlighted={false}
        />
      </MemoryRouter>
    );

    expect(commentBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('¡Juegazo!')).toBeNull();
  });

  it('keeps compact lateral layout for landscape (w-28 aspect-video contain-blur) and portrait covers without <p> nesting errors', () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const gameEvent: SocialFeedEvent = {
      id: 'item_completed:game-wide',
      type: 'item_completed',
      timestamp: '2026-06-05T14:00:00Z',
      author: {
        ...author,
        equippedFrameId: 'frame_cyber',
        equippedTitleId: 'title_expert_curator',
      },
      collection: {
        id: 'col-games',
        name: 'Videojuegos',
        icon: 'Gamepad2',
        accentColor: '#6366f1',
      },
      item: {
        id: 'game-wide',
        title: 'Forza Horizon 5',
        coverUrl: 'https://media.rawg.io/media/games/fh5-wide.jpg',
        rating: 4.5,
      },
    };

    const { container } = renderWithRouter(<SocialFeedCard event={gameEvent} />);

    // Sin <p> anidando <div> (Badge del título equipado en cabecera)
    expect(container.querySelector('header p div')).toBeNull();
    expect(screen.getByText('Curador Experto')).toBeDefined();

    // Al cargar imagen horizontal 16:9 (1600x900), mantiene disposición lateral compacta (w-28 / aspect-video)
    const img = screen.getByRole('img', { name: 'Forza Horizon 5' });
    Object.defineProperty(img, 'naturalWidth', { value: 1600, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    fireEvent.load(img);

    const layout = container.querySelector('[data-feed-layout="compact"]');
    expect(layout).not.toBeNull();
    expect(layout?.className).toContain('items-start');
    expect(layout?.className).not.toContain('flex-col');

    const landscapeWrapper = container.querySelector(
      '[data-cover-orientation="landscape"]'
    );
    expect(landscapeWrapper).not.toBeNull();
    expect(landscapeWrapper?.className).toContain('aspect-video');
    expect(landscapeWrapper?.parentElement?.className).toContain('w-28');
    expect(landscapeWrapper?.parentElement?.className).toContain('self-start');
    expect(
      container.querySelector('[data-fit-mode="contain-blur"]')
    ).not.toBeNull();

    // Pastilla de categoría debajo de la portada en móvil (sm:hidden, w-max max-w-none) y en la derecha en >= sm cuando hay valoración/comentario
    const collectionPills = screen.getAllByText('Videojuegos');
    expect(
      collectionPills.some(
        (el) =>
          el.parentElement?.className.includes('sm:hidden') &&
          el.parentElement?.className.includes('w-max') &&
          el.parentElement?.className.includes('max-w-none')
      )
    ).toBe(true);
    expect(
      collectionPills.some((el) =>
        el.parentElement?.className.includes('hidden sm:inline-flex')
      )
    ).toBe(true);

    // Portada landscape SIN valoración ni comentario: pastilla a la derecha junto al título (sin sm:hidden abajo)
    const plainGameEvent: SocialFeedEvent = {
      ...gameEvent,
      id: 'item_added:game-plain',
      type: 'item_added',
      item: {
        id: 'game-plain',
        title: 'Hollow Knight',
        coverUrl: 'https://media.rawg.io/media/games/hk-wide.jpg',
      },
    };
    renderWithRouter(<SocialFeedCard event={plainGameEvent} />);
    const plainImg = screen.getByRole('img', { name: 'Hollow Knight' });
    Object.defineProperty(plainImg, 'naturalWidth', {
      value: 1600,
      configurable: true,
    });
    Object.defineProperty(plainImg, 'naturalHeight', {
      value: 900,
      configurable: true,
    });
    fireEvent.load(plainImg);

    const plainTitle = screen.getByText('Hollow Knight');
    const rightColumnPill = plainTitle.closest('.min-w-0')?.querySelector('div');
    expect(rightColumnPill?.textContent).toContain('Videojuegos');
    expect(rightColumnPill?.className).toContain('inline-flex');
    expect(rightColumnPill?.className).not.toContain('hidden sm:inline-flex');

    // Comprobar también portada vertical (600x900) manteniendo diseño lateral compacto
    const verticalEvent: SocialFeedEvent = {
      ...gameEvent,
      id: 'item_completed:movie-vert',
      item: {
        id: 'movie-vert',
        title: 'Dune',
        coverUrl: 'https://image.tmdb.org/t/p/w500/dune.jpg',
      },
    };

    const { container: vertContainer } = renderWithRouter(
      <SocialFeedCard event={verticalEvent} />
    );
    const vertImg = screen.getByRole('img', { name: 'Dune' });
    Object.defineProperty(vertImg, 'naturalWidth', { value: 600, configurable: true });
    Object.defineProperty(vertImg, 'naturalHeight', { value: 900, configurable: true });
    fireEvent.load(vertImg);

    expect(
      vertContainer.querySelector('[data-feed-layout="compact"]')
    ).not.toBeNull();
    expect(consoleErrorSpy).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it('opens enriched detail modal when clicking cover or title and saves item into Guardados subcollection', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 550,
        title: 'El club de la lucha',
        original_title: 'Fight Club',
        overview: 'Un empleado de oficina insomne forma un club clandestino.',
        release_date: '1999-10-15',
        runtime: 139,
        genres: [{ id: 18, name: 'Drama' }],
        vote_average: 8.4,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');

    const { useItemsStore } = await import('@/features/items/store/items.store');
    const { useSavedItemsStore } = await import('@/stores/savedItems.store');
    const { clearMediaDetailsCache } = await import(
      '@/providers/mediaDetailsService'
    );

    clearMediaDetailsCache();
    useItemsStore.setState({ items: [] });
    useSavedItemsStore.getState().clearSavedItems();

    const movieEvent: SocialFeedEvent = {
      id: 'item_completed:mv-1',
      type: 'item_completed',
      timestamp: '2026-06-05T14:00:00Z',
      author,
      collection: {
        id: 'col-friend-movies',
        name: 'Cine',
        icon: 'Film',
        accentColor: '#ec4899',
        provider: 'tmdb',
      },
      item: {
        id: 'mv-1',
        externalId: 'tmdb:movie:550',
        title: 'El club de la lucha',
        coverUrl: 'https://image.tmdb.org/t/p/w500/fc.jpg',
        rating: 4.5,
        notes: 'Final inolvidable.',
        meta: { tmdbId: 550, mediaType: 'movie' },
      },
    };

    renderWithRouter(<SocialFeedCard event={movieEvent} />);

    // Pulsar sobre el título abre el modal
    const titleBtn = screen.getByRole('button', {
      name: /Abrir ficha de El club de la lucha/i,
    });
    fireEvent.click(titleBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeDefined();

    await waitFor(() => {
      expect(
        screen.getByText(/Un empleado de oficina insomne forma un club clandestino/i)
      ).toBeDefined();
    });
    expect(screen.getByText('Título original: Fight Club')).toBeDefined();
    expect(screen.getByText('139 min')).toBeDefined();

    // Guardar en Guardados -> clasificado automáticamente en Películas y Series
    const saveBtn = screen.getByRole('button', {
      name: /Guardar en Guardados/i,
    });
    fireEvent.click(saveBtn);

    expect(useSavedItemsStore.getState().savedItems).toHaveLength(1);
    expect(useSavedItemsStore.getState().savedItems[0].subcollection).toBe(
      'Películas y Series'
    );
    expect(
      screen.getByRole('button', { name: /Ver en Guardados/i })
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: /Quitar de Guardados/i })
    ).toBeDefined();

    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    useItemsStore.setState({ items: [] });
    useSavedItemsStore.getState().clearSavedItems();
  });

  it('renders Comunidad badge for community events and stacked Letterboxd batch card with +N-1 badge and modal explorer', async () => {
    const batchEvent: SocialFeedEvent = {
      id: 'letterboxd_batch:comm-1:col-movies::letterboxd',
      type: 'letterboxd_batch',
      timestamp: '2026-06-15T12:00:00Z',
      audience: 'community',
      author: {
        id: 'comm-1',
        username: 'cine_fan',
        displayName: 'Carlos Cine',
        avatarUrl: null,
        bio: null,
      },
      collection: {
        id: 'col-movies',
        name: 'Películas',
        icon: 'Film',
        accentColor: '#ec4899',
        provider: 'tmdb',
      },
      batch: {
        totalCount: 4,
        items: [
          {
            id: 'mv-1',
            title: 'Anora',
            releaseYear: 2024,
            coverUrl: 'https://image.tmdb.org/t/p/w500/anora.jpg',
            statusLabel: 'Completado',
            timestamp: '2026-06-15T12:00:00Z',
          },
          {
            id: 'mv-2',
            title: 'The Substance',
            releaseYear: 2024,
            coverUrl: 'https://image.tmdb.org/t/p/w500/substance.jpg',
            statusLabel: 'Completado',
            timestamp: '2026-06-14T12:00:00Z',
          },
          {
            id: 'mv-3',
            title: 'Conclave',
            releaseYear: 2024,
            coverUrl: 'https://image.tmdb.org/t/p/w500/conclave.jpg',
            statusLabel: 'Completado',
            timestamp: '2026-06-13T12:00:00Z',
          },
          {
            id: 'mv-4',
            title: 'Parasite',
            releaseYear: 2019,
            coverUrl: 'https://image.tmdb.org/t/p/w500/parasite.jpg',
            statusLabel: 'Completado',
            timestamp: '2025-11-10T12:00:00Z',
          },
        ],
      },
    };

    renderWithRouter(<SocialFeedCard event={batchEvent} />);

    expect(screen.getByText('Comunidad')).toBeDefined();
    expect(
      screen.getByText('importó 4 películas desde Letterboxd')
    ).toBeDefined();
    expect(screen.getByTestId('letterboxd-batch-badge').textContent).toBe('+3');

    fireEvent.click(screen.getByTestId('letterboxd-batch-card-trigger'));

    const batchDialog = await screen.findByRole('dialog');
    expect(batchDialog.textContent).toContain('Importación de Letterboxd (4)');
    expect(batchDialog.textContent).toContain('Parasite (2019)');

    fireEvent.click(screen.getByRole('button', { name: /Parasite/i }));

    await waitFor(() => {
      const detailDialog = screen.getByRole('dialog');
      expect(detailDialog.textContent).toContain('Parasite');
      expect(
        screen.getByRole('button', { name: /Guardar en Guardados/i })
      ).toBeDefined();
    });
  });

  it('fetches full TMDB Spanish enrichment when opening a Letterboxd batch movie even if collection provider is manual', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/search/multi')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            results: [
              {
                id: 496243,
                media_type: 'movie',
                title: 'Parásitos',
                release_date: '2019-05-30',
              },
            ],
          }),
        });
      }
      if (url.includes('/watch/providers')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            results: {
              ES: {
                flatrate: [{ provider_id: 8, provider_name: 'Netflix' }],
              },
            },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          id: 496243,
          title: 'Parásitos',
          original_title: 'Gisaengchung',
          tagline: 'Actúa como si pertenecieras aquí.',
          overview: 'Una familia humilde se infiltra poco a poco en una casa rica.',
          release_date: '2019-05-30',
          runtime: 132,
          genres: [{ id: 53, name: 'Suspense' }],
          vote_average: 8.5,
          credits: {
            crew: [{ job: 'Director', name: 'Bong Joon-ho' }],
            cast: [{ name: 'Song Kang-ho', order: 0 }],
          },
        }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');

    const { clearMediaDetailsCache } = await import(
      '@/providers/mediaDetailsService'
    );
    clearMediaDetailsCache();

    const batchManualCollectionEvent: SocialFeedEvent = {
      id: 'letterboxd_batch:friend-1:col-manual::letterboxd',
      type: 'letterboxd_batch',
      timestamp: '2026-06-15T12:00:00Z',
      author,
      collection: {
        id: 'col-manual',
        name: 'Mis favoritas',
        icon: 'Heart',
        accentColor: '#ec4899',
        provider: 'manual',
      },
      batch: {
        totalCount: 3,
        items: [
          {
            id: 'lb-1',
            title: 'Parasite',
            releaseYear: 2019,
            meta: { source: 'letterboxd' },
            statusLabel: 'Completado',
            timestamp: '2026-06-15T12:00:00Z',
          },
          {
            id: 'lb-2',
            title: 'Anora',
            releaseYear: 2024,
            meta: { source: 'letterboxd' },
            statusLabel: 'Completado',
            timestamp: '2026-06-14T12:00:00Z',
          },
          {
            id: 'lb-3',
            title: 'Arrival',
            releaseYear: 2016,
            meta: { source: 'letterboxd' },
            statusLabel: 'Completado',
            timestamp: '2026-06-13T12:00:00Z',
          },
        ],
      },
    };

    renderWithRouter(<SocialFeedCard event={batchManualCollectionEvent} />);

    fireEvent.click(screen.getByTestId('letterboxd-batch-card-trigger'));
    await screen.findByRole('dialog');

    fireEvent.click(screen.getByRole('button', { name: /Parasite/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Una familia humilde se infiltra poco a poco/i)
      ).toBeDefined();
    });

    expect(screen.getByText('Título original: Gisaengchung')).toBeDefined();
    expect(screen.getByText('Bong Joon-ho')).toBeDefined();
    expect(screen.getByText('Song Kang-ho')).toBeDefined();
    expect(screen.getByText('Netflix')).toBeDefined();
    expect(screen.getByText('132 min')).toBeDefined();

    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('enables interactive Me gusta and Comentar buttons on community discovery cards alongside profile link', async () => {
    const onToggleLike = vi.fn();
    const onAddComment = vi.fn().mockResolvedValue(true);

    const communityEvent: SocialFeedEvent = {
      id: 'item_completed:comm-game-1',
      type: 'item_completed',
      timestamp: '2026-06-15T12:00:00Z',
      audience: 'community',
      author: {
        id: 'comm-user-99',
        username: 'marta_games',
        displayName: 'Marta',
        avatarUrl: null,
        bio: null,
      },
      collection: {
        id: 'col-comm-games',
        name: 'Videojuegos',
        icon: 'Gamepad2',
        accentColor: '#6366f1',
        provider: 'rawg',
      },
      item: {
        id: 'comm-game-1',
        title: 'Balatro',
        rating: 4.5,
      },
    };

    renderWithRouter(
      <SocialFeedCard
        event={communityEvent}
        interactions={{ likeCount: 1, likedByMe: false, comments: [] }}
        currentUserId="usr-me"
        onToggleLike={onToggleLike}
        onAddComment={onAddComment}
      />
    );

    const profileLink = screen.getByRole('link', {
      name: /Ver perfil completo/i,
    });
    expect(profileLink.getAttribute('href')).toBe('/u/marta_games');

    const likeBtn = screen.getByRole('button', { name: /Me gusta \(1\)/i });
    fireEvent.click(likeBtn);
    expect(onToggleLike).toHaveBeenCalledWith(
      'item_completed:comm-game-1',
      'comm-user-99'
    );

    const commentBtn = screen.getByRole('button', { name: /Comentar/i });
    fireEvent.click(commentBtn);

    const commentInput = screen.getByLabelText('Escribe un comentario');
    fireEvent.change(commentInput, {
      target: { value: '¡Vicio puro Balatro!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));

    await waitFor(() => {
      expect(onAddComment).toHaveBeenCalledWith(
        'item_completed:comm-game-1',
        'comm-user-99',
        '¡Vicio puro Balatro!'
      );
    });
  });

  it('renders a stacked goodreads_batch card and opens the full imported books modal', async () => {
    const goodreadsBatchEvent: SocialFeedEvent = {
      id: 'goodreads_batch:usr-1:col-books',
      type: 'goodreads_batch',
      timestamp: '2026-12-06T18:00:00Z',
      author,
      collection: {
        id: 'col-books',
        name: 'Mis Lecturas',
        icon: 'BookOpen',
        accentColor: '#10b981',
        provider: 'openLibrary',
      },
      batch: {
        totalCount: 2,
        items: [
          {
            id: 'book-1',
            title: 'Alchemised',
            releaseYear: 2025,
            rating: 5,
            notes: 'Imprescindible.',
            meta: { source: 'goodreads', importSource: 'goodreads' },
            statusLabel: 'Completado',
            timestamp: '2026-12-06T18:00:00Z',
          },
          {
            id: 'book-2',
            title: 'El Imperio Final',
            releaseYear: 2006,
            meta: { source: 'goodreads', importSource: 'goodreads' },
            statusLabel: 'Añadido',
            timestamp: '2026-12-05T12:00:00Z',
          },
        ],
      },
    };

    renderWithRouter(<SocialFeedCard event={goodreadsBatchEvent} />);

    expect(
      screen.getByText(/importó 2 libros desde Goodreads/i)
    ).toBeDefined();
    const trigger = screen.getByTestId('goodreads-batch-card-trigger');
    expect(trigger).toBeDefined();
    expect(screen.getByTestId('goodreads-batch-badge').textContent).toBe('+1');

    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Importación de Goodreads (2)');
    expect(dialog.textContent).toContain('Alchemised');
    expect(dialog.textContent).toContain('El Imperio Final');
  });
});
