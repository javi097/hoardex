import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { CollectionCard } from './CollectionCard';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

describe('CollectionCard component', () => {
  const sampleCollection: Collection = {
    id: 'col-1',
    name: 'Juegos de Mesa',
    description: 'Mi estantería de Eurogames',
    icon: 'Dice5',
    accentColor: '#10b981',
    provider: 'bgg',
    statuses: [
      { id: 'st-0', label: 'Pendiente', isCompleted: false, order: 0 },
      { id: 'st-1', label: 'Jugado', isCompleted: true, order: 1 },
    ],
    isPublic: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const sampleItems: Item[] = [
    {
      id: 'itm-1',
      collectionId: 'col-1',
      title: 'Catan',
      statusId: 'st-1',
      xpAwarded: true,
      meta: {},
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];

  it('renders title, description and completion progress', () => {
    render(
      <MemoryRouter>
        <CollectionCard collection={sampleCollection} items={sampleItems} />
      </MemoryRouter>
    );

    expect(screen.getByText('Juegos de Mesa')).toBeDefined();
    expect(screen.getByText('Mi estantería de Eurogames')).toBeDefined();
    expect(screen.getByText('1 / 1')).toBeDefined();
    expect(screen.queryByLabelText('Colección privada')).toBeNull();
  });

  it('renders Lock icon with aria-label when collection is private (isPublic === false)', () => {
    const privateCollection: Collection = {
      ...sampleCollection,
      isPublic: false,
    };

    render(
      <MemoryRouter>
        <CollectionCard collection={privateCollection} items={sampleItems} />
      </MemoryRouter>
    );

    const lockIcon = screen.getByLabelText('Colección privada');
    expect(lockIcon).toBeDefined();
  });

  it('places short titles (<= 18 chars) beside the icon and long titles (> 18 chars) below it with accent color', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <CollectionCard
          collection={{ ...sampleCollection, name: 'Videojuegos' }}
          items={sampleItems}
        />
      </MemoryRouter>
    );

    const shortHeading = screen.getByRole('heading', { name: 'Videojuegos' });
    expect(shortHeading.className).toContain('collection-accent-title');
    // Cabecera contiene al heading cuando es corto
    const headerRow = container.querySelector('.flex.items-start.justify-between');
    expect(headerRow?.contains(shortHeading)).toBe(true);

    rerender(
      <MemoryRouter>
        <CollectionCard
          collection={{
            ...sampleCollection,
            name: 'Películas y Series Favoritas',
          }}
          items={sampleItems}
        />
      </MemoryRouter>
    );

    const longHeading = screen.getByRole('heading', {
      name: 'Películas y Series Favoritas',
    });
    expect(longHeading.className).toContain('collection-accent-title');
    const updatedHeaderRow = container.querySelector(
      '.flex.items-start.justify-between'
    );
    expect(updatedHeaderRow?.contains(longHeading)).toBe(false);
  });

  it('renders horizontal rawg game thumbnails with contain-blur without cropping and Steam vertical covers in portrait', () => {
    const gamesCollection: Collection = {
      ...sampleCollection,
      id: 'col-games',
      name: 'Videojuegos',
      provider: 'rawg',
    };
    const gameItems: Item[] = [
      {
        id: 'g-1',
        collectionId: 'col-games',
        title: 'Hollow Knight',
        coverUrl: 'https://media.rawg.io/media/games/hk.jpg',
        statusId: 'st-1',
        xpAwarded: true,
        meta: {},
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'g-2',
        collectionId: 'col-games',
        title: 'Elden Ring',
        coverUrl:
          'https://cdn.akamai.steamstatic.com/steam/apps/1245620/library_600x900.jpg',
        statusId: 'st-1',
        xpAwarded: true,
        meta: {
          steamAppId: '1245620',
          fallbackCoverUrl: 'https://media.rawg.io/media/games/elden.jpg',
        },
        createdAt: '2026-01-02T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ];

    const { container } = render(
      <MemoryRouter>
        <CollectionCard collection={gamesCollection} items={gameItems} />
      </MemoryRouter>
    );

    const fitModes = Array.from(
      container.querySelectorAll('[data-fit-mode]')
    ).map((el) => el.getAttribute('data-fit-mode'));
    expect(fitModes).toContain('contain-blur');
    expect(fitModes).toContain('cover');
  });
});
