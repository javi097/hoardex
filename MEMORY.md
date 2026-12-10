# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.5` (`package.json` en `"0.9.2"`). Badge interactivo en `Header` que abre `WhatsNewModal`.
- **Estados personalizados (`src/features/collections/core/collectionStatuses.ts`):** `isCompletedStatus` / `isStatusCompleted` reconocen automáticamente variantes como `"Completado 100%"`, `"Completado al 100%"`, `"Terminado"`, `"Vista"` o `"Leído"` en progreso global, selectores, Wrapped, stats, logros y feed social, preservando intactos `statusId` y etiqueta.
- **Notificaciones nativas y PWA (`0.9.2.4` – `0.9.2.5`):** `useSystemNotifications` gestiona permisos explícitos en Android/Chromium e iOS/iPadOS (`standalone`) con botón `"Activar notificaciones en el móvil"` (`NotificationsMenu`, `AccountMenu`, `Header`), deduplicación por ID en `localStorage` y `notificationclick` en `public/sw.js`. `usePwaInstall` detecta plataforma (`ios`, `android`, `desktop`) y modo `standalone`, mostrando siempre `"Instalar app"` cuando `!isStandalone` (invitado o autenticado) con prompt nativo (`canNativeInstall`) o guía visual (`IosInstallGuideModal`) según plataforma.
- **Libros, Goodreads y Social (`0.9.2.5`):** `booksProvider` + proxy `api/books.ts` (Google Books principal con fallback Open Library), importador CSV de Goodreads (`GoodreadsImportDialog`) y `triggerPublicItemSyncNow` + polling silencioso cada 30 s en `useSocialFeed`.

## Decisiones de arquitectura (y su porqué)
- **`resolveItemStatus` estricto por ID + `isCompletedStatus` en lectura:** Evita sobreescribir o confundir `"Pendiente"` y `"Completado 100%"` al guardar, mientras computa métricas globales de finalización de forma uniforme.
- **`navigator.serviceWorker` con `/icon-192.png` y persistencia de IDs en `localStorage`:** Evita avisos duplicados y abre `/social` (o el hilo) al tocar la notificación desde Android o iOS PWA.
- **No exportar constantes de UI desde `.tsx` (regla `react-refresh/only-export-components`) y usar `;` en PowerShell.**
