# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.2` (`package.json` en `"0.9.2.2"`). Badge visible en `Header` y `AccountMenu`.
- **Seguridad y Storage (`0.9.2.0`):** Política de contraseñas (`passwordPolicy.ts`), sanitizador (`securitySanitizer.ts`), CSP estricta (`vercel.json` + `/theme-init.js`), APIs `/api/*` endurecidas, portadas en Supabase Storage `covers` (`coverUploadService.ts`, limpieza al borrar en `items.store.ts`), `supabase/security_hardening.sql` + `supabase/schema.sql`.
- **Perfiles públicos y Feed Social (`0.9.2.1` – `0.9.2.2`):**
  - **Perfil privado limpio (`PublicProfilePage.tsx`, `ProfileSettingsDialog.tsx`):** Eliminado el banner permanente de vista previa en perfil propio; aviso contextual mediante `toast.info` únicamente al cambiar el interruptor de público a privado.
  - **Orden cronológico y feed limpio (`feed.ts`, `useSocialFeed.ts`, `SocialPage.tsx`):** Colecciones públicas ordenadas de más reciente a más antigua (`sortItemsByRecent`), prioridad Amigos → Comunidad (`Comunidad`), lotes de Letterboxd `>= 3` agrupados en `letterboxd_batch` con tarjeta en abanico y modal explorador, scroll infinito de 15 en 15 (`IntersectionObserver`) y exclusión de eventos `achievement_unlocked` en el feed de Actividad (manteniendo logros en `/u/:username`).

## Decisiones de arquitectura (y su porqué)
- **Logros excluidos del feed social (`feed.ts` + `SocialPage.tsx`):** Mantiene el muro centrado en actividad de catálogo/ítems sin saturar el scroll, conservando intacta la vitrina de logros en `PublicProfilePage`.
- **Separación de interacciones en bloque Comunidad:** Las tarjetas `audience === 'community'` enlazan al perfil completo en lugar de exponer likes/comentarios restringidos por RLS a amigos.

## Errores a evitar
- **No bloquear `signIn`/OAuth con política de contraseña ni mutar stores Zustand directamente.**
- **No exportar constantes de UI desde `.tsx` (regla `react-refresh/only-export-components`) y usar `;` en PowerShell.**
