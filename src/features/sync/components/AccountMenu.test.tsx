import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { AccountMenu } from './AccountMenu';
import { useProfileStore } from '@/features/users/store/profile.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { LAST_SYNCED_USER_STORAGE_KEY } from '@/features/sync/hooks/useSyncEngine';
import type { User } from '@supabase/supabase-js';

const mockSignOut = vi.fn().mockResolvedValue(undefined);
const mockNavigate = vi.fn();
let mockUser: User | null = null;

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/features/sync/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    signOut: mockSignOut,
    signIn: vi.fn(),
    signUp: vi.fn(),
    isSupabaseConfigured: true,
  }),
}));

const sampleUser: User = {
  id: 'usr-123',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
  email: 'collector@hoardex.app',
  phone: '',
  role: 'authenticated',
  updated_at: '2026-01-01T00:00:00Z',
};

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('AccountMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = sampleUser;
    useProfileStore.getState().clearProfile();
    useCollectionsStore.setState({ collections: [] });
    useItemsStore.setState({ items: [] });
    useGamificationStore.getState().resetGamification();
    localStorage.removeItem(LAST_SYNCED_USER_STORAGE_KEY);
  });

  it('renders nothing when user is null (guest mode)', () => {
    mockUser = null;
    const { container } = renderWithRouter(<AccountMenu />);
    expect(container.firstChild).toBeNull();
  });

  it('renders trigger button when user is authenticated', () => {
    renderWithRouter(<AccountMenu />);

    const trigger = screen.getByRole('button', {
      name: /Menú de cuenta/i,
    });
    expect(trigger).toBeDefined();
    expect(screen.getByText('collector@hoardex.app')).toBeDefined();
  });

  it('renders profile displayName and username when available in store', () => {
    useProfileStore.getState().setProfile({
      id: 'usr-123',
      username: 'gamer_pro',
      displayName: 'Gamer Pro',
      avatarUrl: null,
      bio: null,
      isPublic: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    renderWithRouter(<AccountMenu />);
    expect(screen.getByText('Gamer Pro')).toBeDefined();
  });

  it('toggles dropdown menu displaying only user profile and session actions without sync chrome', async () => {
    useProfileStore.getState().setProfile({
      id: 'usr-123',
      username: 'gamer_pro',
      displayName: 'Gamer Pro',
      avatarUrl: null,
      bio: null,
      isPublic: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const user = userEvent.setup();
    renderWithRouter(<AccountMenu />);

    const trigger = screen.getByRole('button', {
      name: /Menú de cuenta/i,
    });
    await user.click(trigger);

    expect(screen.getByRole('menu')).toBeDefined();
    expect(screen.getByText('@gamer_pro')).toBeDefined();
    expect(
      screen.getByRole('menuitem', { name: /^Ver mi perfil$/i })
    ).toBeDefined();
    expect(
      screen.getByRole('menuitem', { name: /Editar perfil/i })
    ).toBeDefined();
    expect(
      screen.getByRole('menuitem', { name: /Cerrar sesión/i })
    ).toBeDefined();
    expect(
      screen.getByTestId('account-menu-version-badge').textContent
    ).toBe('BETA · v0.9.2.3');

    // Opciones técnicas de sincronización retiradas de la UI
    expect(
      screen.queryByRole('menuitem', { name: /Sincronizar ahora/i })
    ).toBeNull();
    expect(screen.queryByText(/Sincronizado/i)).toBeNull();
    expect(screen.queryByText(/Sincronizando/i)).toBeNull();
    expect(screen.queryByText(/Error de sincronización/i)).toBeNull();
    expect(screen.queryByText(/Modo local/i)).toBeNull();
  });

  it('navigates to /u/:username when clicking Ver mi perfil', async () => {
    useProfileStore.getState().setProfile({
      id: 'usr-123',
      username: 'alex',
      displayName: 'Alex',
      avatarUrl: null,
      bio: null,
      isPublic: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const user = userEvent.setup();
    renderWithRouter(<AccountMenu />);

    await user.click(
      screen.getByRole('button', { name: /Menú de cuenta/i })
    );

    const publicProfileBtn = screen.getByRole('menuitem', {
      name: /^Ver mi perfil$/i,
    });
    await user.click(publicProfileBtn);

    expect(mockNavigate).toHaveBeenCalledWith('/u/alex');
  });

  it('opens ProfileSettingsDialog when clicking Editar perfil', async () => {
    const user = userEvent.setup();
    renderWithRouter(<AccountMenu />);

    await user.click(
      screen.getByRole('button', { name: /Menú de cuenta/i })
    );

    const editProfileBtn = screen.getByRole('menuitem', {
      name: /Editar perfil/i,
    });
    await user.click(editProfileBtn);

    expect(screen.getByRole('dialog', { name: /Editar perfil/i })).toBeDefined();
  });

  it('triggers sign out and clears local catalog, gamification and last-synced-user-id', async () => {
    localStorage.setItem(LAST_SYNCED_USER_STORAGE_KEY, 'usr-123');
    useCollectionsStore.setState({
      collections: [
        {
          id: 'col-1',
          name: 'Juegos',
          icon: 'Gamepad2',
          accentColor: '#6366f1',
          provider: 'manual',
          statuses: [],
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    useItemsStore.setState({
      items: [
        {
          id: 'itm-1',
          collectionId: 'col-1',
          title: 'Hollow Knight',
          statusId: 'st-1',
          meta: {},
          xpAwarded: true,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    useGamificationStore.setState({ totalXp: 250 });

    const user = userEvent.setup();
    renderWithRouter(<AccountMenu />);

    await user.click(
      screen.getByRole('button', { name: /Menú de cuenta/i })
    );
    await user.click(screen.getByRole('menuitem', { name: /Cerrar sesión/i }));

    expect(mockSignOut).toHaveBeenCalled();
    expect(useCollectionsStore.getState().collections).toEqual([]);
    expect(useItemsStore.getState().items).toEqual([]);
    expect(useGamificationStore.getState().totalXp).toBe(0);
    expect(localStorage.getItem(LAST_SYNCED_USER_STORAGE_KEY)).toBeNull();
  });

  it('closes dropdown menu when clicking outside', async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <div>
        <div data-testid="outside">Fuera</div>
        <AccountMenu />
      </div>
    );

    const trigger = screen.getByRole('button', {
      name: /Menú de cuenta/i,
    });
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeDefined();

    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes dropdown menu when pressing Escape key', async () => {
    const user = userEvent.setup();
    renderWithRouter(<AccountMenu />);

    const trigger = screen.getByRole('button', {
      name: /Menú de cuenta/i,
    });
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeDefined();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
