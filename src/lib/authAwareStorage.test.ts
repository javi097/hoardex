import { beforeEach, describe, expect, it } from 'vitest';
import type { User } from '@supabase/supabase-js';
import {
  LAST_SYNCED_USER_STORAGE_KEY,
  authAwareStateStorage,
  isSessionPersistenceEnabled,
} from './authAwareStorage';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';

const SAMPLE_USER: User = {
  id: 'usr-auth-1',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00Z',
  email: 'user@hoardex.app',
  phone: '',
  role: 'authenticated',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('authAwareStorage (guest mode without localStorage persistence)', () => {
  beforeEach(() => {
    localStorage.clear();
    useSyncStore.getState().resetSyncState();
    useCollectionsStore.setState({ collections: [] });
    useItemsStore.setState({ items: [] });
    useGamificationStore.getState().resetGamification();
  });

  it('does not read or write localStorage while in guest mode', () => {
    expect(isSessionPersistenceEnabled()).toBe(false);

    localStorage.setItem('hoardex-collections', '{"state":{"collections":[]}}');
    expect(authAwareStateStorage.getItem('hoardex-collections')).toBeNull();

    useCollectionsStore.getState().addCollection({
      id: 'col-guest',
      name: 'Colección Invitado',
      icon: 'Gamepad2',
      accentColor: '#6366f1',
      provider: 'manual',
      statuses: [{ id: 'st-1', label: 'Completado', isCompleted: true, order: 0 }],
      createdAt: '2026-12-01T10:00:00Z',
    });

    useItemsStore.getState().addItem({
      id: 'itm-guest',
      collectionId: 'col-guest',
      title: 'Zelda',
      statusId: 'st-1',
      meta: {},
      xpAwarded: false,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    });

    useGamificationStore
      .getState()
      .awardXp('add_item', 20, 'Prueba invitado', '2026-12-01T10:00:00Z');

    // Estado disponible en memoria durante la sesión de invitado
    expect(useCollectionsStore.getState().collections).toHaveLength(1);
    expect(useItemsStore.getState().items).toHaveLength(1);
    expect(useGamificationStore.getState().totalXp).toBe(20);

    // Sin escritura en localStorage para ninguno de los tres stores
    authAwareStateStorage.setItem('hoardex-test-key', 'value');
    expect(localStorage.getItem('hoardex-test-key')).toBeNull();
    expect(localStorage.getItem('hoardex-items')).toBeNull();
    expect(localStorage.getItem('hoardex-gamification')).toBeNull();
  });

  it('enables reading and writing localStorage when user is authenticated or lastSyncedUserId exists', () => {
    useSyncStore.getState().setUser(SAMPLE_USER);
    expect(isSessionPersistenceEnabled()).toBe(true);

    useCollectionsStore.getState().addCollection({
      id: 'col-auth',
      name: 'Colección Persistida',
      icon: 'Film',
      accentColor: '#ec4899',
      provider: 'tmdb',
      statuses: [{ id: 'st-1', label: 'Vista', isCompleted: true, order: 0 }],
      createdAt: '2026-12-01T10:00:00Z',
    });

    expect(localStorage.getItem('hoardex-collections')).toContain(
      'Colección Persistida'
    );

    // También habilitado al recargar si hoardex-last-synced-user-id está presente antes de hidratar auth
    useSyncStore.getState().setUser(null);
    expect(isSessionPersistenceEnabled()).toBe(false);

    localStorage.setItem(LAST_SYNCED_USER_STORAGE_KEY, 'usr-auth-1');
    expect(isSessionPersistenceEnabled()).toBe(true);
    expect(authAwareStateStorage.getItem('hoardex-collections')).toContain(
      'Colección Persistida'
    );
  });
});
