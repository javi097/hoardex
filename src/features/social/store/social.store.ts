import { create } from 'zustand';
import type {
  FeedEventInteractions,
  Friendship,
  SocialFeedEvent,
  UserSearchResult,
} from '@/interfaces/social.interface';

export interface SocialState {
  friendships: Friendship[];
  friendProfiles: Record<string, UserSearchResult>;
  feedEvents: SocialFeedEvent[];
  feedError: string | null;
  interactionsByEvent: Record<string, FeedEventInteractions>;
  isLoadingFriendships: boolean;
  isLoadingFeed: boolean;
  isRefreshingFeed: boolean;
  isLoadingInteractions: boolean;
  lastFeedFetchedAt: number | null;

  setFriendships: (friendships: Friendship[]) => void;
  upsertFriendship: (friendship: Friendship) => void;
  removeFriendshipById: (id: string) => void;
  setFriendProfiles: (profiles: Record<string, UserSearchResult>) => void;
  mergeFriendProfiles: (profiles: UserSearchResult[]) => void;
  setFeedEvents: (events: SocialFeedEvent[]) => void;
  setFeedError: (error: string | null) => void;
  setInteractionsByEvent: (
    interactions: Record<string, FeedEventInteractions>
  ) => void;
  setEventInteractions: (
    eventId: string,
    interactions: FeedEventInteractions
  ) => void;
  setIsLoadingFriendships: (loading: boolean) => void;
  setIsLoadingFeed: (loading: boolean) => void;
  setIsRefreshingFeed: (refreshing: boolean) => void;
  setIsLoadingInteractions: (loading: boolean) => void;
  setLastFeedFetchedAt: (timestamp: number | null) => void;
  clearSocialState: () => void;
}

export const useSocialStore = create<SocialState>()((set) => ({
  friendships: [],
  friendProfiles: {},
  feedEvents: [],
  feedError: null,
  interactionsByEvent: {},
  isLoadingFriendships: false,
  isLoadingFeed: false,
  isRefreshingFeed: false,
  isLoadingInteractions: false,
  lastFeedFetchedAt: null,

  setFriendships: (friendships) => set({ friendships: [...friendships] }),

  upsertFriendship: (friendship) =>
    set((state) => {
      const exists = state.friendships.some((f) => f.id === friendship.id);
      if (exists) {
        return {
          friendships: state.friendships.map((f) =>
            f.id === friendship.id ? friendship : f
          ),
        };
      }
      return {
        friendships: [...state.friendships, friendship],
      };
    }),

  removeFriendshipById: (id) =>
    set((state) => ({
      friendships: state.friendships.filter((f) => f.id !== id),
    })),

  setFriendProfiles: (friendProfiles) =>
    set({ friendProfiles: { ...friendProfiles } }),

  mergeFriendProfiles: (profiles) =>
    set((state) => {
      if (profiles.length === 0) return state;
      const nextProfiles = { ...state.friendProfiles };
      for (const profile of profiles) {
        nextProfiles[profile.id] = profile;
      }
      return { friendProfiles: nextProfiles };
    }),

  setFeedEvents: (feedEvents) => set({ feedEvents: [...feedEvents] }),

  setFeedError: (feedError) => set({ feedError }),

  setInteractionsByEvent: (interactionsByEvent) =>
    set({ interactionsByEvent: { ...interactionsByEvent } }),

  setEventInteractions: (eventId, interactions) =>
    set((state) => ({
      interactionsByEvent: {
        ...state.interactionsByEvent,
        [eventId]: {
          likeCount: interactions.likeCount,
          likedByMe: interactions.likedByMe,
          comments: [...interactions.comments],
        },
      },
    })),

  setIsLoadingFriendships: (isLoadingFriendships) =>
    set({ isLoadingFriendships }),

  setIsLoadingFeed: (isLoadingFeed) => set({ isLoadingFeed }),

  setIsRefreshingFeed: (isRefreshingFeed) => set({ isRefreshingFeed }),

  setIsLoadingInteractions: (isLoadingInteractions) =>
    set({ isLoadingInteractions }),

  setLastFeedFetchedAt: (lastFeedFetchedAt) => set({ lastFeedFetchedAt }),

  clearSocialState: () =>
    set({
      friendships: [],
      friendProfiles: {},
      feedEvents: [],
      feedError: null,
      interactionsByEvent: {},
      isLoadingFriendships: false,
      isLoadingFeed: false,
      isRefreshingFeed: false,
      isLoadingInteractions: false,
      lastFeedFetchedAt: null,
    }),
}));
