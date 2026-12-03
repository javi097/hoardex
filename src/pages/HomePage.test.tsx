import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { User } from '@supabase/supabase-js';
import { HomePage } from './HomePage';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useSocialStore } from '@/features/social/store/social.store';
import { useSavedItemsStore } from '@/stores/savedItems.store';

let mockUser: User | null = null;

vi.mock('@/features/sync/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    isSupabaseConfigured: true,
    signIn: vi.fn(),
    signInWithPassword: vi.fn(),
    signInWithOAuth: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  }),
}));

const SAMPLE_USER: User = {
  id: 'usr-1',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
  email: 'javi@hoardex.app',
  phone: '',
  role: 'authenticated',
  updated_at: '2026-01-01T00:00:00Z',
};

function renderHomePage() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>
  );
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = null;
    useCollectionsStore.setState({ collections: [] });
    useItemsStore.setState({ items: [] });
    useSocialStore.getState().clearSocialState();
    useSavedItemsStore.getState().clearSavedItems();
  });

  it('shows guest mode notice banner and opens AuthDialog on button click when unauthenticated', () => {
    renderHomePage();

    expect(
      screen.getByText(
        /Estás en modo invitado: las colecciones e ítems que crees aquí no se guardarán al cerrar o recargar la página\./i
      )
    ).toBeDefined();

    const authBtn = screen.getByRole('button', {
      name: /Iniciar sesión o registrarse/i,
    });
    fireEvent.click(authBtn);

    expect(
      screen.getByRole('dialog', { name: /Iniciar sesión/i })
    ).toBeDefined();
  });

  it('hides guest mode notice banner when user is authenticated', () => {
    mockUser = SAMPLE_USER;
    renderHomePage();

    expect(
      screen.queryByRole('status', { name: /Aviso de modo invitado/i })
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Iniciar sesión o registrarse/i })
    ).toBeNull();
  });

  it('shows Guardados collection card automatically when >= 1 saved item exists and hides it when count reaches 0', () => {
    const { rerender } = renderHomePage();
    expect(screen.queryByText('Guardados')).toBeNull();

    useSavedItemsStore.getState().saveItem({
      title: 'Dune',
      coverUrl: 'https://example.com/dune.jpg',
      sourceCollectionName: 'Cine',
      provider: 'tmdb',
    });

    rerender(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    const savedLink = screen.getByRole('link', { name: /Guardados/i });
    expect(savedLink.getAttribute('href')).toBe('/saved');
    expect(screen.getByText('1 guardado')).toBeDefined();

    const savedId = useSavedItemsStore.getState().savedItems[0].id;
    useSavedItemsStore.getState().removeSavedItem(savedId);

    rerender(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );
    expect(screen.queryByText('Guardados')).toBeNull();
  });
});
