import { describe, expect, it } from 'vitest';
import type { CollectionStatus } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import {
  isItemInCompletedStatus,
  resolveItemStatus,
  resolveStatusTransition,
} from './collectionStatuses';

const CUSTOM_GAME_STATUSES: CollectionStatus[] = [
  { id: 'st-pending', label: 'Pendiente', isCompleted: false, order: 0 },
  { id: 'st-playing', label: 'En curso', isCompleted: false, order: 1 },
  { id: 'st-done', label: 'Completado', isCompleted: true, order: 2 },
  { id: 'st-100', label: 'Completado al 100%', isCompleted: false, order: 3 },
];

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'game-1',
    collectionId: 'col-games',
    title: 'Hollow Knight',
    statusId: 'st-pending',
    xpAwarded: false,
    meta: {},
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('collectionStatuses pure helpers', () => {
  it('resolves status strictly by ID without substring label confusion', () => {
    expect(resolveItemStatus(CUSTOM_GAME_STATUSES, 'st-100')?.label).toBe(
      'Completado al 100%'
    );
    expect(resolveItemStatus(CUSTOM_GAME_STATUSES, 'st-done')?.label).toBe(
      'Completado'
    );
    expect(resolveItemStatus(CUSTOM_GAME_STATUSES, 'st-pending')?.label).toBe(
      'Pendiente'
    );
    expect(resolveItemStatus(CUSTOM_GAME_STATUSES, 'unknown')).toBeUndefined();
  });

  it('marks item as not completed when switched back to Pendiente even if xpAwarded is already true', () => {
    const previouslyCompletedNowPending = makeItem({
      statusId: 'st-pending',
      xpAwarded: true,
    });
    expect(
      isItemInCompletedStatus(previouslyCompletedNowPending, CUSTOM_GAME_STATUSES)
    ).toBe(false);

    const custom100Unflagged = makeItem({
      statusId: 'st-100',
      xpAwarded: true,
    });
    expect(isItemInCompletedStatus(custom100Unflagged, CUSTOM_GAME_STATUSES)).toBe(
      false
    );

    const completed = makeItem({
      statusId: 'st-done',
      xpAwarded: true,
    });
    expect(isItemInCompletedStatus(completed, CUSTOM_GAME_STATUSES)).toBe(true);
  });

  it('resolves status transitions deterministically by ID for Pendiente and Completado al 100%', () => {
    const customCompletedStatuses: CollectionStatus[] = [
      { id: 'st-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      {
        id: 'st-100',
        label: 'Completado al 100%',
        isCompleted: true,
        order: 1,
      },
    ];

    expect(
      resolveStatusTransition(customCompletedStatuses, 'st-100')
    ).toEqual({
      status: customCompletedStatuses[1],
      isCompleted: true,
    });

    expect(
      resolveStatusTransition(customCompletedStatuses, 'st-pending')
    ).toEqual({
      status: customCompletedStatuses[0],
      isCompleted: false,
    });
  });
});
