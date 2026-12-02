# MEMORY.md — Hoardex

## Estado actual
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth Google/GitHub, `/u/:username`, cuentas privadas estilo Instagram, Storage `avatars`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed`, `/social`).
- **Etapa 3 + UX Móvil y Contraste:**
  - **Spec 010 + Notificaciones:** `feed_likes`, `feed_comments`, `useFeedInteractions`, `SocialFeedCard` con hilo colapsable, `useSocialFeed` (propio + amigos), `NotificationsMenu` con deep-link `/social?event=...` y cierre al clic fuera.
  - **Modo invitado sin persistencia (`authAwareStateStorage`):** Los stores solo persisten en `localStorage` con sesión o `hoardex-last-synced-user-id`; `HomePage` muestra banner de invitado.
  - **Plantillas y proveedores:** `"Películas y Series"` (`tmdbProvider` + fallback TVMaze), `musicbrainzProvider`, `bggProvider` (Wikidata SPARQL `wd:Q131436` + `wdt:P2339` + token opcional BGG).
  - **Pulido móvil (`360px–393px`), iOS Safari y contraste claro/oscuro:** `Header` con menú móvil `Sheet` y `pt-[env(safe-area-inset-top)]`, `HomePage` con `pt-8`, formularios `text-base md:text-sm` sin `autoFocus` en `< 768px`, `signOut` inmediato (`scope: 'local'` + global no bloqueante, limpieza en memoria y redirección a `/`), fondo `#eceef2` con tarjetas blancas, `BackToCollectionsLink` táctil, `CollectionCard` con contador en píldora y `CollectionPage` con selector móvil de estado.
  - **PWA iOS/Android + safe-areas:** `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `favicon.svg` (`Layers`), `viewport-fit=cover` y `safe-area-inset` en `Header`, `SheetContent` y `NotificationsMenu`.
  - **Recompensas, feedback XP y avatar unificado:** catálogo puro `rewards.ts` (sin gastar XP) + pestaña *Recompensas* en `AchievementsPage`, animación CSS dorada + `navigator.vibrate?.(30)`, `formatWeekRangeLabel` (`Esta semana · ...`) y componente único `FramedAvatar`.
  - **Carátulas, Letterboxd y sincronización masiva:** `CoverImage` adaptativo; `ItemCard` con badges `z-20` y `★ X,5`; `letterboxdImporter.ts` (`.csv`/`.zip`, fecha `Date`, desempate `rowIndex * 1000` ms, ratings `0.5` protegidos al fusionar CSVs); `fetchMoviePoster`; `StarRating` en pasos de `0.5`; borrado atómico en lote por `collection_id` sin bloquear la UI, escudo anti-resurrección (`recentDeletedCols`/`recentDeletedItems` + `clearSyncedDeletions`), upsert/delete en chunks y Supabase Realtime (`postgres_changes` + `visibilitychange`).
- **Métricas globales:** 80 suites, 509 tests en verde, 0 errores `tsc`, 0 `any`, 0 warnings lint, build limpio.

## Decisiones de arquitectura (y su porqué)
- **Controles compartidos en `Header` sin duplicar nodos:** `NotificationsMenu` y selector de tema se renderizan una vez y la navegación de escritorio usa `hidden md:*`, evitando duplicados en DOM/tests y manteniendo `360px` limpio.
- **`.collection-accent-title` con `color-mix`:** Garantiza contraste AA del color acento sobre blanco y oscuro sin hardcodear paletas.
- **`overflow-x: clip` en `html, body`:** Previene desbordamiento horizontal sin romper `sticky` en `Header`.

## Errores a evitar
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react`:** Envolver `<Button>` en `<Link>` o estilizar enlaces directamente.
- **Encadenar en PowerShell Windows:** Usar `;` en lugar de `&&`.
