# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.5` (`package.json` en `"0.9.2"`). Badge interactivo en `Header` que abre `WhatsNewModal`.
- **Seguridad y Sync (`0.9.2.0` – `0.9.2.5`):** CSP estricta (`vercel.json` incluye `https://archive.org` y `https://books.googleusercontent.com` en `img-src`), RLS/grants en `supabase/security_hardening.sql`, y `triggerPublicItemSyncNow` en `useSyncEngine.ts` para propagar al instante altas/actualizaciones de ítems en colecciones públicas sin esperar al debounce de 1500 ms.
- **Social y Notificaciones (`0.9.2.1` – `0.9.2.5`):** `useSocialFeed` realiza polling silencioso cada 30 s solo en pestaña visible, refresco al recuperar foco (`focus` / `visibilitychange`) y botón manual (`isRefreshingFeed`). Tarjetas agrupadas en `feed.ts` y `SocialFeedCard` para lotes de Letterboxd (`>= 3`) y Goodreads (`goodreads_batch`, `>= 2`).
- **Libros y Goodreads (`0.9.2.5`):** `booksProvider` + proxy `api/books.ts` usan Google Books como proveedor principal (normalizando HTTPS y eliminando `&edge=curl`) con respaldo automático de `openLibraryProvider`. Importador CSV de Goodreads (`goodreadsCsvParser.ts` + `GoodreadsImportDialog`) con vista previa seleccionable y enriquecimiento de portadas.
- **Catálogo y PWA (`0.9.2.3` – `0.9.2.4`):** `StarRating` en pasos exactos de `0.5`; resolución estricta de estados por ID (`collectionStatuses.ts`); PWA instalable (`sw.js` + `manifest.webmanifest`) en Android/Chromium e iPhone/iPad (`IosInstallGuideModal`).

## Decisiones de arquitectura (y su porqué)
- **`openLibrary` redirigido a `booksProvider` en `src/providers/index.ts`:** Conserva el `ProviderType` existente en colecciones guardadas y sincronizadas sin migraciones destructivas.
- **`triggerPublicItemSyncNow` en puntos de mutación de ítems:** Evita romper el debounce de 1500 ms de colecciones privadas y acelera la visibilidad inmediata en el muro Social.
- **`isItemInCompletedStatus` separado de `xpAwarded`:** Garantiza XP idempotente sin impedir que un ítem vuelva visualmente a `"Pendiente"`.

## Errores a evitar
- **No bloquear `signIn`/OAuth con política de contraseña ni mutar stores Zustand directamente.**
- **No usar `item.xpAwarded || status.isCompleted` ni coincidencia de texto parcial en estados personalizados.**
- **No exportar constantes de UI desde `.tsx` (regla `react-refresh/only-export-components`) y usar `;` en PowerShell.**
