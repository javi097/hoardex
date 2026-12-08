import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { CollectionPage } from './CollectionPage';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import * as providers from '@/providers';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

vi.mock('@/components/custom/Header', () => ({
  Header: () => <header data-testid="mock-header" />,
}));

const MOCK_COLLECTION: Collection = {
  id: 'col-1',
  name: 'Videojuegos',
  description: 'Mi catálogo de juegos',
  icon: 'gamepad',
  accentColor: '#10b981',
  provider: 'rawg',
  statuses: [
    { id: 'pending', label: 'Pendiente', isCompleted: false, order: 0 },
    { id: 'done', label: 'Completado', isCompleted: true, order: 1 },
  ],
  isPublic: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const MOCK_ITEMS: Item[] = [
  {
    id: 'item-1',
    collectionId: 'col-1',
    title: 'Hollow Knight',
    subtitle: 'Team Cherry',
    statusId: 'pending',
    xpAwarded: false,
    meta: {},
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    id: 'item-2',
    collectionId: 'col-1',
    title: 'Celeste',
    subtitle: 'Maddy Makes Games',
    statusId: 'done',
    xpAwarded: true,
    completedAt: '2026-01-03T00:00:00.000Z',
    meta: {},
    createdAt: '2026-01-03T00:00:00.000Z',
    updatedAt: '2026-01-03T00:00:00.000Z',
  },
];

describe('CollectionPage', () => {
  beforeEach(() => {
    useCollectionsStore.setState({ collections: [MOCK_COLLECTION] });
    useItemsStore.setState({ items: MOCK_ITEMS });
  });

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/collections/col-1']}>
        <Routes>
          <Route path="/collections/:id" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>
    );

  it('renders header actions, accent title, and mobile status filter select', () => {
    renderPage();

    const heading = screen.getByRole('heading', { level: 1, name: 'Videojuegos' });
    expect(heading.className).toContain('collection-accent-title');

    expect(screen.getByRole('link', { name: 'Volver a colecciones' })).toBeDefined();
    expect(screen.getByRole('button', { name: /Editar colección/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Eliminar$/i })).toBeDefined();

    // Mobile status filter select trigger is present alongside sort selector
    expect(screen.getByRole('combobox', { name: 'Filtrar por estado' })).toBeDefined();
    expect(screen.getAllByRole('combobox', { name: 'Criterio de ordenación' }).length).toBeGreaterThan(0);
  });

  it('filters items by status when clicking status filter pills', () => {
    renderPage();

    expect(screen.getByText('Hollow Knight')).toBeDefined();
    expect(screen.getByText('Celeste')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Completado/i }));

    expect(screen.queryByText('Hollow Knight')).toBeNull();
    expect(screen.getByText('Celeste')).toBeDefined();
    expect(screen.getAllByText(/Mostrando 1 de 2 ítems/i).length).toBeGreaterThan(0);
  });

  it('shows Importar Letterboxd button only for tmdb movie collections and opens dialog', () => {
    const { unmount } = renderPage();
    // rawg collection should not show Letterboxd import button
    expect(screen.queryByRole('button', { name: /Importar Letterboxd/i })).toBeNull();
    unmount();

    useCollectionsStore.setState({
      collections: [
        {
          ...MOCK_COLLECTION,
          id: 'col-1',
          name: 'Películas y Series',
          provider: 'tmdb',
        },
      ],
    });

    renderPage();
    const importBtn = screen.getByRole('button', {
      name: /Importar Letterboxd/i,
    });
    expect(importBtn).toBeDefined();

    fireEvent.click(importBtn);
    expect(
      screen.getByRole('dialog', { name: /Importar desde Letterboxd/i })
    ).toBeDefined();
  });

  it('keeps Importar Letterboxd button permanently visible even if provider is manual or after re-rendering the route', () => {
    useCollectionsStore.setState({
      collections: [
        {
          ...MOCK_COLLECTION,
          id: 'col-1',
          name: 'Películas y Series',
          icon: 'Film',
          provider: 'manual',
        },
      ],
    });

    const { unmount } = renderPage();
    expect(
      screen.getByRole('button', { name: /Importar Letterboxd/i })
    ).toBeDefined();
    unmount();

    // Simula navegar fuera y volver a montar la ruta
    renderPage();
    expect(
      screen.getByRole('button', { name: /Importar Letterboxd/i })
    ).toBeDefined();
  });

  it('completes missing covers in batches when clicking Completar portadas', async () => {
    const coverSpy = vi
      .spyOn(providers, 'fetchCoverForProvider')
      .mockResolvedValue('https://image.tmdb.org/t/p/w500/found.jpg');

    useCollectionsStore.setState({
      collections: [
        {
          ...MOCK_COLLECTION,
          id: 'col-1',
          name: 'Películas y Series',
          icon: 'Film',
          provider: 'tmdb',
        },
      ],
    });

    renderPage();

    const completeBtn = screen.getByRole('button', {
      name: /Completar portadas \(2\)/i,
    });
    expect(completeBtn).toBeDefined();

    fireEvent.click(completeBtn);

    await waitFor(() => {
      const updated = useItemsStore.getState().items;
      expect(updated.every((it) => Boolean(it.coverUrl))).toBe(true);
    });

    expect(coverSpy).toHaveBeenCalledTimes(2);
    coverSpy.mockRestore();
  });

  it('defaults to Más recientes (createdAt-desc), switches to Más antiguos, and restores newest order', () => {
    renderPage();

    // Por defecto: Celeste (2026-01-03) antes que Hollow Knight (2026-01-02)
    let headings = screen
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Celeste', 'Hollow Knight']);

    // Cambiar a 'Más antiguos'
    const sortCombobox = screen.getAllByRole('combobox', {
      name: 'Criterio de ordenación',
    })[0];
    fireEvent.click(sortCombobox);
    fireEvent.click(screen.getByRole('option', { name: 'Más antiguos' }));

    headings = screen
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Hollow Knight', 'Celeste']);

    // Volver a 'Más recientes'
    fireEvent.click(sortCombobox);
    fireEvent.click(screen.getByRole('option', { name: 'Más recientes' }));

    headings = screen
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Celeste', 'Hollow Knight']);
  });

  it('upgrades existing horizontal rawg game covers to vertical Steam covers when clicking Completar portadas', async () => {
    const coverSpy = vi
      .spyOn(providers, 'fetchCoverForProvider')
      .mockResolvedValue(
        'https://cdn.akamai.steamstatic.com/steam/apps/504230/library_600x900.jpg'
      );

    useItemsStore.setState({
      items: [
        {
          id: 'item-rawg-old',
          collectionId: 'col-1',
          title: 'Celeste',
          releaseYear: 2018,
          coverUrl: 'https://media.rawg.io/media/games/celeste-wide.jpg',
          statusId: 'st-1',
          xpAwarded: true,
          meta: {},
          createdAt: '2026-01-03T00:00:00Z',
          updatedAt: '2026-01-03T00:00:00Z',
        },
      ],
    });

    renderPage();

    const completeBtn = screen.getByRole('button', {
      name: /Completar portadas \(1\)/i,
    });
    fireEvent.click(completeBtn);

    await waitFor(() => {
      const updated = useItemsStore.getState().items[0];
      expect(updated.coverUrl).toBe(
        'https://cdn.akamai.steamstatic.com/steam/apps/504230/library_600x900.jpg'
      );
      expect(updated.meta.steamAppId).toBe('504230');
      expect(updated.meta.fallbackCoverUrl).toBe(
        'https://media.rawg.io/media/games/celeste-wide.jpg'
      );
    });

    coverSpy.mockRestore();
  });

  it('counts custom "Completado 100%" items in global completed counter and progress while keeping "Pendiente" uncounted', () => {
    useCollectionsStore.setState({
      collections: [
        {
          ...MOCK_COLLECTION,
          statuses: [
            { id: 'pending', label: 'Pendiente', isCompleted: false, order: 0 },
            { id: 'done', label: 'Completado', isCompleted: true, order: 1 },
            {
              id: 'done-100',
              label: 'Completado 100%',
              isCompleted: false,
              order: 2,
            },
          ],
        },
      ],
    });

    useItemsStore.setState({
      items: [
        {
          ...MOCK_ITEMS[0],
          id: 'item-pendiente',
          title: 'Silksong',
          statusId: 'pending',
          xpAwarded: true,
        },
        {
          ...MOCK_ITEMS[1],
          id: 'item-done',
          title: 'Celeste',
          statusId: 'done',
          xpAwarded: true,
        },
        {
          ...MOCK_ITEMS[1],
          id: 'item-100',
          title: 'Hollow Knight',
          statusId: 'done-100',
          xpAwarded: false,
        },
      ],
    });

    renderPage();

    expect(screen.getByText('3 ítems')).toBeDefined();
    expect(screen.getByText('2 completados (67%)')).toBeDefined();
  });
});
