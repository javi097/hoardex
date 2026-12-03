export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const DEFAULT_MAX_RAW_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB

export interface ImageValidationResult {
  isValid: boolean;
  error?: string;
}

export interface CompressImageOptions {
  /** Dimensión máxima en píxeles (ancho o alto). Por defecto 800 px. */
  maxDimension?: number;
  /** Calidad de compresión entre 0 y 1. Por defecto 0.8. */
  quality?: number;
  /** Peso máximo del archivo original en bytes. Por defecto 3 MB. */
  maxRawBytes?: number;
  /** Si es true, recorta al centro en formato cuadrado 1:1 (útil para avatares). */
  cropSquare?: boolean;
}

/**
 * Valida de forma pura el tipo MIME (JPG, PNG o WebP) y el peso máximo (por defecto 3 MB).
 */
export function validateImageFile(
  file: { type: string; size: number },
  maxRawBytes: number = DEFAULT_MAX_RAW_IMAGE_BYTES
): ImageValidationResult {
  const isAllowedType = (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(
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

  if (file.size > maxRawBytes) {
    return {
      isValid: false,
      error: 'La imagen supera el límite máximo de 3 MB',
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
 * Valida, redimensiona mediante <canvas> manteniendo relación de aspecto (o recorte 1:1)
 * y comprime en image/webp (con respaldo image/jpeg) antes de subir o serializar.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<Blob | File> {
  const maxDimension = options.maxDimension ?? 800;
  const quality = options.quality ?? 0.8;
  const maxRawBytes = options.maxRawBytes ?? DEFAULT_MAX_RAW_IMAGE_BYTES;
  const cropSquare = options.cropSquare ?? false;

  const validation = validateImageFile(file, maxRawBytes);
  if (!validation.isValid) {
    throw new Error(validation.error ?? 'Archivo de imagen no válido.');
  }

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

  if (cropSquare) {
    const targetSize = Math.min(maxDimension, Math.max(1, maxDimension));
    const minSide = Math.min(srcWidth, srcHeight);
    const sx = (srcWidth - minSide) / 2;
    const sy = (srcHeight - minSide) / 2;

    canvas.width = targetSize;
    canvas.height = targetSize;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
  } else {
    const largestSide = Math.max(srcWidth, srcHeight);
    const scale = largestSide > maxDimension ? maxDimension / largestSide : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    canvas.width = targetWidth;
    canvas.height = targetHeight;
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  }

  const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
  if (webpBlob) {
    return webpBlob;
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (jpegBlob) {
    return jpegBlob;
  }

  return file;
}

/**
 * Convierte un Blob o File comprimido en Data URL lista para persistirse como portada local o sincronizada.
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('El navegador no soporta la lectura de archivos.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo convertir la imagen seleccionada.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Error al leer la imagen comprimida.'));
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Valida, comprime (máx. 800 px, 0.8 WebP) y convierte una imagen en Data URL.
 */
export async function compressImageToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const compressed = await compressImageFile(file, options);
  return blobToDataUrl(compressed);
}
