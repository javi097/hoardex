import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SAVED_VISUAL_CONFIG,
  filterCompatibleUserCollections,
  isItemInUserCollections,
  resolveSavedSubcollection,
  useSavedItemsStore,
} from './savedItems.store';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

describe('savedItems.store & subcollection classification', () => {
  beforeEach(() => {
    useSavedItemsStore.getState().clearSavedItems();
  });

  it('normalizes collection names and hints into canonical subcollections without case duplicates', () => {
    expect(resolveSavedSubcollection('Mis videojuegos de 2025')).toBe(
      'Videojuegos'
    );
    expect(resolveSavedSubcollection('Juegos RPG favoritos')).toBe(
      'Videojuegos'
    );
    expect(resolveSavedSubcollection('Boardgames & Ludoteca')).toBe(
      'Juegos de mesa'
    );
    expect(resolveSavedSubcollection('Juegos de mesa clásicos')).toBe(
      'Juegos de mesa'
    );
    expect(resolveSavedSubcollection('Cine y Anime Nocturno')).toBe(
      'Películas y Series'
    );
    expect(resolveSavedSubcollection('Lecturas de Manga y Cómic')).toBe(
      'Libros'
    );
    expect(resolveSavedSubcollection('Vinilos y Música indie')).toBe('Música');

    // Misma categoría con distinta capitalización debe colapsar en un único nombre canónico
    expect(resolveSavedSubcollection('FIGURAS de   Resina')).toBe(
      resolveSavedSubcollection('figuras de resina')
    );
    expect(resolveSavedSubcollection('FIGURAS de   Resina')).toBe(
      'Figuras de resina'
    );
  });

  it('controls automatic Guardados visibility (appears with 1 item and disappears at 0)', () => {
    expect(useSavedItemsStore.getState().hasVisibleCollection()).toBe(false);

    const { savedItem, alreadyExisted } = useSavedItemsStore
      .getState()
      .saveItem({
        title: 'Hollow Knight',
        externalId: 'rawg-hk',
        sourceCollectionName: 'Mis videojuegos de 2025',
        provider: 'rawg',
      });

    expect(alreadyExisted).toBe(false);
    expect(savedItem.subcollection).toBe('Videojuegos');
    expect(useSavedItemsStore.getState().hasVisibleCollection()).toBe(true);
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(1);

    // Guardar el mismo título de nuevo no lo duplica
    const duplicate = useSavedItemsStore.getState().saveItem({
      title: 'hollow knight',
      sourceCollectionName: 'Juegos',
      provider: 'rawg',
    });
    expect(duplicate.alreadyExisted).toBe(true);
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(1);

    useSavedItemsStore.getState().removeSavedItem(savedItem.id);
    expect(useSavedItemsStore.getState().savedItems).toHaveLength(0);
    expect(useSavedItemsStore.getState().hasVisibleCollection()).toBe(false);
  });

  it('filters user collections strictly by compatible category/provider', () => {
    const userCollections: Collection[] = [
      {
        id: 'col-games',
        name: 'Mis Videojuegos',
        icon: 'Gamepad2',
        accentColor: '#6366f1',
        provider: 'rawg',
        statuses: [],
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'col-boardgames',
        name: 'Juegos de mesa',
        icon: 'Dice5',
        accentColor: '#f59e0b',
        provider: 'bgg',
        statuses: [],
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'col-movies',
        name: 'Películas',
        icon: 'Film',
        accentColor: '#ec4899',
        provider: 'tmdb',
        statuses: [],
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    const compatible = filterCompatibleUserCollections(userCollections, {
      subcollection: 'Videojuegos',
      provider: 'rawg',
    });

    expect(compatible.map((c) => c.id)).toEqual(['col-games']);

    const compatibleBoard = filterCompatibleUserCollections(userCollections, {
      subcollection: 'Juegos de mesa',
      provider: 'bgg',
    });
    expect(compatibleBoard.map((c) => c.id)).toEqual(['col-boardgames']);
  });

  it('updates only color and icon for Guardados visual config and matches main collection items', () => {
    useSavedItemsStore
      .getState()
      .updateVisualConfig({ color: '#ec4899', icon: 'Heart' }, '2026-07-01T00:00:00Z');
    expect(useSavedItemsStore.getState().visualConfig).toEqual({
      color: '#ec4899',
      icon: 'Heart',
      updatedAt: '2026-07-01T00:00:00Z',
    });

    const userItems: Item[] = [
      {
        id: 'itm-1',
        collectionId: 'col-1',
        externalId: 'tmdb:movie:550',
        title: 'El Club de la Lucha',
        statusId: 'st-1',
        xpAwarded: true,
        meta: {},
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    expect(
      isItemInUserCollections(userItems, { title: 'el club de la lucha' })
    ).toBe(true);
    expect(
      isItemInUserCollections(userItems, {
        externalId: 'tmdb:movie:550',
        title: 'Fight Club',
      })
    ).toBe(true);
    expect(
      isItemInUserCollections(userItems, { title: 'Interstellar' })
    ).toBe(false);

    useSavedItemsStore.getState().clearSavedItems();
    expect(useSavedItemsStore.getState().visualConfig).toEqual(
      DEFAULT_SAVED_VISUAL_CONFIG
    );
  });
});
