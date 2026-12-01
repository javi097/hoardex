import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  musicbrainzProvider,
  normalizeMusicBrainzReleaseGroup,
} from './musicbrainz';

describe('musicbrainzProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns empty array without fetching when query is blank', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await musicbrainzProvider.search('  ')).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalizes release-group with artist, year and Cover Art Archive front-250 URL', () => {
    const result = normalizeMusicBrainzReleaseGroup({
      id: 'rg-123',
      title: 'Discovery',
      'primary-type': 'Album',
      'first-release-date': '2001-03-12',
      'artist-credit': [{ name: 'Daft Punk' }],
    });

    expect(result).toEqual({
      externalId: 'mb:rg-123',
      title: 'Discovery',
      subtitle: 'Daft Punk · Album',
      releaseYear: 2001,
      coverUrl: 'https://coverartarchive.org/release-group/rg-123/front-250',
      meta: {
        musicbrainzId: 'rg-123',
        artist: 'Daft Punk',
        releaseType: 'Album',
      },
    });
  });

  it('queries MusicBrainz release-group API with User-Agent header', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        'release-groups': [
          {
            id: 'abc-456',
            title: 'OK Computer',
            'primary-type': 'Album',
            'first-release-date': '1997-05-21',
            'artist-credit': [{ artist: { name: 'Radiohead' } }],
          },
        ],
      }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const results = await musicbrainzProvider.search('OK Computer');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://musicbrainz.org/ws/2/release-group?query=OK%20Computer&fmt=json&limit=10'
    );
    expect((init.headers as Record<string, string>)['User-Agent']).toContain(
      'Hoardex'
    );

    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('OK Computer');
    expect(results[0].subtitle).toBe('Radiohead · Album');
    expect(results[0].releaseYear).toBe(1997);
    expect(results[0].coverUrl).toBe(
      'https://coverartarchive.org/release-group/abc-456/front-250'
    );
  });

  it('throws informative error on non-OK HTTP status', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    await expect(musicbrainzProvider.search('Abbey Road')).rejects.toThrow(
      /Error al consultar MusicBrainz/i
    );
  });
});
