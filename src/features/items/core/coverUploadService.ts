import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  blobToDataUrl,
  compressImageFile,
  DEFAULT_MAX_RAW_IMAGE_BYTES,
  validateImageFile,
} from '@/utils/imageCompressor';

export const COVERS_BUCKET_NAME = 'covers';
export const MAX_COVER_DIMENSION = 800;
export const MAX_COVER_QUALITY = 0.8;
export const MAX_COVER_FILE_SIZE_BYTES = DEFAULT_MAX_RAW_IMAGE_BYTES; // 3 MB
export const ALLOWED_COVER_MIME_TYPES = ALLOWED_IMAGE_MIME_TYPES;

const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;

export interface UploadCoverOptions {
  itemId: string;
  userId?: string | null;
  timestamp?: number;
}

/**
 * Construye y valida la ruta segura dentro del bucket `covers`:
 * `${userId}/${itemId}-${timestamp}.webp`.
 */
export function buildCoverStoragePath(
  userId: string,
  itemId: string,
  timestamp: number
): string {
  const cleanUserId = userId.trim();
  const cleanItemId = itemId.trim();

  if (!SAFE_SEGMENT_REGEX.test(cleanUserId)) {
    throw new Error('Identificador de usuario inválido para subir la portada.');
  }

  if (!SAFE_SEGMENT_REGEX.test(cleanItemId)) {
    throw new Error('Identificador de ítem inválido para subir la portada.');
  }

  const safeTimestamp =
    Number.isFinite(timestamp) && timestamp > 0
      ? Math.trunc(timestamp)
      : Date.now();

  return `${cleanUserId}/${cleanItemId}-${safeTimestamp}.webp`;
}

/**
 * Extrae la ruta interna (`userId/archivo.webp`) si la URL pertenece al bucket
 * público `covers` de Supabase Storage; devuelve null para URLs externas o data:.
 */
export function extractCoverStoragePath(
  coverUrl: string | null | undefined
): string | null {
  if (typeof coverUrl !== 'string') return null;
  const trimmed = coverUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;

  try {
    const parsed = new URL(trimmed);
    const marker = `/storage/v1/object/public/${COVERS_BUCKET_NAME}/`;
    const markerIdx = parsed.pathname.indexOf(marker);
    if (markerIdx === -1) return null;

    const rawRelativePath = decodeURIComponent(
      parsed.pathname.slice(markerIdx + marker.length)
    );
    const segments = rawRelativePath.split('/').filter(Boolean);
    if (segments.length !== 2) return null;

    const [folderUserId, fileName] = segments;
    if (
      !SAFE_SEGMENT_REGEX.test(folderUserId) ||
      fileName.includes('..') ||
      !/^[a-zA-Z0-9_.-]+\.(?:webp|jpg|jpeg|png)$/i.test(fileName)
    ) {
      return null;
    }

    return `${folderUserId}/${fileName}`;
  } catch {
    return null;
  }
}

/**
 * Valida y comprime una portada a WebP (máx. 800 px):
 * - Si hay sesión activa (`userId`) y Supabase está configurado, la sube al bucket
 *   público `covers` bajo `${userId}/${itemId}-${timestamp}.webp` y devuelve su URL pública.
 * - En modo invitado (sin sesión o sin Supabase), devuelve `data:image/webp;base64,...`.
 */
export async function uploadCoverImage(
  file: File,
  options: UploadCoverOptions
): Promise<string> {
  const validation = validateImageFile(file, MAX_COVER_FILE_SIZE_BYTES);
  if (!validation.isValid) {
    throw new Error(validation.error ?? 'Archivo de portada inválido.');
  }

  const compressed = await compressImageFile(file, {
    maxDimension: MAX_COVER_DIMENSION,
    quality: MAX_COVER_QUALITY,
    maxRawBytes: MAX_COVER_FILE_SIZE_BYTES,
  });

  const cleanUserId = options.userId?.trim();
  if (cleanUserId && isSupabaseConfigured && supabase) {
    const filePath = buildCoverStoragePath(
      cleanUserId,
      options.itemId,
      options.timestamp ?? Date.now()
    );

    const { error: uploadError } = await supabase.storage
      .from(COVERS_BUCKET_NAME)
      .upload(filePath, compressed, {
        upsert: true,
        contentType: compressed.type || 'image/webp',
      });

    if (uploadError) {
      throw new Error(
        uploadError.message || 'No se pudo subir la portada al almacenamiento.'
      );
    }

    const { data } = supabase.storage
      .from(COVERS_BUCKET_NAME)
      .getPublicUrl(filePath);
    return data.publicUrl;
  }

  return blobToDataUrl(compressed);
}

/**
 * Elimina de Supabase Storage una portada alojada en el bucket `covers`
 * cuando se borra el ítem asociado, validando que pertenezca al usuario activo.
 */
export async function deleteCoverFromStorage(
  coverUrl: string | null | undefined,
  currentUserId?: string | null
): Promise<boolean> {
  const storagePath = extractCoverStoragePath(coverUrl);
  if (!storagePath || !isSupabaseConfigured || !supabase) {
    return false;
  }

  const cleanUserId = currentUserId?.trim();
  if (cleanUserId && !storagePath.startsWith(`${cleanUserId}/`)) {
    return false;
  }

  try {
    const { error } = await supabase.storage
      .from(COVERS_BUCKET_NAME)
      .remove([storagePath]);
    return !error;
  } catch {
    return false;
  }
}
