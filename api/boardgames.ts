import type { IncomingMessage, ServerResponse } from 'node:http';

export interface BoardgameApiItem {
  id: string;
  title: string;
  releaseYear?: number;
  coverUrl?: string;
  subtitle?: string;
}

const BGG_USER_AGENT = 'Hoardex/1.0 (https://hoardex.app)';
const BGG_ORIGIN = 'https://boardgamegeek.com';
const MAX_QUERY_LENGTH = 120;
const UPSTREAM_TIMEOUT_MS = 8000;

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

function sanitizeSafeHttpsUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  const cleaned = stripControlChars(rawUrl);
  if (!cleaned) return undefined;
  const upgraded = cleaned.replace(/^http:\/\//i, 'https://');
  try {
    const parsed = new URL(upgraded);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractAttr(tag: string, attrName: string): string | undefined {
  const regex = new RegExp(`${attrName}=["']([^"']*)["']`, 'i');
  const match = regex.exec(tag);
  return match ? decodeXmlEntities(match[1]) : undefined;
}

function parseSearchItemsFromXml(xml: string): BoardgameApiItem[] {
  const items: BoardgameApiItem[] = [];
  const itemRegex = /<item\b([^>]*)>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && items.length < 8) {
    const attrs = match[1];
    const body = match[2];
    const id = extractAttr(attrs, 'id');
    if (!id || !/^\d+$/.test(id)) continue;

    const primaryNameMatch =
      /<name\b[^>]*type=["']primary["'][^>]*>/i.exec(body) ??
      /<name\b[^>]*>/i.exec(body);
    const title = primaryNameMatch
      ? extractAttr(primaryNameMatch[0], 'value') ?? 'Sin título'
      : 'Sin título';

    const yearMatch = /<yearpublished\b[^>]*>/i.exec(body);
    const yearRaw = yearMatch ? extractAttr(yearMatch[0], 'value') : undefined;
    const parsedYear = yearRaw ? Number.parseInt(yearRaw, 10) : Number.NaN;
    const releaseYear =
      Number.isInteger(parsedYear) && parsedYear > 0 ? parsedYear : undefined;

    items.push({
      id,
      title,
      releaseYear,
      subtitle: 'Juego de mesa',
    });
  }

  return items;
}

function parseThingDetailsFromXml(
  xml: string
): Record<string, Partial<BoardgameApiItem>> {
  const details: Record<string, Partial<BoardgameApiItem>> = {};
  const itemRegex = /<item\b([^>]*)>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const id = extractAttr(match[1], 'id');
    if (!id || !/^\d+$/.test(id)) continue;

    const body = match[2];
    const thumbMatch = /<thumbnail>([\s\S]*?)<\/thumbnail>/i.exec(body);
    const imageMatch = /<image>([\s\S]*?)<\/image>/i.exec(body);
    const rawCover = (thumbMatch?.[1] ?? imageMatch?.[1])?.trim();
    const coverUrl = sanitizeSafeHttpsUrl(rawCover);

    const minPlayersMatch = /<minplayers\b[^>]*>/i.exec(body);
    const maxPlayersMatch = /<maxplayers\b[^>]*>/i.exec(body);
    const minP = minPlayersMatch
      ? extractAttr(minPlayersMatch[0], 'value')
      : undefined;
    const maxP = maxPlayersMatch
      ? extractAttr(maxPlayersMatch[0], 'value')
      : undefined;

    const subtitle =
      minP && maxP
        ? minP === maxP
          ? `Juego de mesa · ${minP} jug.`
          : `Juego de mesa · ${minP}-${maxP} jug.`
        : undefined;

    details[id] = {
      coverUrl,
      subtitle,
    };
  }

  return details;
}

export async function fetchBoardgamesFromBgg(
  query: string,
  authHeader?: string
): Promise<BoardgameApiItem[]> {
  const cleanQuery = stripControlChars(query);
  if (!cleanQuery) {
    return [];
  }

  const searchUrl = new URL('/xmlapi2/search', BGG_ORIGIN);
  searchUrl.searchParams.set('query', cleanQuery);
  searchUrl.searchParams.set('type', 'boardgame');

  const safeClientAuth =
    authHeader && /^Bearer\s+[\w\-._~+/]+=*$/i.test(authHeader.trim())
      ? authHeader.trim()
      : '';
  const token =
    safeClientAuth ||
    (process.env.VITE_BGG_API_TOKEN
      ? `Bearer ${process.env.VITE_BGG_API_TOKEN.trim()}`
      : '');

  const headers: Record<string, string> = {
    'User-Agent': BGG_USER_AGENT,
    Accept: 'application/xml',
  };
  if (token) {
    headers.Authorization = token;
  }

  const searchRes = await fetch(searchUrl.toString(), {
    headers,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (!searchRes.ok) {
    throw new Error(`BGG search HTTP ${searchRes.status}`);
  }

  const searchXml = await searchRes.text();
  const baseItems = parseSearchItemsFromXml(searchXml);
  if (baseItems.length === 0) {
    return [];
  }

  try {
    const ids = baseItems.map((item) => item.id).join(',');
    const thingUrl = new URL('/xmlapi2/thing', BGG_ORIGIN);
    thingUrl.searchParams.set('id', ids);
    const thingRes = await fetch(thingUrl.toString(), {
      headers,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (thingRes.ok) {
      const thingXml = await thingRes.text();
      const detailsMap = parseThingDetailsFromXml(thingXml);
      return baseItems.map((item) => {
        const detail = detailsMap[item.id];
        if (!detail) return item;
        return {
          ...item,
          coverUrl: detail.coverUrl ?? item.coverUrl,
          subtitle: detail.subtitle ?? item.subtitle,
        };
      });
    }
  } catch {
    // Si thing?id=... falla o tarda, devolvemos los resultados base de /search
  }

  return baseItems;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const method = req.method?.toUpperCase() ?? 'GET';
  if (method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Método no permitido', items: [] });
    return;
  }

  const reqUrl = new URL(req.url ?? '/', 'http://localhost');
  const q = stripControlChars(reqUrl.searchParams.get('q') ?? '');

  if (!q) {
    sendJson(res, 200, { items: [] });
    return;
  }

  if (q.length > MAX_QUERY_LENGTH) {
    sendJson(res, 400, {
      error: `La búsqueda supera el límite máximo permitido (${MAX_QUERY_LENGTH} caracteres).`,
      items: [],
    });
    return;
  }

  try {
    const authHeader =
      typeof req.headers.authorization === 'string'
        ? req.headers.authorization
        : undefined;
    const items = await fetchBoardgamesFromBgg(q, authHeader);
    sendJson(
      res,
      200,
      { items },
      'public, s-maxage=3600, stale-while-revalidate=86400'
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Error al consultar BoardGameGeek';
    sendJson(res, 502, { error: message, items: [] });
  }
}
