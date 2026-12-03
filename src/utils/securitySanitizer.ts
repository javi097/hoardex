const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i;
const BLOCKED_SCHEMES = ['javascript:', 'vbscript:', 'data:text/html'];

function stripControlChars(input: string, preserveNewlinesAndTabs: boolean): string {
  let result = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 127) continue;
    if (code < 32) {
      if (preserveNewlinesAndTabs && (code === 9 || code === 10 || code === 13)) {
        result += input[i];
      }
      continue;
    }
    result += input[i];
  }
  return result;
}

export interface SanitizeUrlOptions {
  allowDataImage?: boolean;
  allowBlobImage?: boolean;
  allowRelative?: boolean;
}

/**
 * Valida y normaliza una URL para bloquear esquemas peligrosos (`javascript:`,
 * `vbscript:`, `data:text/html`, SVG embebido o URLs protocol-relative).
 */
export function sanitizeSafeUrl(
  rawUrl: string | null | undefined,
  options: SanitizeUrlOptions = {}
): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;

  const cleaned = stripControlChars(rawUrl, false).trim();
  if (!cleaned) return undefined;

  const normalizedLower = cleaned.toLowerCase().replace(/\s+/g, '');
  for (const blocked of BLOCKED_SCHEMES) {
    if (normalizedLower.startsWith(blocked)) {
      return undefined;
    }
  }

  if (normalizedLower.startsWith('data:')) {
    if (options.allowDataImage && SAFE_DATA_IMAGE_REGEX.test(cleaned)) {
      return cleaned;
    }
    return undefined;
  }

  if (normalizedLower.startsWith('blob:')) {
    return options.allowBlobImage ? cleaned : undefined;
  }

  const allowRelative = options.allowRelative ?? true;
  if (
    allowRelative &&
    cleaned.startsWith('/') &&
    !cleaned.startsWith('//')
  ) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }

  return undefined;
}

/**
 * Comprueba si una URL es apta y segura para usarse como fuente de imagen.
 */
export function isSafeImageUrl(rawUrl: string | null | undefined): boolean {
  return Boolean(
    sanitizeSafeUrl(rawUrl, {
      allowDataImage: true,
      allowBlobImage: true,
      allowRelative: true,
    })
  );
}

/**
 * Valida URLs destinadas a enlaces externos (`<a href>`), exigiendo protocolo
 * explícito `https:` o `http:` y rechazando rutas relativas o `data:`.
 */
export function sanitizeExternalLinkUrl(
  rawUrl: string | null | undefined
): string | undefined {
  return sanitizeSafeUrl(rawUrl, {
    allowDataImage: false,
    allowRelative: false,
  });
}

/**
 * Normaliza texto plano de entrada o APIs externas eliminando caracteres de
 * control y posibles etiquetas HTML incrustadas.
 */
export function sanitizePlainText(
  rawText: string | null | undefined,
  maxLength?: number
): string {
  if (typeof rawText !== 'string') return '';

  const withoutScriptBlocks = rawText.replace(
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    ' '
  );
  const withoutHtmlTags = withoutScriptBlocks.replace(/<\/?[a-z][^>]*>/gi, '');
  const normalized = stripControlChars(withoutHtmlTags, true).trim();

  if (
    typeof maxLength === 'number' &&
    maxLength > 0 &&
    normalized.length > maxLength
  ) {
    return normalized.slice(0, maxLength).trim();
  }

  return normalized;
}
