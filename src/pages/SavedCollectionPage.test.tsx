import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SavedCollectionPage } from './SavedCollectionPage';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useSavedItemsStore } from '@/stores/savedItems.store';
import { clearMediaDetailsCache } from '@/providers/mediaDetailsService';

function renderSavedPage() {
  return render(
    <MemoryRouter>
      <SavedCollectionPage />
    </MemoryRouter>
  );
}

describe('SavedCollectionPage', () => {
  beforeEach(() => {
    clearMediaDetailsCache();
    useCollectionsStore.setState({ collections: [] });
    useItemsStore.setState({ items: [] });
    useSavedItemsStore.getState().clearSavedItems();
    vi.restoreAllMocks();
  });

  it('renders subcollection tabs and supports customizing color and icon with fixed name Guardados', () => {
    useSavedItemsStore.getState().saveItem({
      title: 'Elden Ring',
      provider: 'rawg',
      sourceCollectionName: 'Mis videojuegos de 2025',
    });
    useSavedItemsStore.getState().saveItem({
      title: 'Dune',
      provider: 'tmdb',
      sourceCollectionName: 'Películas',
    });

    renderSavedPage();

    expect(
      screen.getByRole('heading', { name: 'Guardados' })
    ).toBeDefined();
    expect(screen.getByRole('tab', { name: /Todas/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /Videojuegos/i })).toBeDefined();
    expect(
      screen.getByRole('tab', { name: /Películas y Series/i })
    ).toBeDefined();

    // Filtrar por Películas y Series
    fireEvent.click(screen.getByRole('tab', { name: /Películas y Series/i }));
    expect(screen.getByText('Dune')).toBeDefined();
    expect(screen.queryByText('Elden Ring')).toBeNull();

    // Personalizar aspecto (nombre fijo deshabilitado)
    fireEvent.click(
      screen.getByRole('button', { name: /Personalizar aspecto/i })
    );
    const fixedNameInput = screen.getByLabelText(
      /Nombre fijo de Guardados/i
    ) as HTMLInputElement;
    expect(fixedNameInput.disabled).toBe(true);
    expect(fixedNameInput.value).toBe('Guardados');

    fireEvent.click(
      screen.getByRole('button', { name: /Seleccionar color Rosa/i })
    );
    fireEvent.click(screen.getByRole('radio', { name: /Icono Heart/i }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar aspecto/i }));

    expect(useSavedItemsStore.getState().visualConfig.color).toBe('#ec4899');
    expect(useSavedItemsStore.getState().visualConfig.icon).toBe('Heart');
  });

  it('strictly filters compatible collections and promotes saved item with status, half-stars and review while removing from Guardados', async () => {
    useCollectionsStore.setState({
      collections: [
        {
          id: 'col-boardgames',
          name: 'Juegos de mesa',
          icon: 'Dice5',
          accentColor: '#f59e0b',
          provider: 'bgg',
          statuses: [
            { id: 'bg-want', label: 'Quiero jugarlo', isCompleted: false, order: 0 },
            { id: 'bg-played', label: 'Jugado', isCompleted: true, order: 1 },
          ],
          createdAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'col-videogames',
          name: 'Videojuegos',
          icon: 'Gamepad2',
          accentColor: '#6366f1',
          provider: 'rawg',
          statuses: [
            { id: 'vg-pending', label: 'Pendiente', isCompleted: false, order: 0 },
            { id: 'vg-completed', label: 'Completado', isCompleted: true, order: 1 },
          ],
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
    });

    useSavedItemsStore.getState().saveItem({
      title: 'Celeste',
      externalId: 'rawg-celeste',
      provider: 'rawg',
      sourceCollectionName: 'Mis videojuegos',
    });

    renderSavedPage();

    fireEvent.click(
      screen.getByRole('button', { name: /Abrir ficha de Celeste/i })
    );

    const collectionSelect = (await screen.findByLabelText(
      /Colección destino/i
    )) as HTMLSelectElement;
    const optionValues = Array.from(collectionSelect.options).map(
      (opt) => opt.textContent
    );
    expect(optionValues).toEqual(['Videojuegos']);
    expect(optionValues).not.toContain('Juegos de mesa');

    // Elegir estado Completado
    const statusSelect = screen.getByLabelText(/Estado en la colección/i);
    fireEvent.change(statusSelect, { target: { value: 'vg-completed' } });

    // Puntuar con media estrella (4.5)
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
    fireEvent.click(star5, { clientX: 5 });

    // Comentario personal
    const notesArea = screen.getByLabelText(
      /Comentario o reseña personal/i
    );
    fireEvent.change(notesArea, {
      target: { value: 'Plataformas brillante y emotivo.' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Confirmar y añadir a mi colección/i })
    );

    const addedItems = useItemsStore.getState().items;
    expect(addedItems).toHaveLength(1);
    expect(addedItems[0].collectionId).toBe('col-videogames');
    expect(addedItems[0].statusId).toBe('vg-completed');
    expect(addedItems[0].rating).toBe(4.5);
    expect(addedItems[0].notes).toBe('Plataformas brillante y emotivo.');
    expect(addedItems[0].xpAwarded).toBe(true);

    // Eliminado automáticamente de Guardados al moverlo
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(0);
    expect(
      screen.getByText(/No tienes ítems en Guardados/i)
    ).toBeDefined();
  });

  it('offers creating a compatible collection directly when user has none for that category', async () => {
    useSavedItemsStore.getState().saveItem({
      title: 'Catan',
      provider: 'bgg',
      sourceCollectionName: 'Juegos de mesa',
    });

    renderSavedPage();

    fireEvent.click(
      screen.getByRole('button', { name: /Abrir ficha de Catan/i })
    );

    const createColBtn = await screen.findByRole('button', {
      name: /Crear colección compatible/i,
    });
    fireEvent.click(createColBtn);

    expect(useCollectionsStore.getState().collections).toHaveLength(1);
    expect(useCollectionsStore.getState().collections[0].provider).toBe('bgg');
    expect(
      screen.getByRole('button', { name: /Confirmar y añadir a mi colección/i })
    ).toBeDefined();
  });
});
