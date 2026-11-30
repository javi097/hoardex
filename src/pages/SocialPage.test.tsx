import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SocialPage } from './SocialPage';
import type { User } from '@supabase/supabase-js';
import type {
  FeedEventInteractions,
  Friendship,
  SocialFeedEvent,
} from '@/interfaces/social.interface';

let mockUser: User | null = null;
let mockIsConfigured = true;
let mockFeedEvents: SocialFeedEvent[] = [];
let mockIsLoadingFeed = false;
let mockFeedError: string | null = null;
const mockRefreshFeed = vi.fn();
let mockAcceptedIds: string[] = [];
let mockPendingReceived: Friendship[] = [];
let mockInteractionsByEvent: Record<string, FeedEventInteractions> = {};
const mockToggleLike = vi.fn();
const mockAddComment = vi.fn().mockResolvedValue(true);
const mockDeleteComment = vi.fn().mockResolvedValue(true);

vi.mock('@/features/sync/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    isSupabaseConfigured: mockIsConfigured,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    signInWithOAuth: vi.fn(),
  }),
}));

vi.mock('@/features/sync/hooks/useSyncEngine', () => ({
  useSyncEngine: () => ({
    syncNow: vi.fn(),
    syncStatus: 'synced',
    syncError: null,
    lastSyncedAt: null,
  }),
}));

vi.mock('@/features/social/hooks/useFriendships', () => ({
  useFriendships: () => ({
    friendships: [],
    friendProfiles: {},
    isLoading: false,
    pendingReceivedRequests: mockPendingReceived,
    pendingSentRequests: [],
    acceptedFriendIds: mockAcceptedIds,
    refreshFriendships: vi.fn(),
    searchUsers: vi.fn().mockResolvedValue([]),
    sendFriendRequest: vi.fn(),
    acceptFriendRequest: vi.fn(),
    removeFriendship: vi.fn(),
  }),
}));

vi.mock('@/features/social/hooks/useSocialFeed', () => ({
  useSocialFeed: () => ({
    feedEvents: mockFeedEvents,
    isLoading: mockIsLoadingFeed,
    error: mockFeedError,
    refreshFeed: mockRefreshFeed,
  }),
}));

vi.mock('@/features/social/hooks/useFeedInteractions', () => ({
  useFeedInteractions: () => ({
    interactionsByEvent: mockInteractionsByEvent,
    isLoading: false,
    pendingLikeIds: new Set<string>(),
    toggleLike: mockToggleLike,
    addComment: mockAddComment,
    deleteComment: mockDeleteComment,
    refreshInteractions: vi.fn(),
  }),
}));

function renderSocialPage() {
  return render(
    <MemoryRouter>
      <SocialPage />
    </MemoryRouter>
  );
}

describe('SocialPage', () => {
  const sampleUser: User = {
    id: 'user-me',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    email: 'me@hoardex.app',
    phone: '',
    role: 'authenticated',
    updated_at: '2026-01-01T00:00:00Z',
  };

  const sampleEvent: SocialFeedEvent = {
    id: 'item_completed:itm-1',
    type: 'item_completed',
    timestamp: '2026-06-05T14:00:00Z',
    author: {
      id: 'friend-1',
      username: 'alex',
      displayName: 'Alex Gamer',
      avatarUrl: null,
      bio: null,
    },
    collection: {
      id: 'col-1',
      name: 'Videojuegos',
      icon: 'Gamepad2',
      accentColor: '#6366f1',
    },
    item: {
      id: 'itm-1',
      title: 'Bloodborne',
      rating: 5,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = null;
    mockIsConfigured = true;
    mockFeedEvents = [];
    mockIsLoadingFeed = false;
    mockFeedError = null;
    mockAcceptedIds = [];
    mockPendingReceived = [];
    mockInteractionsByEvent = {};
  });

  it('renders friendly guest invitation and opens AuthDialog on login click', () => {
    renderSocialPage();

    expect(screen.getByText('Conecta con otros coleccionistas')).toBeDefined();
    const loginButtons = screen.getAllByRole('button', {
      name: /iniciar sesión/i,
    });
    // Click en el botón del EmptyState
    fireEvent.click(loginButtons[loginButtons.length - 1]);

    expect(
      screen.getByRole('dialog', { name: /iniciar sesión/i })
    ).toBeDefined();
  });

  it('renders offline notice when Supabase is not configured', () => {
    mockIsConfigured = false;
    renderSocialPage();

    expect(screen.getByText('Conexión social no disponible')).toBeDefined();
    expect(
      screen.getByText(/tu catálogo local sigue funcionando al 100%/i)
    ).toBeDefined();
  });

  it('renders feed events, passes social interactions and refreshes feed when authenticated', async () => {
    mockUser = sampleUser;
    mockAcceptedIds = ['friend-1'];
    mockFeedEvents = [sampleEvent];
    mockInteractionsByEvent = {
      'item_completed:itm-1': {
        likeCount: 2,
        likedByMe: false,
        comments: [
          {
            id: 'c-1',
            targetEventId: 'item_completed:itm-1',
            targetOwnerId: 'friend-1',
            userId: 'user-me',
            content: '¡Brutal juego!',
            createdAt: '2026-06-05T15:00:00Z',
            author: {
              id: 'user-me',
              username: 'javi',
              displayName: 'Javi',
              avatarUrl: null,
              bio: null,
            },
          },
        ],
      },
    };

    renderSocialPage();

    expect(screen.getByText('Comunidad y Amigos')).toBeDefined();
    expect(screen.getByText('Bloodborne')).toBeDefined();
    expect(screen.getByText('Alex Gamer')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /me gusta \(2\)/i }));
    expect(mockToggleLike).toHaveBeenCalledWith(
      'item_completed:itm-1',
      'friend-1'
    );

    fireEvent.click(screen.getByRole('button', { name: /comentar \(1\)/i }));
    expect(screen.getByText('¡Brutal juego!')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar comentario' }));
    await waitFor(() => {
      expect(mockDeleteComment).toHaveBeenCalledWith(
        'item_completed:itm-1',
        'c-1'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /actualizar/i }));
    expect(mockRefreshFeed).toHaveBeenCalled();
  });

  it('shows loading skeleton while feed is loading', () => {
    mockUser = sampleUser;
    mockIsLoadingFeed = true;

    renderSocialPage();

    const skeleton = screen.getByRole('status', {
      name: /cargando actividad de amigos/i,
    });
    expect(skeleton.getAttribute('aria-busy')).toBe('true');
  });

  it('switches cleanly between Actividad, Amigos and Buscar tabs', () => {
    mockUser = sampleUser;
    mockPendingReceived = [
      {
        id: 'fr-1',
        requesterId: 'usr-2',
        addresseeId: 'user-me',
        status: 'pending',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
    ];

    renderSocialPage();

    // Feed vacío invita a buscar amigos
    expect(screen.getByText('Tu feed está tranquilo')).toBeDefined();

    // Cambiar a Amigos
    fireEvent.click(screen.getByRole('tab', { name: /amigos/i }));
    expect(screen.getByText('Solicitudes recibidas')).toBeDefined();

    // Cambiar a Buscar
    fireEvent.click(screen.getByRole('tab', { name: /buscar/i }));
    expect(
      screen.getByLabelText(/buscar usuarios por nombre o @username/i)
    ).toBeDefined();
  });
});
