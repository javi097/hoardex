# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.1.0` (`package.json` en `"0.9.1"`). Incrementar 4.º dígito para correcciones y 3.º dígito para nuevas funciones antes de `1.0.0.0`. Badge visible en `Header` y `AccountMenu`.
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth Google/GitHub con `prompt: 'select_account'`, `/u/:username`, cuentas privadas, Storage `avatars`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed`, `/social`).
- **Etapa 3 + UX Móvil, Contraste y Detalles Enriquecidos:**
  - **Spec 010 + Notificaciones:** `feed_likes`, `feed_comments`, `useFeedInteractions`, `SocialFeedCard`, `useSocialFeed`, `NotificationsMenu` (`/social?event=...`).
  - **Fichas enriquecidas en español (`SocialItemDetailModal`, `ItemDetailSheet`, `mediaDetailsService`, `api/translate.ts`):** Carga bajo demanda cacheada en memoria con traducción automática al castellano (`/api/translate` Google GTX + middleware Vite), portada inicial inmediata (`eager`/`sync`) precargada con `new Image()`, TMDB completo (`tagline`, dirección, reparto principal, `watch/providers` ES, nota `TMDB X / 10`), RAWG (`Metacritic` / `RAWG X / 5`), metadatos en español ocultando claves técnicas en `ItemDetailSheet`, medias estrellas alineadas con `<clipPath>` en `StarRating` y `+ Añadir a mi colección`.
  - **Modo invitado sin persistencia (`authAwareStateStorage`):** Persistencia local condicionada a sesión o `hoardex-last-synced-user-id`.
  - **Pulido móvil (`360px–393px`), PWA y portadas Steam/RAWG:** `Header` con `Sheet` móvil y `safe-area-inset`, `manifest.webmanifest`, cápsulas Steam `600x900` con `fallbackCoverUrl`.

## Decisiones de arquitectura (y su porqué)
- **Traducción bajo demanda en `/api/translate` (`api/translate.ts` + `vite.config.ts`):** Evita CORS de Google GTX en navegador, cachea respuestas en memoria y degrada al texto original sin bloquear la ficha.
- **Media estrella SVG en `StarRating.tsx` con `<clipPath>` único (`useId()`):** Unifica `viewBox="0 0 24 24"` y dimensiones (`shrink-0 block`) en todas las estrellas evitando el desalineado vertical entre `<span>` e `<svg>`.
- **`SocialItemDetailModal` con `DialogPrimitive.Content`:** Combina drawer inferior móvil y modal centrado escritorio sin colisiones de `tailwind-merge`.

## Errores a evitar
- **No exportar funciones utilitarias desde componentes `.tsx`:** Provoca avisos `react-refresh/only-export-components` en `eslint`.
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react` y encadenar en PowerShell con `;` en lugar de `&&`.**
