import { describe, expect, it } from 'vitest';
import type { ProviderType } from '@/interfaces/collection.interface';
import { bggProvider } from './bgg';
import { getSearchProvider } from './index';
import { manualProvider } from './manual';
import { mockProvider } from './mock';
import { musicbrainzProvider } from './musicbrainz';
import { booksProvider } from '@/services/booksProvider';
import { rawgProvider } from './rawg';
import { tmdbProvider } from './tmdb';

describe('getSearchProvider', () => {
  it('resolves rawgProvider for type "rawg"', () => {
    const provider = getSearchProvider('rawg');
    expect(provider).toBe(rawgProvider);
  });

  it('resolves unified booksProvider for type "openLibrary"', () => {
    const provider = getSearchProvider('openLibrary');
    expect(provider).toBe(booksProvider);
  });

  it('resolves bggProvider for type "bgg"', () => {
    const provider = getSearchProvider('bgg');
    expect(provider).toBe(bggProvider);
  });

  it('resolves tmdbProvider for type "tmdb"', () => {
    const provider = getSearchProvider('tmdb');
    expect(provider).toBe(tmdbProvider);
  });

  it('resolves musicbrainzProvider for type "musicbrainz"', () => {
    const provider = getSearchProvider('musicbrainz');
    expect(provider).toBe(musicbrainzProvider);
  });

  it('resolves manualProvider for type "manual" and returns empty array on search', async () => {
    const provider = getSearchProvider('manual');
    expect(provider).toBe(manualProvider);

    const results = await provider.search('cualquier texto');
    expect(results).toEqual([]);
  });

  it('falls back safely to mockProvider for unknown provider types without using any', () => {
    const unknownType = 'unknown' as ProviderType;
    const provider = getSearchProvider(unknownType);
    expect(provider).toBe(mockProvider);
  });
});
