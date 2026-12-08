import { describe, expect, it } from 'vitest';
import type { CollectionStatus } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import {
  isCompletedStatus,
  isItemInCompletedStatus,
  isStatusCompleted,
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
  it('recognizes completion variants case-insensitively without false positives on pending or negated labels', () => {
    expect(isCompletedStatus('Completado 100%', 'Completado')).toBe(true);
    expect(isCompletedStatus('Completado al 100%', 'Completado')).toBe(true);
    expect(isCompletedStatus('completada', 'Completado')).toBe(true);
    expect(isCompletedStatus('Vista 2 veces', 'Vista')).toBe(true);
    expect(isCompletedStatus('Leído (relectura)', 'Leído')).toBe(true);
    expect(isCompletedStatus('Completado 100%')).toBe(true);
    expect(isCompletedStatus('Platinado')).toBe(true);

    expect(isCompletedStatus('Pendiente', 'Completado')).toBe(false);
    expect(isCompletedStatus('En curso', 'Completado')).toBe(false);
    expect(isCompletedStatus('No completado', 'Completado')).toBe(false);
    expect(isCompletedStatus('Sin completar', 'Completado')).toBe(false);
    expect(isCompletedStatus('Incompleto', 'Completado')).toBe(false);
    expect(isCompletedStatus(undefined, 'Completado')).toBe(false);
    expect(isCompletedStatus('', 'Completado')).toBe(false);
  });

  it('resolves status strictly by ID preserving exact label and statusId', () => {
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
    expect(
      isStatusCompleted(CUSTOM_GAME_STATUSES[3], CUSTOM_GAME_STATUSES)
    ).toBe(true);
    expect(
      isStatusCompleted(CUSTOM_GAME_STATUSES[0], CUSTOM_GAME_STATUSES)
    ).toBe(false);
  });

  it('counts custom 100% completion status as completed while keeping Pendiente not completed even if xpAwarded is true', () => {
    const previouslyCompletedNowPending = makeItem({
      statusId: 'st-pending',
      xpAwarded: true,
    });
    expect(
      isItemInCompletedStatus(previouslyCompletedNowPending, CUSTOM_GAME_STATUSES)
    ).toBe(false);

    const custom100Item = makeItem({
      statusId: 'st-100',
      xpAwarded: false,
    });
    expect(isItemInCompletedStatus(custom100Item, CUSTOM_GAME_STATUSES)).toBe(
      true
    );

    const completed = makeItem({
      statusId: 'st-done',
      xpAwarded: true,
    });
    expect(isItemInCompletedStatus(completed, CUSTOM_GAME_STATUSES)).toBe(true);
  });

  it('resolves status transitions deterministically by ID for Pendiente and Completado 100%', () => {
    const customCompletedStatuses: CollectionStatus[] = [
      { id: 'st-pending', label: 'Pendiente', isCompleted: false, order: 0 },
      {
        id: 'st-100',
        label: 'Completado 100%',
        isCompleted: false,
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
