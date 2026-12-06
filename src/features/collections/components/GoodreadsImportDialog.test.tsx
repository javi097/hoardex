import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GoodreadsImportDialog } from './GoodreadsImportDialog';
import type { Collection } from '@/interfaces/collection.interface';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';

const mockFetchBookMetadata = vi.fn();
const mockTriggerPublicItemSyncNow = vi.fn();

vi.mock('@/services/booksProvider', () => ({
  fetchBookMetadata: (...args: unknown[]) => mockFetchBookMetadata(...args),
}));

vi.mock('@/features/sync/hooks/useSyncEngine', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/features/sync/hooks/useSyncEngine')>();
  return {
    ...actual,
    triggerPublicItemSyncNow: (...args: unknown[]) =>
      mockTriggerPublicItemSyncNow(...args),
  };
});

const SAMPLE_COLLECTION: Collection = {
  id: 'col-books-1',
  name: 'Mis Lecturas',
  icon: 'BookOpen',
  accentColor: '#10b981',
  provider: 'openLibrary',
  isPublic: true,
  statuses: [
    { id: 'bk-pending', label: 'Pendiente', isCompleted: false, order: 0 },
    { id: 'bk-reading', label: 'Leyendo', isCompleted: false, order: 1 },
    { id: 'bk-completed', label: 'Leído', isCompleted: true, order: 2 },
  ],
  createdAt: '2026-01-01T00:00:00Z',
};

const GOODREADS_CSV_CONTENT = [
  'Book Id,Title,Author,ISBN,ISBN13,My Rating,Publisher,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Exclusive Shelf,My Review',
  '1,"Alchemised","SenLinYu","=""0593972708""","=""9780593972700""",5,"Del Rey",1024,2025,2025,2025/10/10,2025/09/25,read,"Brillante"',
  '2,"Dune","Frank Herbert","=""0441172717""","=""9780441172719""",0,"Ace",688,1965,1965,,2026/01/10,to-read,""',
].join('\n');

function createCsvFile(content: string, name = 'goodreads_library_export.csv'): File {
  const file = new File([content], name, { type: 'text/csv' });
  Object.defineProperty(file, 'text', {
    value: async () => content,
  });
  return file;
}

describe('GoodreadsImportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCollectionsStore.setState({ collections: [SAMPLE_COLLECTION] });
    useItemsStore.setState({ items: [] });
    useGamificationStore.getState().resetGamification();

    mockFetchBookMetadata.mockResolvedValue({
      externalId: 'gb-alchemised',
      title: 'Alchemised',
      coverUrl: 'https://books.google.com/alchemised.jpg',
      meta: {
        source: 'googleBooks',
        googleBooksId: 'gb-alchemised',
      },
    });
  });

  it('shows Goodreads guide, previews selectable books, imports checked ones and triggers public sync', async () => {
    render(
      <GoodreadsImportDialog
        open
        onOpenChange={vi.fn()}
        collection={SAMPLE_COLLECTION}
        existingItems={[]}
      />
    );

    expect(screen.getByText(/¿Cómo exportar tus datos de Goodreads\?/i)).toBeDefined();

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    fireEvent.change(fileInput, {
      target: { files: [createCsvFile(GOODREADS_CSV_CONTENT)] },
    });

    await waitFor(() => {
      expect(screen.getByText(/Alchemised/i)).toBeDefined();
      expect(screen.getByText(/Dune/i)).toBeDefined();
    });

    expect(screen.getByText('2 seleccionados')).toBeDefined();

    // Desmarcar Dune para importar únicamente Alchemised
    const duneCheckbox = screen.getByLabelText('Seleccionar Dune');
    fireEvent.click(duneCheckbox);
    expect(screen.getByText('1 seleccionados')).toBeDefined();

    const importBtn = screen.getByRole('button', { name: /Importar 1 libro/i });
    fireEvent.click(importBtn);

    await waitFor(() => {
      expect(screen.getByText(/¡Importación completada!/i)).toBeDefined();
    });

    const storedItems = useItemsStore.getState().items;
    expect(storedItems).toHaveLength(1);
    expect(storedItems[0].title).toBe('Alchemised');
    expect(storedItems[0].coverUrl).toBe('https://books.google.com/alchemised.jpg');
    expect(storedItems[0].meta.importSource).toBe('goodreads');

    expect(mockFetchBookMetadata).toHaveBeenCalledTimes(1);
    expect(mockTriggerPublicItemSyncNow).toHaveBeenCalledWith(SAMPLE_COLLECTION.id);
  });
});
