import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ItemCard } from './ItemCard';
import { useItemsStore } from '@/features/items/store/items.store';
import type { CollectionStatus } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

const STATUSES: CollectionStatus[] = [
  { id: 'pending', label: 'Pendiente', isCompleted: false, order: 0 },
  { id: 'done', label: 'Completado', isCompleted: true, order: 1 },
];

const SAMPLE_ITEM: Item = {
  id: 'it-1',
  collectionId: 'col-1',
  title: 'Elden Ring',
  subtitle: 'FromSoftware',
  releaseYear: 2022,
  coverUrl: 'https://example.com/elden-ring.jpg',
  statusId: 'pending',
  xpAwarded: false,
  meta: {},
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('ItemCard', () => {
  it('uses 4/3 aspect ratio and contain-blur without cropping for rawg game collections', () => {
    const { container } = render(
      <ItemCard
        item={SAMPLE_ITEM}
        statuses={STATUSES}
        accentColor="#6366f1"
        provider="rawg"
      />
    );

    const coverWrapper = container.querySelector('[data-fit-mode="contain-blur"]');
    expect(coverWrapper).not.toBeNull();
    expect(coverWrapper?.className).toContain('aspect-[4/3]');

    const mainImg = screen.getByRole('img', { name: 'Elden Ring' });
    expect(mainImg.className).toContain('object-contain');
  });

  it('uses portrait 2/3 aspect ratio for tmdb movies and openLibrary books', () => {
    const { container, rerender } = render(
      <ItemCard
        item={SAMPLE_ITEM}
        statuses={STATUSES}
        accentColor="#ec4899"
        provider="tmdb"
      />
    );

    let coverWrapper = container.querySelector('[data-fit-mode]');
    expect(coverWrapper?.className).toContain('aspect-[2/3]');
    expect(coverWrapper?.getAttribute('data-fit-mode')).toBe('cover');

    rerender(
      <ItemCard
        item={SAMPLE_ITEM}
        statuses={STATUSES}
        accentColor="#10b981"
        provider="openLibrary"
      />
    );
    coverWrapper = container.querySelector('[data-fit-mode]');
    expect(coverWrapper?.className).toContain('aspect-[2/3]');
  });

  it('uses square aspect ratio for musicbrainz albums and bgg boardgames', () => {
    const { container, rerender } = render(
      <ItemCard
        item={SAMPLE_ITEM}
        statuses={STATUSES}
        accentColor="#14b8a6"
        provider="musicbrainz"
      />
    );

    let coverWrapper = container.querySelector('[data-fit-mode]');
    expect(coverWrapper?.className).toContain('aspect-square');

    rerender(
      <ItemCard
        item={SAMPLE_ITEM}
        statuses={STATUSES}
        accentColor="#f59e0b"
        provider="bgg"
      />
    );
    coverWrapper = container.querySelector('[data-fit-mode]');
    expect(coverWrapper?.className).toContain('aspect-square');
  });

  it('renders rating badge with comma decimal (★ 3,5) and completed badge above cover image with z-20', () => {
    const ratedCompletedItem: Item = {
      ...SAMPLE_ITEM,
      title: 'Dune: Part Two',
      coverUrl: 'https://image.tmdb.org/t/p/w500/dune2.jpg',
      statusId: 'done',
      rating: 3.5,
    };

    const { container } = render(
      <ItemCard
        item={ratedCompletedItem}
        statuses={STATUSES}
        accentColor="#ec4899"
        provider="tmdb"
      />
    );

    const ratingBadge = screen.getByLabelText('Valoración: 3,5 de 5 estrellas');
    expect(ratingBadge).toBeTruthy();
    expect(ratingBadge.textContent).toContain('★');
    expect(ratingBadge.textContent).toContain('3,5');
    expect(ratingBadge.className).toContain('z-20');
    expect(ratingBadge.className).toContain('bg-zinc-950/85');
    expect(ratingBadge.className).toContain('text-amber-400');

    const completedBadge = screen
      .getAllByText('Completado')
      .map((el) => el.closest('div'))
      .find((div) => div?.className.includes('top-2'));
    expect(completedBadge).toBeDefined();
    expect(completedBadge?.className).toContain('z-20');

    expect(
      container.querySelector('img[src="https://image.tmdb.org/t/p/w500/dune2.jpg"]')
    ).not.toBeNull();
  });

  it('switches cleanly from Completado al 100% back to Pendiente without keeping the completed badge', () => {
    const customStatuses: CollectionStatus[] = [
      { id: 'pending', label: 'Pendiente', isCompleted: false, order: 0 },
      {
        id: 'completed-100',
        label: 'Completado al 100%',
        isCompleted: true,
        order: 1,
      },
    ];

    const customCompletedItem: Item = {
      ...SAMPLE_ITEM,
      id: 'it-custom-100',
      statusId: 'completed-100',
      xpAwarded: true,
    };

    useItemsStore.setState({ items: [customCompletedItem] });

    const { rerender } = render(
      <ItemCard
        item={customCompletedItem}
        statuses={customStatuses}
        accentColor="#6366f1"
        provider="rawg"
      />
    );

    expect(screen.getAllByText('Completado al 100%').length).toBeGreaterThan(0);

    // Cambiar de "Completado al 100%" a "Pendiente"
    fireEvent.click(
      screen.getByRole('combobox', { name: 'Estado actual de Elden Ring' })
    );
    fireEvent.click(screen.getByRole('option', { name: 'Pendiente' }));

    const updated = useItemsStore
      .getState()
      .items.find((it) => it.id === 'it-custom-100');
    expect(updated?.statusId).toBe('pending');
    expect(updated?.xpAwarded).toBe(true);

    rerender(
      <ItemCard
        item={updated!}
        statuses={customStatuses}
        accentColor="#6366f1"
        provider="rawg"
      />
    );

    expect(screen.queryByText('Completado al 100%')).toBeNull();
    expect(screen.queryByText('Completado')).toBeNull();
  });
});
