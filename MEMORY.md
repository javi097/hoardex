# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.3` (`package.json` en `"0.9.2"`). Badge interactivo en `Header` que abre `WhatsNewModal`.
- **Seguridad y Storage (`0.9.2.0`):** Política de contraseñas (`passwordPolicy.ts`), sanitizador (`securitySanitizer.ts`), CSP estricta (`vercel.json` + `/theme-init.js`), APIs `/api/*` endurecidas, portadas en Supabase Storage `covers` (`coverUploadService.ts`, limpieza al borrar en `items.store.ts`), `supabase/security_hardening.sql` + `supabase/schema.sql`.
- **Perfiles, Social y Novedades (`0.9.2.1` – `0.9.2.3`):** Sin banner permanente en perfil propio (`toast.info` al pasar a privado), orden cronológico público, prioridad Amigos → Comunidad, lotes de Letterboxd agrupados (`letterboxd_batch`) con enriquecimiento TMDB completo en `SocialItemDetailModal`, scroll infinito de 15 en 15, logros excluidos del muro y `WhatsNewModal` (`changelog.ts` desde `0.9.2.2`).
- **PWA instalable (`0.9.2.3`):** `public/manifest.webmanifest` (`standalone`, `#09090b`, `pwa-192x192.png`, `pwa-512x512.png`, `apple-touch-icon.png`), `public/sw.js` ligero sin cachear APIs ni Supabase (solo en `PROD`), y hook `usePwaInstall.ts` con «Instalar app» en `AccountMenu.tsx` y `Header.tsx`.

## Decisiones de arquitectura (y su porqué)
- **Estabilización de `targetKey` + `targetRef` en `SocialItemDetailModal.tsx`:** Evita que un re-render del componente padre con un nuevo objeto `target` aborte en vuelo el fetch de enriquecimiento TMDB al abrir ítems desde un lote de Letterboxd.
- **Service Worker sin caché de datos (`public/sw.js`):** Habilita la instalación nativa WebAPK en Android sin interferir con sesiones ni consultas en tiempo real de Supabase.

## Errores a evitar
- **No bloquear `signIn`/OAuth con política de contraseña ni mutar stores Zustand directamente.**
- **No exportar constantes de UI desde `.tsx` (regla `react-refresh/only-export-components`) y usar `;` en PowerShell.**
