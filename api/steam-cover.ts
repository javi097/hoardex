import type { IncomingMessage, ServerResponse } from 'node:http';

interface SteamStoreSearchItem {
  id?: number;
  name?: string;
}

interface SteamStoreSearchResponse {
  items?: SteamStoreSearchItem[];
}

const MAX_TITLE_LENGTH = 150;
const UPSTREAM_TIMEOUT_MS = 8000;
const STEAM_STORE_ORIGIN = 'https://store.steampowered.com';

function stripControlChars(raw: string): string {
  let result = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      result += raw[i];
    }
  }
  return result.trim();
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  cacheControl = 'no-store'
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cacheControl);
  res.end(JSON.stringify(body));
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const method = req.method?.toUpperCase() ?? 'GET';
  if (method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Método no permitido' });
    return;
  }

  try {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost');
    const rawTitle = stripControlChars(reqUrl.searchParams.get('title') ?? '');

    if (!rawTitle) {
      sendJson(res, 200, { appId: null, coverUrl: null });
      return;
    }

    if (rawTitle.length > MAX_TITLE_LENGTH) {
      sendJson(res, 400, {
        error: `El título supera el límite máximo permitido (${MAX_TITLE_LENGTH} caracteres).`,
        appId: null,
        coverUrl: null,
      });
      return;
    }

    const endpointUrl = new URL('/api/storesearch/', STEAM_STORE_ORIGIN);
    endpointUrl.searchParams.set('term', rawTitle);
    endpointUrl.searchParams.set('l', 'spanish');
    endpointUrl.searchParams.set('cc', 'ES');

    const response = await fetch(endpointUrl.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Hoardex/1.0 (https://hoardex.app)',
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!response.ok) {
      sendJson(res, 200, { appId: null, coverUrl: null });
      return;
    }

    const data = (await response.json()) as SteamStoreSearchResponse;
    const items = Array.isArray(data.items) ? data.items : [];
    const targetNorm = normalizeTitle(rawTitle);

    const exactMatch = items.find(
      (item) =>
        typeof item.id === 'number' &&
        Number.isInteger(item.id) &&
        item.id > 0 &&
        typeof item.name === 'string' &&
        normalizeTitle(item.name) === targetNorm
    );
    const chosen =
      exactMatch ??
      items.find(
        (item) =>
          typeof item.id === 'number' &&
          Number.isInteger(item.id) &&
          item.id > 0
      );

    if (!chosen || typeof chosen.id !== 'number') {
      sendJson(res, 200, { appId: null, coverUrl: null });
      return;
    }

    const appId = String(chosen.id);
    if (!/^\d+$/.test(appId)) {
      sendJson(res, 200, { appId: null, coverUrl: null });
      return;
    }

    const coverUrl = `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`;

    sendJson(
      res,
      200,
      { appId, coverUrl },
      'public, s-maxage=86400, stale-while-revalidate=604800'
    );
  } catch {
    sendJson(res, 200, { appId: null, coverUrl: null });
  }
}
