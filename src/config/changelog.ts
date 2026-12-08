export interface ChangelogHighlight {
  title: string;
  description: string;
  emoji: string;
}

export interface ChangelogEntry {
  version: string;
  title: string;
  date: string;
  highlights: ChangelogHighlight[];
}

export const CHANGELOG_MIN_VERSION = '0.9.2.2' as const;
export const LAST_SEEN_VERSION_STORAGE_KEY = 'hoardex_last_seen_version' as const;

/**
 * Historial de novedades visible para usuarios finales, ordenado de la versión
 * más reciente a la más antigua (activo a partir de 0.9.2.2).
 */
export const APP_CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: '0.9.2.5',
    title: 'Importador de Goodreads, mejor buscador de libros y Social al instante',
    date: '6 dic 2026',
    highlights: [
      {
        emoji: '📚',
        title: 'Importa toda tu biblioteca desde Goodreads',
        description:
          'En tus colecciones de libros ahora puedes subir tu archivo CSV de Goodreads, elegir qué títulos quieres traer, conservar tus estrellas, reseñas y estantes, y conseguir portadas y fichas automáticamente. Cuando importes varios libros a la vez, se agruparán en una tarjeta apilada en Social.',
      },
      {
        emoji: '🔍',
        title: 'Buscador de libros mucho más completo',
        description:
          'Ahora buscamos primero en Google Books y usamos Open Library como respaldo automático, encontrando con facilidad novedades recientes y ediciones en español e inglés sin duplicados.',
      },
      {
        emoji: '🖼️',
        title: 'Portadas de libros corregidas',
        description:
          'Solucionamos el bloqueo que impedía ver algunas portadas de libros y limpiamos las imágenes para que carguen nítidas y sin bordes curvados.',
      },
      {
        emoji: '⚡',
        title: 'Muro Social más rápido y vivo',
        description:
          'Tus nuevos libros, juegos o reseñas en colecciones públicas llegan al instante al muro de tus amigos, y la pestaña Social se actualiza sola en segundo plano cada 30 segundos y al volver a la ventana.',
      },
      {
        emoji: '🔔',
        title: 'Notificaciones en tu móvil',
        description:
          'Ya puedes activar los avisos del móvil en Android y en iPhone o iPad (con la app añadida a tu pantalla de inicio) para enterarte al momento de nuevos «Me gusta», comentarios y solicitudes de amistad.',
      },
    ],
  },
  {
    version: '0.9.2.4',
    title: 'Más fluidez en comunidad, notificaciones y puntuaciones',
    date: '4 dic 2026',
    highlights: [
      {
        emoji: '✉️',
        title: 'Aviso de confirmación al registrarte',
        description:
          'Al crear tu cuenta con correo y contraseña verás un aviso claro con la dirección a la que hemos enviado el enlace de verificación y un recordatorio para revisar también la carpeta de spam.',
      },
      {
        emoji: '🔔',
        title: 'Notificaciones que recuerdan lo que ya leíste',
        description:
          'Las notificaciones que ya has visto no vuelven a saltar en rojo al volver otro día o al iniciar sesión de nuevo, y podrás consultar hasta 3 avisos anteriores ya leídos.',
      },
      {
        emoji: '❤️',
        title: 'Me gusta y comentarios en toda la comunidad',
        description:
          'Ahora puedes dar «Me gusta» y comentar también en las publicaciones de «Descubrir en la comunidad», no solo en las de tus amigos.',
      },
      {
        emoji: '⭐',
        title: 'Medias estrellas exactas y estados sin confusiones',
        description:
          'Tus puntuaciones como 4,5 estrellas se conservan tal cual las eliges al guardar, y cambiar un ítem de «Completado al 100%» a «Pendiente» actualiza su estado con total precisión.',
      },
      {
        emoji: '📱',
        title: 'Instala Hoardex también en iPhone y iPad',
        description:
          'Si entras desde iPhone o iPad, ahora también verás el botón «Instalar app» en el menú con una guía rápida de 3 pasos para añadirla a tu pantalla de inicio.',
      },
    ],
  },
  {
    version: '0.9.2.3',
    title: 'Instala Hoardex en Android y fichas completas en Letterboxd',
    date: '4 dic 2026',
    highlights: [
      {
        emoji: '📲',
        title: 'Instala Hoardex directamente en tu Android',
        description:
          'Ya puedes instalar Hoardex en tu teléfono o tablet Android como si fuera una app nativa, sin pasar por Google Play. Abre el menú de tu perfil y pulsa «Instalar app» para tenerla siempre a mano en tu pantalla de inicio.',
      },
      {
        emoji: '🎬',
        title: 'Fichas completas dentro de lotes de Letterboxd',
        description:
          'Al pulsar cualquier película dentro de una importación agrupada de Letterboxd vuelve a mostrarse su sinopsis en español, reparto y plataformas donde verla.',
      },
      {
        emoji: '🤝',
        title: 'Añade amigos desde su perfil',
        description:
          'Ahora puedes enviar o aceptar solicitudes de amistad directamente al visitar el perfil de cualquier usuario de la comunidad, sin tener que volver al buscador.',
      },
    ],
  },
  {
    version: '0.9.2.2',
    title: 'Social más limpio, lotes de Letterboxd y mejoras en tu perfil',
    date: '4 dic 2026',
    highlights: [
      {
        emoji: '✨',
        title: 'Muro social más limpio y fluido',
        description:
          'Ahora ves primero la actividad reciente de tus amigos y después nuevos descubrimientos de la comunidad, con scroll continuo y sin que los logros desbloqueados interrumpan el muro.',
      },
      {
        emoji: '🎬',
        title: 'Importaciones de Letterboxd agrupadas',
        description:
          'Si importas muchas películas de golpe, se muestran juntas en una sola publicación visual para no saturar el muro de tus amigos.',
      },
      {
        emoji: '🔖',
        title: 'Guardados más rápidos',
        description:
          'Puedes guardar recomendaciones directamente en tu lista de Guardados y saltar a verlas con un solo toque.',
      },
      {
        emoji: '🛡️',
        title: 'Perfiles más limpios y seguros',
        description:
          'Mejoramos el orden de tus colecciones públicas, la privacidad de tu perfil y la protección de tu cuenta.',
      },
    ],
  },
];

