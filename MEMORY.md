# MEMORY.md — Hoardex

## Estado actual
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth Google/GitHub, `/u/:username`, cuentas privadas estilo Instagram, Storage `avatars`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed`, `/social`).
- **Etapa 3 + UX Móvil y Contraste:**
  - **Spec 010 + Notificaciones:** `feed_likes`, `feed_comments`, `useFeedInteractions`, `SocialFeedCard` con hilo colapsable, `useSocialFeed` (propio + amigos), `NotificationsMenu` con deep-link `/social?event=...` y cierre al clic fuera.
  - **Modo invitado sin persistencia (`authAwareStateStorage`):** Los stores solo persisten en `localStorage` con sesión o `hoardex-last-synced-user-id`; `HomePage` muestra banner de invitado.
  - **Plantillas y proveedores:** `"Películas y Series"` (`tmdbProvider` + fallback TVMaze), `musicbrainzProvider`, `bggProvider` (Wikidata SPARQL `wd:Q131436` + `wdt:P2339` + token opcional BGG).
  - **Pulido móvil (`360px–393px`) y contraste claro/oscuro:** `Header` con menú móvil `Sheet` (tarjeta ámbar en claro y botones con iconos tintados), fondo `#eceef2` con tarjetas blancas (`#ffffff`), `BackToCollectionsLink` táctil en vistas interiores, `CollectionCard` con tinte superior y contador en píldora, y pestañas segmentadas (`bg-zinc-200/80` + activa `bg-zinc-900`) en `SocialPage`.
- **Métricas globales:** 76 suites, tests 100% verde, 0 errores `tsc`, 0 `any`, 0 warnings lint, build limpio.

## Decisiones de arquitectura (y su porqué)
- **Controles compartidos en `Header` sin duplicar nodos:** `NotificationsMenu` y selector de tema se renderizan una vez y la navegación de escritorio usa `hidden md:*`, evitando duplicados en DOM/tests y manteniendo `360px` limpio.
- **`.collection-accent-title` con `color-mix`:** Garantiza contraste AA del color acento sobre blanco y oscuro sin hardcodear paletas.
- **`overflow-x: clip` en `html, body`:** Previene desbordamiento horizontal sin romper `sticky` en `Header`.

## Errores a evitar
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react`:** Envolver `<Button>` en `<Link>` o estilizar enlaces directamente.
- **Encadenar en PowerShell Windows:** Usar `;` en lugar de `&&`.
