import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { WhatsNewModal } from './WhatsNewModal';
import {
  APP_CHANGELOG,
  LAST_SEEN_VERSION_STORAGE_KEY,
  type ChangelogEntry,
} from '@/config/changelog';
import { APP_VERSION } from '@/config/version';
import App from '@/App';

describe('WhatsNewModal', () => {
  it('renders single version highlights and calls onAcknowledge + onOpenChange(false) on button click', () => {
    const onOpenChange = vi.fn();
    const onAcknowledge = vi.fn();

    render(
      <WhatsNewModal
        open={true}
        onOpenChange={onOpenChange}
        entries={APP_CHANGELOG}
        currentVersion="0.9.2.2"
        onAcknowledge={onAcknowledge}
      />
    );

    expect(screen.getByText('¿Qué hay de nuevo?')).toBeDefined();
    expect(screen.getByText('BETA · v0.9.2.2')).toBeDefined();
    expect(screen.getByText('Muro social más limpio y fluido')).toBeDefined();
    expect(screen.getByText('Importaciones de Letterboxd agrupadas')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '¡Genial, entendido!' }));
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('groups accumulated unseen versions cleanly with per-version headers', () => {
    const multiEntries: ChangelogEntry[] = [
      {
        version: '0.9.3.5',
        title: 'Mejoras visuales',
        date: '15 dic 2026',
        highlights: [
          {
            emoji: '🎨',
            title: 'Nuevo tema',
            description: 'Colores más nítidos.',
          },
        ],
      },
      {
        version: '0.9.3.0',
        title: 'Listas rápidas',
        date: '10 dic 2026',
        highlights: [
          {
            emoji: '⚡',
            title: 'Filtros instantáneos',
            description: 'Encuentra todo al instante.',
          },
        ],
      },
    ];

    render(
      <WhatsNewModal
        open={true}
        onOpenChange={vi.fn()}
        entries={multiEntries}
        currentVersion="0.9.3.5"
      />
    );

    expect(screen.getByText(/Versión 0\.9\.3\.5/i)).toBeDefined();
    expect(screen.getByText(/Versión 0\.9\.3\.0/i)).toBeDefined();
    expect(screen.getByText('Nuevo tema')).toBeDefined();
    expect(screen.getByText('Filtros instantáneos')).toBeDefined();
  });
});

describe('App automatic WhatsNewModal lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-opens after 400ms on first visit, persists APP_VERSION on acknowledge, and does not reopen afterwards', () => {
    const { unmount } = render(<App />);

    expect(screen.queryByText('¿Qué hay de nuevo?')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(450);
    });

    expect(screen.getByText('¿Qué hay de nuevo?')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '¡Genial, entendido!' }));
    expect(localStorage.getItem(LAST_SEEN_VERSION_STORAGE_KEY)).toBe(
      APP_VERSION
    );
    expect(screen.queryByText('¿Qué hay de nuevo?')).toBeNull();

    unmount();

    // Segunda carga: ya marcada como vista -> no vuelve a abrirse automáticamente
    render(<App />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByText('¿Qué hay de nuevo?')).toBeNull();
  });
});
