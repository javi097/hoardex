# MEMORY.md — Hoardex

## Estado actual
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth Google/GitHub, `/u/:username`, cuentas privadas estilo Instagram, Storage `avatars`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed`, `/social`).
- **Etapa 3 + Modo Invitado + Proveedores completos:**
  - **Spec 010 + Notificaciones:** `feed_likes`, `feed_comments`, `useFeedInteractions`, `SocialFeedCard` con hilo colapsable, `useSocialFeed` (propio + amigos), `NotificationsMenu` con deep-link `/social?event=...` y cierre al clic fuera.
  - **Modo invitado sin persistencia (`authAwareStateStorage`):** Los stores de catálogo y gamificación solo leen/escriben en `localStorage` cuando hay usuario o `hoardex-last-synced-user-id`; en `HomePage` se muestra el banner informativo con acceso a `AuthDialog`.
  - **Plantillas y proveedores:** Sustituida `"Figuras"` por `"Películas y Series"` (`tmdbProvider` con fallback automático a TVMaze); añadidos `musicbrainzProvider` (MusicBrainz + Cover Art Archive) y `bggProvider` (`search` + `thing?id=...` con fallback seguro).
- **Métricas globales:** 76 suites y tests al 100%, 0 errores `tsc`, 0 `any`, 0 warnings lint, build limpio en `dist/`.

## Decisiones de arquitectura (y su porqué)
- **`StateStorage` condicional para invitado:** Evita contaminar `localStorage` en pruebas efímeras y habilita persistencia + sync al iniciar sesión.
- **Fallback automático en TMDB y BGG:** Garantiza búsquedas funcionales incluso sin `VITE_TMDB_API_KEY` (TVMaze) o ante bloqueos CORS en `thing?id=...`.
- **Coordinación singleton en hooks globales:** `useSyncEngine` y `useFriendships` usan control en módulo (`syncRuntime` / `socialRuntime`).

## Errores a evitar
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react`:** Envolver `<Button>` en `<Link>` o estilizar enlaces directamente.
- **Cuidar ancho en móvil (`375px`):** Compactar botones del `Header` (`w-8 sm:w-auto`) y usar popover `fixed inset-x-3` en móvil.
- **Encadenar en PowerShell Windows:** Usar `;` en lugar de `&&`.
