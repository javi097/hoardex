import { beforeEach, describe, expect, it } from 'vitest';
import { useSocialStore } from './social.store';
import type {
  Friendship,
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';

describe('social.store', () => {
  const sampleFriendship: Friendship = {
    id: 'fr-1',
    requesterId: 'usr-1',
    addresseeId: 'usr-2',
    status: 'pending',
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
  };

  const sampleProfile: UserSearchResult = {
    id: 'usr-2',
    username: 'alex',
    displayName: 'Alex',
    avatarUrl: null,
    bio: 'Coleccionista',
  };

  const sampleEvent: SocialFeedEvent = {
    id: 'item_added:itm-1',
    type: 'item_added',
    timestamp: '2026-06-02T12:00:00Z',
    author: sampleProfile,
    item: {
      id: 'itm-1',
      title: 'Chrono Trigger',
    },
  };

  beforeEach(() => {
    useSocialStore.getState().clearSocialState();
  });

  it('starts with empty arrays and loading flags false', () => {
    const state = useSocialStore.getState();
    expect(state.friendships).toEqual([]);
    expect(state.friendProfiles).toEqual({});
    expect(state.feedEvents).toEqual([]);
    expect(state.interactionsByEvent).toEqual({});
    expect(state.isLoadingFriendships).toBe(false);
    expect(state.isLoadingFeed).toBe(false);
    expect(state.isLoadingInteractions).toBe(false);
  });

  it('upserts and removes friendships immutably', () => {
    const prevArray = useSocialStore.getState().friendships;

    useSocialStore.getState().upsertFriendship(sampleFriendship);
    expect(useSocialStore.getState().friendships).toHaveLength(1);
    expect(useSocialStore.getState().friendships).not.toBe(prevArray);

    // Actualizar existente
    useSocialStore.getState().upsertFriendship({
      ...sampleFriendship,
      status: 'accepted',
    });
    expect(useSocialStore.getState().friendships).toHaveLength(1);
    expect(useSocialStore.getState().friendships[0].status).toBe('accepted');

    // Eliminar por ID
    useSocialStore.getState().removeFriendshipById('fr-1');
    expect(useSocialStore.getState().friendships).toHaveLength(0);
  });

  it('merges and replaces friendProfiles immutably', () => {
    useSocialStore.getState().mergeFriendProfiles([sampleProfile]);
    expect(useSocialStore.getState().friendProfiles['usr-2']).toEqual(
      sampleProfile
    );

    const otherProfile: UserSearchResult = {
      ...sampleProfile,
      id: 'usr-3',
      username: 'elena',
      displayName: 'Elena',
    };
    useSocialStore.getState().mergeFriendProfiles([otherProfile]);
    expect(Object.keys(useSocialStore.getState().friendProfiles)).toEqual([
      'usr-2',
      'usr-3',
    ]);
  });

  it('hydrates feedEvents, loading flags and resets cleanly on clearSocialState', () => {
    useSocialStore.getState().setFeedEvents([sampleEvent]);
    useSocialStore.getState().setIsLoadingFriendships(true);
    useSocialStore.getState().setIsLoadingFeed(true);
    useSocialStore.getState().setIsLoadingInteractions(true);
    useSocialStore.getState().setFriendships([sampleFriendship]);
    useSocialStore.getState().setFriendProfiles({ 'usr-2': sampleProfile });
    useSocialStore.getState().setInteractionsByEvent({
      'item_added:itm-1': {
        likeCount: 1,
        likedByMe: true,
        comments: [],
      },
    });

    expect(useSocialStore.getState().feedEvents).toHaveLength(1);
    expect(
      useSocialStore.getState().interactionsByEvent['item_added:itm-1']
        ?.likeCount
    ).toBe(1);

    useSocialStore.getState().clearSocialState();
    const cleared = useSocialStore.getState();
    expect(cleared.friendships).toEqual([]);
    expect(cleared.friendProfiles).toEqual({});
    expect(cleared.feedEvents).toEqual([]);
    expect(cleared.interactionsByEvent).toEqual({});
    expect(cleared.isLoadingFriendships).toBe(false);
    expect(cleared.isLoadingFeed).toBe(false);
    expect(cleared.isLoadingInteractions).toBe(false);
  });

  it('updates a single event interaction immutably with setEventInteractions', () => {
    useSocialStore.getState().setInteractionsByEvent({
      'event-1': { likeCount: 0, likedByMe: false, comments: [] },
      'event-2': { likeCount: 3, likedByMe: false, comments: [] },
    });

    const prevMap = useSocialStore.getState().interactionsByEvent;
    const prevEvent2 = prevMap['event-2'];

    useSocialStore.getState().setEventInteractions('event-1', {
      likeCount: 1,
      likedByMe: true,
      comments: [
        {
          id: 'c-1',
          targetEventId: 'event-1',
          targetOwnerId: 'usr-2',
          userId: 'usr-1',
          content: '¡Genial!',
          createdAt: '2026-06-02T12:10:00Z',
        },
      ],
    });

    const nextMap = useSocialStore.getState().interactionsByEvent;
    expect(nextMap).not.toBe(prevMap);
    expect(nextMap['event-1']).toEqual({
      likeCount: 1,
      likedByMe: true,
      comments: [
        {
          id: 'c-1',
          targetEventId: 'event-1',
          targetOwnerId: 'usr-2',
          userId: 'usr-1',
          content: '¡Genial!',
          createdAt: '2026-06-02T12:10:00Z',
        },
      ],
    });
    expect(nextMap['event-2']).toBe(prevEvent2);
  });
});
