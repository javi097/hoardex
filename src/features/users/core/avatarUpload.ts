import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_AVATAR_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface AvatarValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Valida de forma pura el tipo MIME y el tamaño máximo de un archivo de avatar.
 */
export function validateAvatarFile(file: {
  type: string;
  size: number;
}): AvatarValidationResult {
  const isAllowedType = (ALLOWED_AVATAR_MIME_TYPES as readonly string[]).includes(
    file.type
  );

  if (!isAllowedType) {
    return {
      isValid: false,
      error: 'Formato no compatible. Usa una imagen JPG, PNG o WebP.',
    };
  }

  if (file.size <= 0) {
    return {
      isValid: false,
      error: 'El archivo seleccionado está vacío.',
    };
  }

  if (file.size > MAX_AVATAR_FILE_SIZE_BYTES) {
    return {
      isValid: false,
      error: 'La imagen supera el tamaño máximo permitido de 5 MB.',
    };
  }

  return { isValid: true };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob(
      (blob) => {
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof URL.createObjectURL !== 'function') {
      reject(new Error('El navegador no soporta la lectura local de imágenes.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    };

    img.src = objectUrl;
  });
}

/**
 * Recorta al centro en formato cuadrado y redimensiona un avatar usando <canvas>.
 * Exporta en formato image/webp con fallback a image/jpeg (o el archivo original si no hay soporte de canvas).
 */
export async function resizeAvatarToBlob(
  file: File,
  size = 256
): Promise<Blob> {
  if (typeof document === 'undefined') {
    return file;
  }

  const canvas = document.createElement('canvas');
  const ctx =
    typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;

  if (!ctx) {
    return file;
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    return file;
  }

  canvas.width = size;
  canvas.height = size;

  const minSide = Math.min(srcWidth, srcHeight);
  const sx = (srcWidth - minSide) / 2;
  const sy = (srcHeight - minSide) / 2;

  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.85);
  if (webpBlob) {
    return webpBlob;
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
  if (jpegBlob) {
    return jpegBlob;
  }

  return file;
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

  const blob = await resizeAvatarToBlob(file, 256);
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
