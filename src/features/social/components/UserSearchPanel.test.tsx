import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { UserSearchPanel } from './UserSearchPanel';
import { useSyncStore } from '@/features/sync/store/sync.store';
import type { User } from '@supabase/supabase-js';
import type {
  Friendship,
  UserSearchResult,
} from '@/interfaces/social.interface';

const mockSearchUsers = vi.fn();
const mockSendFriendRequest = vi.fn();
const mockAcceptFriendRequest = vi.fn();
const mockRemoveFriendship = vi.fn();
let mockFriendships: Friendship[] = [];

vi.mock('../hooks/useFriendships', () => ({
  useFriendships: () => ({
    friendships: mockFriendships,
    friendProfiles: {},
    isLoading: false,
    pendingReceivedRequests: [],
    pendingSentRequests: [],
    acceptedFriendIds: [],
    refreshFriendships: vi.fn(),
    searchUsers: mockSearchUsers,
    sendFriendRequest: mockSendFriendRequest,
    acceptFriendRequest: mockAcceptFriendRequest,
    removeFriendship: mockRemoveFriendship,
  }),
}));

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('UserSearchPanel', () => {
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

  const foundUsers: UserSearchResult[] = [
    {
      id: 'usr-none',
      username: 'elena',
      displayName: 'Elena Retro',
      avatarUrl: null,
      bio: 'Coleccionista de SNES',
    },
    {
      id: 'usr-sent',
      username: 'marcos',
      displayName: 'Marcos',
      avatarUrl: null,
      bio: null,
    },
    {
      id: 'usr-received',
      username: 'laura',
      displayName: 'Laura',
      avatarUrl: null,
      bio: null,
    },
    {
      id: 'usr-friend',
      username: 'alex',
      displayName: 'Alex',
      avatarUrl: null,
      bio: null,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    useSyncStore.getState().setUser(currentUser);
    mockFriendships = [
      {
        id: 'fr-sent',
        requesterId: 'user-me',
        addresseeId: 'usr-sent',
        status: 'pending',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
      {
        id: 'fr-received',
        requesterId: 'usr-received',
        addresseeId: 'user-me',
        status: 'pending',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
      {
        id: 'fr-accepted',
        requesterId: 'user-me',
        addresseeId: 'usr-friend',
        status: 'accepted',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
    ];
    mockSearchUsers.mockResolvedValue(foundUsers);
    mockSendFriendRequest.mockResolvedValue({ success: true });
    mockAcceptFriendRequest.mockResolvedValue({ success: true });
    mockRemoveFriendship.mockResolvedValue({ success: true });
  });

  it('submits search query and renders contextual buttons for all relationship statuses', async () => {
    renderWithRouter(<UserSearchPanel />);

    const input = screen.getByLabelText(/buscar usuarios por nombre o @username/i);
    fireEvent.change(input, { target: { value: 'a' } });

    const submitBtn = screen.getByRole('button', { name: /^buscar$/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Elena Retro')).toBeDefined();
    });

    expect(mockSearchUsers).toHaveBeenCalledWith('a');
    expect(screen.getByText('@elena')).toBeDefined();
    expect(screen.getByText('Coleccionista de SNES')).toBeDefined();

    // Estado 'none' -> Añadir amigo
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /añadir amigo/i }));
    });
    expect(mockSendFriendRequest).toHaveBeenCalledWith('usr-none');

    // Estado 'pending_sent' -> Solicitud enviada + Cancelar
    expect(screen.getByText('Solicitud enviada')).toBeDefined();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /cancelar solicitud a marcos/i })
      );
    });
    expect(mockRemoveFriendship).toHaveBeenCalledWith('fr-sent');

    // Estado 'pending_received' -> Aceptar y Rechazar
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^aceptar$/i }));
    });
    expect(mockAcceptFriendRequest).toHaveBeenCalledWith('fr-received');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^rechazar$/i }));
    });
    expect(mockRemoveFriendship).toHaveBeenCalledWith('fr-received');

    // Estado 'accepted' -> Amigos + enlace Ver perfil
    expect(screen.getByText('Amigos')).toBeDefined();
    const profileLink = screen.getByRole('link', { name: /ver perfil/i });
    expect(profileLink.getAttribute('href')).toBe('/u/alex');
  });

  it('shows empty state when search returns zero users and resets on clear', async () => {
    mockSearchUsers.mockResolvedValue([]);
    renderWithRouter(<UserSearchPanel />);

    const input = screen.getByLabelText(/buscar usuarios por nombre o @username/i);
    fireEvent.change(input, { target: { value: 'nadie' } });
    fireEvent.click(screen.getByRole('button', { name: /^buscar$/i }));

    await waitFor(() => {
      expect(screen.getByText('No se encontraron coleccionistas')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /limpiar búsqueda/i }));
    expect(screen.queryByText('No se encontraron coleccionistas')).toBeNull();
  });
});
