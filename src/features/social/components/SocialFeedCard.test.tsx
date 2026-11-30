import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SocialFeedCard } from './SocialFeedCard';
import type { SocialFeedEvent } from '@/interfaces/social.interface';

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
});
