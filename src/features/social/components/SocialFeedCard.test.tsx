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
});
