import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  compressImageFile,
  DEFAULT_MAX_RAW_IMAGE_BYTES,
  validateImageFile,
} from '@/utils/imageCompressor';

export const ALLOWED_AVATAR_MIME_TYPES = ALLOWED_IMAGE_MIME_TYPES;

export const MAX_AVATAR_FILE_SIZE_BYTES = DEFAULT_MAX_RAW_IMAGE_BYTES; // 3 MB

export interface AvatarValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Valida de forma pura el tipo MIME y el tamaño máximo (3 MB) de un archivo de avatar.
 */
export function validateAvatarFile(file: {
  type: string;
  size: number;
}): AvatarValidationResult {
  return validateImageFile(file, MAX_AVATAR_FILE_SIZE_BYTES);
}

/**
 * Recorta al centro en formato cuadrado y redimensiona un avatar usando <canvas> (máx. 400 px).
 * Exporta en formato image/webp con fallback a image/jpeg (o el archivo original si no hay soporte de canvas).
 */
export async function resizeAvatarToBlob(
  file: File,
  size = 400
): Promise<Blob> {
  return compressImageFile(file, {
    maxDimension: size,
    quality: 0.8,
    maxRawBytes: MAX_AVATAR_FILE_SIZE_BYTES,
    cropSquare: true,
  });
}

/**
 * Valida, redimensiona y sube el avatar del usuario al bucket público `avatars` de Supabase Storage.
 * Devuelve la URL pública con parámetro ?v= para invalidar la caché del navegador.
 */
export async function uploadUserAvatar(
  userId: string,
  file: File
): Promise<string> {
  const validation = validateAvatarFile(file);
  if (!validation.isValid) {
    throw new Error(validation.error ?? 'Archivo de avatar inválido.');
  }

  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase no está configurado para subir imágenes.');
  }

  const blob = await resizeAvatarToBlob(file, 400);
  const filePath = `${userId}/avatar.webp`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, blob, {
      upsert: true,
      contentType: blob.type || 'image/webp',
    });

  if (uploadError) {
    throw new Error(
      uploadError.message || 'No se pudo subir la imagen de perfil.'
    );
  }

  const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
  return `${data.publicUrl}?v=${Date.now()}`;
}