function parseVersionSegments(version: string): number[] | null {
  const trimmed = version.trim();
  if (!/^\d+(?:\.\d+){0,3}$/.test(trimmed)) {
    return null;
  }
  const parts = trimmed.split('.').map((part) => Number.parseInt(part, 10));
  while (parts.length < 4) {
    parts.push(0);
  }
  return parts;
}

/**
 * Compara dos versiones de hasta 4 segmentos numéricos (`0.9.2.2`, `0.9.3.0`, etc.).
 * Devuelve -1 si a < b, 0 si son iguales y 1 si a > b.
 */
export function compareAppVersions(a: string, b: string): number {
  const segA = parseVersionSegments(a);
  const segB = parseVersionSegments(b);

  if (!segA && !segB) return 0;
  if (!segA) return -1;
  if (!segB) return 1;

  for (let i = 0; i < 4; i += 1) {
    if (segA[i] < segB[i]) return -1;
    if (segA[i] > segB[i]) return 1;
  }

  return 0;
}

/**
 * Devuelve las entradas de novedades pendientes de ver ordenadas de más reciente
 * a más antigua, respetando la versión mínima 0.9.2.2 y acumulando todas las
 * versiones no vistas si el usuario llevaba tiempo sin entrar.
 */
export function getUnseenChangelogEntries(
  lastSeenVersion: string | null,
  currentVersion: string,
  entries: readonly ChangelogEntry[] = APP_CHANGELOG
): ChangelogEntry[] {
  if (compareAppVersions(currentVersion, CHANGELOG_MIN_VERSION) < 0) {
    return [];
  }

  const normalizedLastSeen =
    typeof lastSeenVersion === 'string' && parseVersionSegments(lastSeenVersion)
      ? lastSeenVersion.trim()
      : null;

  if (
    normalizedLastSeen &&
    compareAppVersions(normalizedLastSeen, currentVersion) >= 0
  ) {
    return [];
  }

  return entries
    .filter((entry) => {
      if (compareAppVersions(entry.version, CHANGELOG_MIN_VERSION) < 0) {
        return false;
      }
      if (compareAppVersions(entry.version, currentVersion) > 0) {
        return false;
      }
      if (normalizedLastSeen) {
        return compareAppVersions(entry.version, normalizedLastSeen) > 0;
      }
      return true;
    })
    .sort((a, b) => compareAppVersions(b.version, a.version));
}
