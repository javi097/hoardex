import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ItemCard } from './ItemCard';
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
});
