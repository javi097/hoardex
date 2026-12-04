# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.2` (`package.json` en `"0.9.2.2"`). Badge interactivo en `Header` que abre `WhatsNewModal`.
- **Seguridad y Storage (`0.9.2.0`):** Política de contraseñas (`passwordPolicy.ts`), sanitizador (`securitySanitizer.ts`), CSP estricta (`vercel.json` + `/theme-init.js`), APIs `/api/*` endurecidas, portadas en Supabase Storage `covers` (`coverUploadService.ts`, limpieza al borrar en `items.store.ts`), `supabase/security_hardening.sql` + `supabase/schema.sql`.
- **Perfiles, Social y Novedades (`0.9.2.1` – `0.9.2.2`):**
  - **Perfil privado limpio y muro social:** Sin banner permanente en perfil propio (`toast.info` al pasar a privado en `ProfileSettingsDialog`), orden cronológico público (`sortItemsByRecent`), prioridad Amigos → Comunidad, lotes de Letterboxd en tarjeta apilada (`letterboxd_batch`), scroll infinito de 15 en 15 y logros excluidos del muro.
  - **Popup de novedades (`src/config/changelog.ts`, `WhatsNewModal.tsx`, `App.tsx`, `Header.tsx`):** Registro desde `0.9.2.2` en lenguaje cercano; compara 4 segmentos (`getUnseenChangelogEntries`), acumula versiones no vistas y guarda `hoardex_last_seen_version` en `localStorage`.

## Decisiones de arquitectura (y su porqué)
- **Registro de novedades en `src/config/changelog.ts` desde `0.9.2.2`:** Al subir `APP_VERSION` en futuras entregas, añadir siempre una nueva entrada arriba del todo en `APP_CHANGELOG` en lenguaje amigable sin tecnicismos.
- **Separación de interacciones en bloque Comunidad:** Tarjetas `audience === 'community'` enlazan al perfil completo en lugar de exponer likes/comentarios restringidos por RLS.

## Errores a evitar
- **No bloquear `signIn`/OAuth con política de contraseña ni mutar stores Zustand directamente.**
- **No exportar constantes de UI desde `.tsx` (regla `react-refresh/only-export-components`) y usar `;` en PowerShell.**
