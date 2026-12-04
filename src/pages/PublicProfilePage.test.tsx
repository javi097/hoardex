import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { toast } from 'sonner';
import { PublicProfilePage } from './PublicProfilePage';
import { useSyncStore } from '@/features/sync/store/sync.store';
import type { User } from '@supabase/supabase-js';
import type { PublicProfileData } from '@/interfaces/user.interface';
import type { Friendship } from '@/interfaces/social.interface';

let mockUsePublicProfileResult: {
  isLoading: boolean;
  notFound: boolean;
  isPrivate: boolean;
  isOwner: boolean;
  error: string | null;
  data: PublicProfileData | null;
  refetch: () => Promise<void>;
};

let mockFriendships: Friendship[] = [];
const mockSendFriendRequest = vi.fn();
const mockAcceptFriendRequest = vi.fn();

vi.mock('@/features/users/hooks/usePublicProfile', () => ({
  usePublicProfile: () => mockUsePublicProfileResult,
}));

vi.mock('@/features/social/hooks/useFriendships', () => ({
  useFriendships: () => ({
    friendships: mockFriendships,
    friendProfiles: {},
    isLoading: false,
    pendingReceivedRequests: [],
    pendingSentRequests: [],
    acceptedFriendIds: [],
    refreshFriendships: vi.fn(),
    searchUsers: vi.fn().mockResolvedValue([]),
    sendFriendRequest: mockSendFriendRequest,
    acceptFriendRequest: mockAcceptFriendRequest,
    removeFriendship: vi.fn(),
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

function renderProfilePage(initialUrl = '/u/alex') {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Routes>
        <Route path="/u/:username" element={<PublicProfilePage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('PublicProfilePage', () => {
  const samplePublicData: PublicProfileData = {
    profile: {
      id: 'usr-alex',
      username: 'alex',
      displayName: 'Alex Coleccionista',
      avatarUrl: 'https://example.com/alex.jpg',
      bio: 'Amante de los videojuegos RPG y libros de ciencia ficción.',
      isPublic: true,
      createdAt: '2025-05-10T12:00:00Z',
      updatedAt: '2025-05-10T12:00:00Z',
    },
    collections: [
      {
        id: 'col-1',
        name: 'Juegos RPG',
        description: 'Títulos favoritos de rol',
        icon: 'Gamepad2',
        accentColor: '#6366f1',
        provider: 'rawg',
        statuses: [
          { id: 'st-0', label: 'Pendiente', isCompleted: false, order: 0 },
          { id: 'st-1', label: 'Completado', isCompleted: true, order: 1 },
        ],
        isPublic: true,
        createdAt: '2025-05-10T12:00:00Z',
        updatedAt: '2025-05-10T12:00:00Z',
      },
      {
        id: 'col-2',
        name: 'Libros Sci-Fi',
        description: 'Colección de novela fantástica',
        icon: 'BookOpen',
        accentColor: '#10b981',
        provider: 'openLibrary',
        statuses: [
          { id: 'st-2', label: 'Leído', isCompleted: true, order: 0 },
        ],
        isPublic: true,
        createdAt: '2025-05-11T12:00:00Z',
        updatedAt: '2025-05-11T12:00:00Z',
      },
      {
        id: 'col-secret',
        name: 'Colección Privada Secreta',
        icon: 'Lock',
        accentColor: '#f43f5e',
        provider: 'manual',
        statuses: [],
        isPublic: false,
        createdAt: '2025-05-12T12:00:00Z',
        updatedAt: '2025-05-12T12:00:00Z',
      },
    ],
    items: [
      {
        id: 'itm-1',
        collectionId: 'col-1',
        title: 'Chrono Trigger',
        statusId: 'st-1',
        rating: 5,
        notes: 'Una obra maestra atemporal.',
        coverUrl: 'https://example.com/chrono.jpg',
        xpAwarded: true,
        meta: {},
        createdAt: '2025-05-10T12:00:00Z',
        updatedAt: '2025-05-10T12:00:00Z',
      },
      {
        id: 'itm-2',
        collectionId: 'col-2',
        title: 'Dune',
        statusId: 'st-2',
        rating: 5,
        coverUrl: 'https://example.com/dune.jpg',
        xpAwarded: true,
        meta: {},
        createdAt: '2025-05-11T12:00:00Z',
        updatedAt: '2025-05-11T12:00:00Z',
      },
      {
        id: 'itm-secret',
        collectionId: 'col-secret',
        title: 'Diario Secreto',
        statusId: 'none',
        xpAwarded: false,
        meta: {},
        createdAt: '2025-05-12T12:00:00Z',
        updatedAt: '2025-05-12T12:00:00Z',
      },
    ],
    gamification: {
      level: 4,
      levelTitle: 'Conservador de Reliquias',
      totalXp: 450,
      longestStreak: 12,
      unlockedAchievements: [
        {
          achievementId: 'first_item',
          unlockedAt: '2025-05-10T12:00:00Z',
        },
      ],
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useSyncStore.getState().resetSyncState();
    mockFriendships = [];
    mockSendFriendRequest.mockResolvedValue({ success: true });
    mockAcceptFriendRequest.mockResolvedValue({ success: true });
    mockUsePublicProfileResult = {
      isLoading: false,
      notFound: false,
      isPrivate: false,
      isOwner: false,
      error: null,
      data: samplePublicData,
      refetch: vi.fn(),
    };
  });

  it('renders loading skeleton with aria-busy="true" while fetching', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      isLoading: true,
      data: null,
    };

    renderProfilePage('/u/alex');

    const skeleton = screen.getByRole('status', {
      name: /cargando perfil público/i,
    });
    expect(skeleton).toBeDefined();
    expect(skeleton.getAttribute('aria-busy')).toBe('true');
  });

  it('renders 404 empty state when user is not found', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      isLoading: false,
      notFound: true,
      data: null,
    };

    renderProfilePage('/u/nonexistent');

    expect(screen.getByText('Coleccionista no encontrado')).toBeDefined();
    expect(
      screen.getByText(/no hemos podido encontrar ningún perfil registrado con el identificador @nonexistent/i)
    ).toBeDefined();
    expect(screen.getByRole('link', { name: /volver al inicio/i })).toBeDefined();
  });

  it('renders private profile empty state when profile is private and visitor is not owner', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      isLoading: false,
      isPrivate: true,
      isOwner: false,
      data: null,
    };

    renderProfilePage('/u/privateuser');

    expect(screen.getByText('Perfil privado')).toBeDefined();
    expect(
      screen.getByText(/el coleccionista ha decidido mantener su biblioteca oculta/i)
    ).toBeDefined();
  });

  it('renders owner private profile cleanly without preview banner while keeping Editar perfil action', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      isLoading: false,
      isPrivate: false,
      isOwner: true,
      data: {
        ...samplePublicData,
        profile: {
          ...samplePublicData.profile,
          isPublic: false,
        },
      },
    };

    renderProfilePage('/u/alex');

    expect(
      screen.queryByText(/vista previa de tu perfil \(privado para el resto del público\)/i)
    ).toBeNull();
    expect(screen.getByText('Alex Coleccionista')).toBeDefined();
    expect(screen.getAllByRole('button', { name: /editar perfil/i }).length).toBeGreaterThan(0);
  });

  it('renders private profile cleanly without owner preview banner when viewer is an accepted friend', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      isLoading: false,
      isPrivate: false,
      isOwner: false,
      data: {
        ...samplePublicData,
        profile: {
          ...samplePublicData.profile,
          isPublic: false,
        },
      },
    };

    renderProfilePage('/u/alex');

    expect(screen.getByText('Alex Coleccionista')).toBeDefined();
    expect(screen.getByText('Juegos RPG')).toBeDefined();
    expect(
      screen.queryByText(/vista previa de tu perfil/i)
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /editar perfil/i })).toBeNull();
  });

  it('renders full public profile with identity, stats, collections, and achievements', () => {
    renderProfilePage('/u/alex');

    // Identidad
    expect(screen.getByText('Alex Coleccionista')).toBeDefined();
    expect(screen.getByText('@alex')).toBeDefined();
    expect(screen.getByText(/amante de los videojuegos rpg/i)).toBeDefined();
    expect(screen.getByText(/coleccionista desde 2025/i)).toBeDefined();

    // Métricas de gamificación
    expect(screen.getByText('Nivel 4')).toBeDefined();
    expect(screen.getByText('Conservador de Reliquias')).toBeDefined();
    expect(screen.getByText('450')).toBeDefined();
    expect(screen.getByText('12')).toBeDefined();

    // Colecciones públicas
    expect(screen.getByText('Juegos RPG')).toBeDefined();
    expect(screen.getByText('Libros Sci-Fi')).toBeDefined();

    // Ítems de la primera colección
    expect(screen.getByText('Chrono Trigger')).toBeDefined();
    expect(screen.getByText(/una obra maestra atemporal/i)).toBeDefined();

    // Vitrina de logros
    expect(screen.getByText('Primer ejemplar')).toBeDefined();
  });

  it('isolates private collections completely from the view', () => {
    renderProfilePage('/u/alex');

    // Colección privada no debe aparecer en tabs ni en pantalla
    expect(screen.queryByText('Colección Privada Secreta')).toBeNull();
    expect(screen.queryByText('Diario Secreto')).toBeNull();
  });

  it('allows switching active collection tab to view its items', () => {
    renderProfilePage('/u/alex');

    const scifiTab = screen.getByRole('tab', { name: /Libros Sci-Fi/i });
    fireEvent.click(scifiTab);

    // Dune now shown
    expect(screen.getByText('Dune')).toBeDefined();
    expect(screen.getByText('Colección de novela fantástica')).toBeDefined();
  });

  it('copies profile URL to clipboard when clicking Compartir perfil', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextSpy,
      },
    });

    renderProfilePage('/u/alex');

    const shareBtn = screen.getByRole('button', { name: /compartir perfil/i });
    fireEvent.click(shareBtn);

    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith('Enlace al perfil copiado');
    });
  });

  it('displays visitor equipped frame, preset avatar and equipped title from public profile', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      isLoading: false,
      isPrivate: false,
      isOwner: false,
      data: {
        ...samplePublicData,
        profile: {
          ...samplePublicData.profile,
          equippedFrameId: 'frame_cyber',
          equippedTitleId: 'title_expert_curator',
          equippedPresetAvatarId: 'avatar_golden_vinyl',
        },
      },
    };

    renderProfilePage('/u/alex');

    expect(screen.getByText('Curador Experto')).toBeDefined();
    expect(screen.getByTestId('user-avatar').getAttribute('data-frame')).toBe(
      'frame_cyber'
    );
  });

  it('renders horizontal rawg covers with contain-blur in public profile item grid without cropping', () => {
    const { container } = renderProfilePage('/u/alex');
    const coverContainers = container.querySelectorAll('[data-fit-mode="contain-blur"]');
    expect(coverContainers.length).toBeGreaterThan(0);
  });

  it('opens enriched item detail modal when clicking item cover or title in public profile', async () => {
    renderProfilePage('/u/alex');

    const trigger = screen.getByRole('button', {
      name: /Ver detalles de Chrono Trigger/i,
    });
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeDefined();
    expect(dialog.textContent).toContain('Chrono Trigger');
    expect(dialog.textContent).toContain('Una obra maestra atemporal.');
  });

  it('sorts public collection items chronologically from newest to oldest', () => {
    mockUsePublicProfileResult = {
      ...mockUsePublicProfileResult,
      data: {
        ...samplePublicData,
        collections: [samplePublicData.collections[0]],
        items: [
          {
            id: 'itm-oldest',
            collectionId: 'col-1',
            title: 'Antiguo RPG',
            statusId: 'st-1',
            xpAwarded: true,
            meta: { source: 'letterboxd' },
            createdAt: '2024-01-10T12:00:00Z',
            updatedAt: '2024-01-10T12:00:00Z',
          },
          {
            id: 'itm-newest',
            collectionId: 'col-1',
            title: 'Reciente RPG',
            statusId: 'st-1',
            xpAwarded: true,
            meta: { source: 'letterboxd' },
            createdAt: '2026-06-20T12:00:02Z',
            updatedAt: '2026-06-20T12:00:02Z',
          },
          {
            id: 'itm-middle',
            collectionId: 'col-1',
            title: 'Intermedio RPG',
            statusId: 'st-1',
            xpAwarded: true,
            meta: { source: 'letterboxd' },
            createdAt: '2025-08-15T12:00:01Z',
            updatedAt: '2025-08-15T12:00:01Z',
          },
        ],
      },
    };

    const { container } = renderProfilePage('/u/alex');
    const headings = Array.from(container.querySelectorAll('article h3')).map(
      (el) => el.textContent?.trim()
    );

    expect(headings).toEqual(['Reciente RPG', 'Intermedio RPG', 'Antiguo RPG']);
  });

  it('shows only Compartir perfil when visitor is unauthenticated, and handles Añadir amigo -> Solicitud enviada and Aceptar solicitud -> Amigos when authenticated', async () => {
    // 1. Visitante no autenticado: solo Compartir perfil
    const { unmount } = renderProfilePage('/u/alex');
    expect(screen.getByRole('button', { name: /Compartir perfil/i })).toBeDefined();
    expect(screen.queryByRole('button', { name: /Añadir amigo/i })).toBeNull();
    unmount();

    // 2. Visitante autenticado sin relación: Añadir amigo -> Solicitud enviada
    const visitorUser: User = {
      id: 'usr-visitor',
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-01-01T00:00:00Z',
      email: 'visitor@hoardex.app',
      phone: '',
      role: 'authenticated',
      updated_at: '2026-01-01T00:00:00Z',
    };
    useSyncStore.getState().setUser(visitorUser);

    mockSendFriendRequest.mockImplementation(async () => {
      mockFriendships = [
        {
          id: 'fr-sent-1',
          requesterId: 'usr-visitor',
          addresseeId: 'usr-alex',
          status: 'pending',
          createdAt: '2026-12-04T12:00:00Z',
          updatedAt: '2026-12-04T12:00:00Z',
        },
      ];
      return { success: true };
    });

    const { rerender } = renderProfilePage('/u/alex');
    const addBtn = screen.getByRole('button', { name: /Añadir amigo/i });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(mockSendFriendRequest).toHaveBeenCalledWith('usr-alex');
    });

    rerender(
      <MemoryRouter initialEntries={['/u/alex']}>
        <Routes>
          <Route path="/u/:username" element={<PublicProfilePage />} />
        </Routes>
      </MemoryRouter>
    );

    const sentBtn = screen.getByRole('button', {
      name: /Solicitud enviada/i,
    }) as HTMLButtonElement;
    expect(sentBtn.disabled).toBe(true);

    // 3. Solicitud recibida pendiente -> Aceptar solicitud -> Amigos
    mockFriendships = [
      {
        id: 'fr-rec-1',
        requesterId: 'usr-alex',
        addresseeId: 'usr-visitor',
        status: 'pending',
        createdAt: '2026-12-04T12:00:00Z',
        updatedAt: '2026-12-04T12:00:00Z',
      },
    ];
    mockAcceptFriendRequest.mockImplementation(async () => {
      mockFriendships = [
        {
          id: 'fr-rec-1',
          requesterId: 'usr-alex',
          addresseeId: 'usr-visitor',
          status: 'accepted',
          createdAt: '2026-12-04T12:00:00Z',
          updatedAt: '2026-12-04T12:05:00Z',
        },
      ];
      return { success: true };
    });

    rerender(
      <MemoryRouter initialEntries={['/u/alex']}>
        <Routes>
          <Route path="/u/:username" element={<PublicProfilePage />} />
        </Routes>
      </MemoryRouter>
    );

    const acceptBtn = screen.getByRole('button', { name: /Aceptar solicitud/i });
    fireEvent.click(acceptBtn);

    await waitFor(() => {
      expect(mockAcceptFriendRequest).toHaveBeenCalledWith('fr-rec-1');
    });

    rerender(
      <MemoryRouter initialEntries={['/u/alex']}>
        <Routes>
          <Route path="/u/:username" element={<PublicProfilePage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('friendship-accepted-badge').textContent).toBe(
      'Amigos'
    );
  });
});
