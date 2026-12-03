# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.1.3` (`package.json` en `"0.9.1"`). Incrementar 4.º dígito para correcciones y 3.º dígito para nuevas funciones antes de `1.0.0.0`. Badge visible en `Header` y `AccountMenu`.
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth Google/GitHub con `prompt: 'select_account'`, `/u/:username`, cuentas privadas, Storage `avatars`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed`, `/social`).
- **Etapa 3 + Fichas enriquecidas + Guardados:**
  - **Colección inteligente privada `Guardados` (`savedItems.store.ts`, `savedItemsSync.ts`, `SavedCollectionPage.tsx`, `/saved`):** Store independiente sincronizado en nube (`user_metadata` + tabla opcional `saved_items` en `supabase/schema.sql`), visibilidad automática en `HomePage` (`count > 0` / oculta al quedar en `0`), sub-colecciones canónicas únicas (`resolveSavedSubcollection`), aspecto personalizable (solo color e icono, nombre fijo `"Guardados"`), botón unificado en `SocialItemDetailModal` (`✓ Ya en tu colección` / `✓ En tus Guardados` / `Guardar en Guardados`) y promoción con filtro estricto de colecciones compatibles, estado, medias estrellas y reseña.
  - **Fichas enriquecidas (`SocialItemDetailModal`, `ItemDetailSheet`, `mediaDetailsService`, `api/translate.ts`):** Traducción bajo demanda al español (`/api/translate`), portada inmediata `eager`/`sync`, TMDB (`tagline`, dirección, reparto, `watch/providers` ES, `TMDB X / 10`), RAWG (`Metacritic` / `RAWG X / 5`), metadatos limpios en español en `ItemDetailSheet` y medias estrellas alineadas con `<clipPath>` en `StarRating`.
  - **Modo invitado (`authAwareStateStorage`) y móvil (`360px–393px`):** Persistencia condicionada a sesión, PWA + `safe-area-inset`, portadas Steam `600x900`.

## Decisiones de arquitectura (y su porqué)
- **Guardados aislado en `savedItems.store.ts` y `savedItemsSync.ts`:** Mantiene la privacidad y evita contaminar `useCollectionsStore`, estadísticas, XP o el muro social, sincronizando vía `auth.updateUser` + tabla `saved_items` opcional sin bloquear migraciones pendientes.
- **Traducción en `/api/translate` y media estrella SVG con `<clipPath>` (`useId()`):** Evita CORS en navegador y elimina el desalineado vertical en `StarRating`.

## Errores a evitar
- **No exportar utilidades desde `.tsx`:** Provoca avisos `react-refresh/only-export-components` en ESLint.
- **Evaluar `juegos de mesa` antes que `videojuegos` en `resolveSavedSubcollection`:** Evita falsos positivos con la palabra `juego`.
- **Encadenar en PowerShell con `;` en lugar de `&&`.**
