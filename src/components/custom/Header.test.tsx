import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { Header } from './Header';
import { useSocialStore } from '@/features/social/store/social.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import type { BeforeInstallPromptEvent } from '@/hooks/usePwaInstall';
import type { User } from '@supabase/supabase-js';

let mockUser: User | null = null;
let mockIsConfigured = true;

vi.mock('@/features/sync/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    isSupabaseConfigured: mockIsConfigured,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('@/features/sync/hooks/useSyncEngine', () => ({
  useSyncEngine: () => ({
    syncNow: vi.fn(),
    syncStatus: 'synced',
    lastSyncedAt: null,
  }),
}));

const sampleUser: User = {
  id: 'user-header',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
  email: 'tester@hoardex.app',
  phone: '',
  role: 'authenticated',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('Header', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = null;
    mockIsConfigured = true;
    useSocialStore.getState().clearSocialState();
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: false,
    });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  it('renders brand logo and navigation in guest mode', () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    expect(screen.getByText('Hoardex')).toBeDefined();
    const logoImg = screen.getByRole('img', { name: 'Hoardex' });
    expect(logoImg.getAttribute('src')).toBe('/logo-mark.png');
    expect(screen.getByTestId('header-version-badge').textContent).toBe(
      'BETA · v0.9.2.5'
    );
    expect(screen.getByRole('button', { name: /Iniciar sesión/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Ver Hoardex Wrapped/i })).toBeDefined();
    const socialLink = screen.getByRole('link', { name: /Social/i });
    expect(socialLink.getAttribute('href')).toBe('/social');
    expect(screen.queryByTestId('social-pending-badge')).toBeNull();
  });

  it('opens WhatsNewModal manually when clicking the BETA version badge', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    await user.click(screen.getByTestId('header-version-badge'));
    expect(screen.getByText('¿Qué hay de nuevo?')).toBeDefined();
    expect(screen.getByText('Muro social más limpio y fluido')).toBeDefined();
  });

  it('opens AuthDialog when clicking Iniciar sesión', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    const loginBtn = screen.getByRole('button', { name: /Iniciar sesión/i });
    await user.click(loginBtn);

    expect(
      screen.getByRole('dialog', { name: /Iniciar sesión/i })
    ).toBeDefined();
  });

  it('renders AccountMenu and hides Iniciar sesión when user is authenticated', () => {
    mockUser = sampleUser;

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /Iniciar sesión/i })).toBeNull();
    expect(
      screen.getByRole('button', { name: /Menú de cuenta/i })
    ).toBeDefined();
    expect(screen.getByText('tester@hoardex.app')).toBeDefined();
  });

  it('does not render Iniciar sesión button when Supabase is not configured', () => {
    mockIsConfigured = false;
    mockUser = null;

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /Iniciar sesión/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Ver Hoardex Wrapped/i })).toBeDefined();
  });

  it('opens WrappedDialog when clicking Wrapped button', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    const wrappedBtn = screen.getByRole('button', { name: /Ver Hoardex Wrapped/i });
    await user.click(wrappedBtn);

    expect(
      screen.getByRole('dialog', { name: /Hoardex Wrapped/i })
    ).toBeDefined();
  });

  it('displays pending friend requests badge on Social link when authenticated', () => {
    mockUser = sampleUser;
    useSocialStore.getState().setFriendships([
      {
        id: 'fr-1',
        requesterId: 'other-1',
        addresseeId: 'user-header',
        status: 'pending',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
      {
        id: 'fr-2',
        requesterId: 'other-2',
        addresseeId: 'user-header',
        status: 'pending',
        createdAt: '2026-06-02T00:00:00Z',
        updatedAt: '2026-06-02T00:00:00Z',
      },
    ]);

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    const badge = screen.getByTestId('social-pending-badge');
    expect(badge.textContent).toBe('2');
    expect(
      screen.getByRole('link', { name: /Social \(2 solicitudes pendientes\)/i })
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: /Notificaciones/i })
    ).toBeDefined();
  });

  it('opens mobile navigation sheet with gamification summary and main navigation links', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    const mobileTrigger = screen.getByRole('button', {
      name: /Abrir menú de navegación/i,
    });
    await user.click(mobileTrigger);

    const nav = screen.getByRole('navigation', { name: /Menú móvil/i });
    expect(nav).toBeDefined();
    expect(screen.getByText('Mis Colecciones')).toBeDefined();
    expect(screen.getByText(/Nv\. 1 · Iniciado/i)).toBeDefined();
    expect(screen.getByText(/Racha:/i)).toBeDefined();
    expect(screen.getByText(/Logros:/i)).toBeDefined();
    expect(screen.getByTestId('mobile-menu-version-badge').textContent).toBe(
      'BETA · v0.9.2.5'
    );
  });

  it('links mobile menu user header directly to /u/:username and labels Ver mi perfil', async () => {
    mockUser = sampleUser;
    useProfileStore.getState().setProfile({
      id: 'user-header',
      username: 'tester_pro',
      displayName: 'Tester Pro',
      avatarUrl: null,
      bio: null,
      isPublic: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    await user.click(
      screen.getByRole('button', { name: /Abrir menú de navegación/i })
    );

    const headerProfileLink = screen.getByRole('link', {
      name: /Ver mi perfil \(@tester_pro\)/i,
    });
    expect(headerProfileLink.getAttribute('href')).toBe('/u/tester_pro');
    expect(screen.getByRole('button', { name: /^Ver mi perfil$/i })).toBeDefined();
    expect(screen.queryByText('Ver mi perfil público')).toBeNull();
  });

  it('shows Instalar app on iOS when not standalone, opens IosInstallGuideModal on click, and hides it when standalone is true', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    });
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: false,
    });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    await user.click(
      screen.getByRole('button', { name: /Abrir menú de navegación/i })
    );

    const installBtn = screen.getByRole('button', { name: /Instalar app/i });
    expect(installBtn).toBeDefined();
    await user.click(installBtn);

    expect(
      screen.getByRole('heading', {
        name: /Instala Hoardex en tu iPhone o iPad/i,
      })
    ).toBeDefined();
    expect(screen.getByText(/Añadir a pantalla de inicio/i)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Entendido' }));

    unmount();

    // En modo standalone ya instalado, no debe mostrarse el botón "Instalar app"
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      value: true,
    });

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    await user.click(
      screen.getByRole('button', { name: /Abrir menú de navegación/i })
    );
    expect(screen.queryByRole('button', { name: /Instalar app/i })).toBeNull();
  });

  it('shows Instalar app in guest mode on Android without beforeinstallprompt, opens Android guide, and hides when standalone', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile',
    });

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    await user.click(
      screen.getByRole('button', { name: /Abrir menú de navegación/i })
    );

    const installBtn = screen.getByRole('button', { name: /Instalar app/i });
    expect(installBtn).toBeDefined();
    await user.click(installBtn);

    expect(
      screen.getByRole('heading', {
        name: /Instala Hoardex en tu Android/i,
      })
    ).toBeDefined();
    expect(screen.getByText(/Instalar aplicación/i)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Entendido' }));

    unmount();

    // En modo standalone ya instalado, no debe mostrarse el botón "Instalar app"
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(display-mode: standalone)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    await user.click(
      screen.getByRole('button', { name: /Abrir menú de navegación/i })
    );
    expect(screen.queryByRole('button', { name: /Instalar app/i })).toBeNull();
  });

  it('launches native prompt on Android in guest mode when beforeinstallprompt is available', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    const promptMock = vi.fn().mockResolvedValue(undefined);
    const installEvent = new Event(
      'beforeinstallprompt'
    ) as BeforeInstallPromptEvent;
    Object.defineProperty(installEvent, 'preventDefault', { value: vi.fn() });
    Object.defineProperty(installEvent, 'prompt', { value: promptMock });
    Object.defineProperty(installEvent, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted', platform: 'android' }),
    });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    await user.click(
      screen.getByRole('button', { name: /Abrir menú de navegación/i })
    );

    const installBtn = screen.getByRole('button', { name: /Instalar app/i });
    await user.click(installBtn);

    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('heading', { name: /Instala Hoardex en tu Android/i })
    ).toBeNull();
  });
});
