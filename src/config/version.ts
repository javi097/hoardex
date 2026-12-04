/**
 * Configuración centralizada de la versión y etapa actual de Hoardex.
 * Convención de versionado previo al lanzamiento 1.0.0.0:
 * - 4.º dígito (0.9.0.1, 0.9.0.2...): correcciones y ajustes menores.
 * - 3.º dígito (0.9.1.0, 0.9.2.0...): nuevas funcionalidades.
 */
export const APP_STAGE = 'BETA' as const;
export const APP_VERSION = '0.9.2.4' as const;
export const APP_VERSION_BADGE_LABEL = `${APP_STAGE} · v${APP_VERSION}` as const;
