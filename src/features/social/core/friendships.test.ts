import { describe, expect, it } from 'vitest';
import {
  getAcceptedFriendIds,
  getPendingReceivedRequests,
  getPendingSentRequests,
  getRelationshipStatus,
  mapFriendshipRowToFriendship,
  mapFriendshipToRow,
} from './friendships';
import type { Friendship, FriendshipRow } from '@/interfaces/social.interface';

describe('friendships pure logic', () => {
  const sampleRow: FriendshipRow = {
    id: 'fr-1',
    requester_id: 'user-a',
    addressee_id: 'user-b',
    status: 'pending',
    created_at: '2026-06-01T10:00:00Z',
    updated_at: '2026-06-01T10:00:00Z',
  };

  const sampleFriendships: Friendship[] = [
    {
      id: 'fr-1',
      requesterId: 'user-me',
      addresseeId: 'user-sent',
      status: 'pending',
      createdAt: '2026-06-01T10:00:00Z',
      updatedAt: '2026-06-01T10:00:00Z',
    },
    {
      id: 'fr-2',
      requesterId: 'user-received',
      addresseeId: 'user-me',
      status: 'pending',
      createdAt: '2026-06-02T10:00:00Z',
      updatedAt: '2026-06-02T10:00:00Z',
    },
    {
      id: 'fr-3',
      requesterId: 'user-me',
      addresseeId: 'user-friend-1',
      status: 'accepted',
      createdAt: '2026-05-01T10:00:00Z',
      updatedAt: '2026-05-02T10:00:00Z',
    },
    {
      id: 'fr-4',
      requesterId: 'user-friend-2',
      addresseeId: 'user-me',
      status: 'accepted',
      createdAt: '2026-05-03T10:00:00Z',
      updatedAt: '2026-05-04T10:00:00Z',
    },
  ];

  it('maps FriendshipRow to Friendship domain entity', () => {
    const mapped = mapFriendshipRowToFriendship(sampleRow);
    expect(mapped).toEqual({
      id: 'fr-1',
      requesterId: 'user-a',
      addresseeId: 'user-b',
      status: 'pending',
      createdAt: '2026-06-01T10:00:00Z',
      updatedAt: '2026-06-01T10:00:00Z',
    });
  });

  it('maps Friendship partial entity to FriendshipRow', () => {
    const row = mapFriendshipToRow({
      requesterId: 'user-a',
      addresseeId: 'user-b',
      status: 'accepted',
      updatedAt: '2026-06-02T12:00:00Z',
    });
    expect(row).toEqual({
      requester_id: 'user-a',
      addressee_id: 'user-b',
      status: 'accepted',
      updated_at: '2026-06-02T12:00:00Z',
    });
  });

  it('derives all four RelationshipStatus values accurately', () => {
    expect(getRelationshipStatus(sampleFriendships, 'user-me', 'user-me')).toEqual({
      status: 'none',
    });
    expect(
      getRelationshipStatus(sampleFriendships, 'user-me', 'user-stranger')
    ).toEqual({ status: 'none' });
    expect(
      getRelationshipStatus(sampleFriendships, 'user-me', 'user-sent')
    ).toEqual({ status: 'pending_sent', friendshipId: 'fr-1' });
    expect(
      getRelationshipStatus(sampleFriendships, 'user-me', 'user-received')
    ).toEqual({ status: 'pending_received', friendshipId: 'fr-2' });
    expect(
      getRelationshipStatus(sampleFriendships, 'user-me', 'user-friend-1')
    ).toEqual({ status: 'accepted', friendshipId: 'fr-3' });
    expect(
      getRelationshipStatus(sampleFriendships, 'user-me', 'user-friend-2')
    ).toEqual({ status: 'accepted', friendshipId: 'fr-4' });
  });

  it('extracts accepted friend IDs regardless of requester/addressee direction', () => {
    const ids = getAcceptedFriendIds(sampleFriendships, 'user-me');
    expect(ids).toEqual(['user-friend-1', 'user-friend-2']);
    expect(getAcceptedFriendIds(sampleFriendships, '')).toEqual([]);
  });

  it('separates pending received and pending sent requests', () => {
    const received = getPendingReceivedRequests(sampleFriendships, 'user-me');
    expect(received).toHaveLength(1);
    expect(received[0].id).toBe('fr-2');

    const sent = getPendingSentRequests(sampleFriendships, 'user-me');
    expect(sent).toHaveLength(1);
    expect(sent[0].id).toBe('fr-1');

    expect(getPendingReceivedRequests(sampleFriendships, '')).toEqual([]);
    expect(getPendingSentRequests(sampleFriendships, '')).toEqual([]);
  });
});
