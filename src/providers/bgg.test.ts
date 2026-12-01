import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bggProvider,
  buildBoardgamesSparqlQuery,
  buildCommonsThumbnailUrl,
  normalizeWikidataSparqlResults,
} from './bgg';

describe('bggProvider (Wikidata/BGG structured catalog + optional BGG token)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_BGG_API_TOKEN', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns empty array immediately when query is blank', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    expect(await bggProvider.search('')).toEqual([]);
    expect(await bggProvider.search('   ')).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('builds SPARQL query restricted strictly to board games (wd:Q131436) with BGG ID (wdt:P2339)', () => {
    const sparql = buildBoardgamesSparqlQuery('Zombicide "2nd"');
    expect(sparql).toContain('wdt:P31/wdt:P279* wd:Q131436');
    expect(sparql).toContain('wdt:P2339 ?bggId');
    expect(sparql).toContain('wdt:P287 ?designer');
    expect(sparql).toContain('wdt:P123 ?publisher');
    expect(sparql).toContain('wdt:P577 ?pubDate');
    expect(sparql).toContain('wdt:P18 ?image');
    expect(sparql).toContain('Zombicide \\"2nd\\"');
  });

  it('normalizes Commons image URLs and deduplicates SPARQL rows by bggId', () => {
    expect(
      buildCommonsThumbnailUrl(
        'http://commons.wikimedia.org/wiki/Special:FilePath/Catan%20box.jpg'
      )
    ).toBe(
      'https://commons.wikimedia.org/wiki/Special:FilePath/Catan%20box.jpg?width=400'
    );

    const results = normalizeWikidataSparqlResults({
      results: {
        bindings: [
          {
            bggId: { type: 'literal', value: '13' },
            itemLabel: { type: 'literal', value: 'Los colonos de Catán' },
            creatorLabel: { type: 'literal', value: 'Klaus Teuber' },
            pubDate: { type: 'literal', value: '1995-01-01T00:00:00Z' },
          },
          {
            // Fila duplicada del mismo bggId que aporta la imagen
            bggId: { type: 'literal', value: '13' },
            itemLabel: { type: 'literal', value: 'Los colonos de Catán' },
            image: {
              type: 'uri',
              value:
                'http://commons.wikimedia.org/wiki/Special:FilePath/Catan.jpg',
            },
          },
          {
            // Entidad sin bggId -> ignorada
            itemLabel: { type: 'literal', value: 'Videojuego ajeno' },
          },
        ],
      },
    });

    expect(results).toEqual([
      {
        externalId: '13',
        title: 'Los colonos de Catán',
        subtitle: 'Klaus Teuber',
        releaseYear: 1995,
        coverUrl:
          'https://commons.wikimedia.org/wiki/Special:FilePath/Catan.jpg?width=400',
        meta: {
          bggId: '13',
          source: 'wikidata',
          creator: 'Klaus Teuber',
        },
      },
    ]);
  });

  it('queries Wikidata SPARQL directly without calling Wikipedia or /api/boardgames when no BGG token is set', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: {
          bindings: [
            {
              bggId: { type: 'literal', value: '110327' },
              itemLabel: { type: 'literal', value: 'Zombicide' },
              creatorLabel: { type: 'literal', value: 'Raphaël Guiton' },
              pubDate: { type: 'literal', value: '2012-01-01T00:00:00Z' },
              image: {
                type: 'uri',
                value:
                  'http://commons.wikimedia.org/wiki/Special:FilePath/Zombicide.jpg',
              },
            },
          ],
        },
      }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const results = await bggProvider.search('Zombicide');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('https://query.wikidata.org/sparql?format=json');
    expect(calledUrl).not.toContain('wikipedia.org');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      externalId: '110327',
      title: 'Zombicide',
      subtitle: 'Raphaël Guiton',
      releaseYear: 2012,
      coverUrl:
        'https://commons.wikimedia.org/wiki/Special:FilePath/Zombicide.jpg?width=400',
    });
  });

  it('uses /api/boardgames with Bearer token when VITE_BGG_API_TOKEN is set and falls back to Wikidata on failure', async () => {
    vi.stubEnv('VITE_BGG_API_TOKEN', 'official-bgg-token');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          results: {
            bindings: [
              {
                bggId: { type: 'literal', value: '42' },
                itemLabel: { type: 'literal', value: 'Carcassonne' },
                creatorLabel: { type: 'literal', value: 'Klaus-Jürgen Wrede' },
                pubDate: { type: 'literal', value: '2000-01-01T00:00:00Z' },
              },
            ],
          },
        }),
      } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const results = await bggProvider.search('Carcassonne');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/boardgames?q=Carcassonne');
    expect(
      (fetchMock.mock.calls[0][1] as RequestInit).headers
    ).toEqual({ Authorization: 'Bearer official-bgg-token' });
    expect(fetchMock.mock.calls[1][0]).toContain(
      'https://query.wikidata.org/sparql?format=json'
    );
    expect(results[0].title).toBe('Carcassonne');
  });

  it('passes AbortSignal and re-throws AbortError cleanly', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal);
      return Promise.reject(
        new DOMException('The user aborted a request.', 'AbortError')
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      bggProvider.search('Dixit', { signal: controller.signal })
    ).rejects.toThrow('The user aborted a request.');
  });
});
