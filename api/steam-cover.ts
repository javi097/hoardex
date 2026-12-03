import type { IncomingMessage, ServerResponse } from 'node:http';

interface SteamStoreSearchItem {
  id?: number;
  name?: string;
}

interface SteamStoreSearchResponse {
  items?: SteamStoreSearchItem[];
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Método no permitido' });
    return;
  }

  try {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost');
    const rawTitle = reqUrl.searchParams.get('title')?.trim() ?? '';

    if (!rawTitle) {
      sendJson(res, 200, { appId: null, coverUrl: null });
      return;
    }

    const endpoint = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
      rawTitle
    )}&l=spanish&cc=ES`;

    const response = await fetch(endpoint, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Hoardex/1.0 (https://hoardex.app)',
      },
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
        typeof item.name === 'string' &&
        normalizeTitle(item.name) === targetNorm
    );
    const chosen =
      exactMatch ?? items.find((item) => typeof item.id === 'number');

    if (!chosen || typeof chosen.id !== 'number') {
      sendJson(res, 200, { appId: null, coverUrl: null });
      return;
    }

    const appId = String(chosen.id);
    const coverUrl = `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`;

    sendJson(res, 200, { appId, coverUrl });
  } catch {
    sendJson(res, 200, { appId: null, coverUrl: null });
  }
}
