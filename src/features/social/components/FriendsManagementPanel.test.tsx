import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { FriendsManagementPanel } from './FriendsManagementPanel';
import { useSyncStore } from '@/features/sync/store/sync.store';
import type { User } from '@supabase/supabase-js';
import type {
  Friendship,
  UserSearchResult,
} from '@/interfaces/social.interface';

const mockAcceptFriendRequest = vi.fn();
const mockRemoveFriendship = vi.fn();
let mockFriendships: Friendship[] = [];
let mockProfiles: Record<string, UserSearchResult> = {};
let mockReceived: Friendship[] = [];
let mockSent: Friendship[] = [];

vi.mock('../hooks/useFriendships', () => ({
  useFriendships: () => ({
    friendships: mockFriendships,
    friendProfiles: mockProfiles,
    isLoading: false,
    pendingReceivedRequests: mockReceived,
    pendingSentRequests: mockSent,
    acceptedFriendIds: [],
    refreshFriendships: vi.fn(),
    searchUsers: vi.fn(),
    sendFriendRequest: vi.fn(),
    acceptFriendRequest: mockAcceptFriendRequest,
    removeFriendship: mockRemoveFriendship,
  }),
}));

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('FriendsManagementPanel', () => {
  const currentUser: User = {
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

  beforeEach(() => {
    vi.clearAllMocks();
    useSyncStore.getState().setUser(currentUser);
    mockAcceptFriendRequest.mockResolvedValue({ success: true });
    mockRemoveFriendship.mockResolvedValue({ success: true });

    const reqReceived: Friendship = {
      id: 'fr-rec',
      requesterId: 'usr-laura',
      addresseeId: 'user-me',
      status: 'pending',
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
    };
    const reqSent: Friendship = {
      id: 'fr-sent',
      requesterId: 'user-me',
      addresseeId: 'usr-marcos',
      status: 'pending',
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
    };
    const acceptedFriend: Friendship = {
      id: 'fr-acc',
      requesterId: 'user-me',
      addresseeId: 'usr-alex',
      status: 'accepted',
      createdAt: '2026-05-01T00:00:00Z',
      updatedAt: '2026-05-02T00:00:00Z',
    };

    mockFriendships = [reqReceived, reqSent, acceptedFriend];
    mockReceived = [reqReceived];
    mockSent = [reqSent];
    mockProfiles = {
      'usr-laura': {
        id: 'usr-laura',
        username: 'laura',
        displayName: 'Laura',
        avatarUrl: null,
        bio: null,
      },
      'usr-marcos': {
        id: 'usr-marcos',
        username: 'marcos',
        displayName: 'Marcos',
        avatarUrl: null,
        bio: null,
      },
      'usr-alex': {
        id: 'usr-alex',
        username: 'alex',
        displayName: 'Alex',
        avatarUrl: null,
        bio: null,
      },
    };
  });

  it('renders empty states when there are no requests or friends', () => {
    mockFriendships = [];
    mockReceived = [];
    mockSent = [];
    mockProfiles = {};

    renderWithRouter(<FriendsManagementPanel />);

    expect(
      screen.getByText(/no tienes solicitudes de amistad pendientes/i)
    ).toBeDefined();
    expect(
      screen.getByText(/no has enviado ninguna solicitud pendiente/i)
    ).toBeDefined();
    expect(screen.getByText('Aún no tienes amigos')).toBeDefined();
  });

  it('allows accepting and rejecting received requests and canceling sent requests', async () => {
    renderWithRouter(<FriendsManagementPanel />);

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /aceptar solicitud de laura/i })
      );
    });
    expect(mockAcceptFriendRequest).toHaveBeenCalledWith('fr-rec');

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /rechazar solicitud de laura/i })
      );
    });
    expect(mockRemoveFriendship).toHaveBeenCalledWith('fr-rec');

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /cancelar solicitud a marcos/i })
      );
    });
    expect(mockRemoveFriendship).toHaveBeenCalledWith('fr-sent');
  });

  it('links to friend public profile and confirms before removing a friend', async () => {
    renderWithRouter(<FriendsManagementPanel />);

    const profileLink = screen.getByRole('link', { name: '@alex' });
    expect(profileLink.getAttribute('href')).toBe('/u/alex');

    fireEvent.click(
      screen.getByRole('button', { name: /eliminar amigo alex/i })
    );

    // ConfirmDialog abierto
    expect(screen.getByRole('alertdialog')).toBeDefined();
    expect(
      screen.getByText(/¿seguro que quieres eliminar a alex de tu lista de amigos/i)
    ).toBeDefined();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^eliminar amigo$/i }));
    });
    expect(mockRemoveFriendship).toHaveBeenCalledWith('fr-acc');
  });
});
