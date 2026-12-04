# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.4` (`package.json` en `"0.9.2"`). Badge interactivo en `Header` que abre `WhatsNewModal`.
- **Seguridad y Sync (`0.9.2.0` – `0.9.2.4`):** Política de contraseñas, sanitizador, CSP estricta, `covers` en Storage, `EmailVerificationModal` tras registro manual (`useAuth.requiresEmailConfirmation`), sync silencioso si falta confirmar email o ante `42501` en `gamification_state`, y RLS/grants en `supabase/security_hardening.sql` (incluyendo `gamification_state`, `user_achievements` y comunidad en `feed_likes`/`feed_comments`).
- **Social y Notificaciones (`0.9.2.1` – `0.9.2.4`):** IDs de notificaciones leídas persistidos en `hoardex_read_notifications_${userId}` (`selectMenuNotifications` muestra todas las no leídas + máx. 3 leídas), "Me gusta" y comentarios habilitados también en «Descubrir en la comunidad», y botón de amistad en perfil público.
- **Catálogo y PWA (`0.9.2.3` – `0.9.2.4`):** `StarRating` sin sobrescritura de foco ni `-0.5` en teclado y pasos exactos `0.5` al guardar; resolución estricta de estados por ID en `collectionStatuses.ts` (evita confusión entre `"Completado al 100%"` y `"Pendiente"`); PWA instalable (`sw.js` + `manifest.webmanifest`) en Android/Chromium (`canInstall`) e iPhone/iPad (`isIosInstallable` + `IosInstallGuideModal`).

## Decisiones de arquitectura (y su porqué)
- **`isItemInCompletedStatus` separado de `xpAwarded`:** `xpAwarded` garantiza XP idempotente sin impedir que un ítem vuelva visualmente a `"Pendiente"`.
- **`hoardex_read_notifications_${userId}` por ID:** Independiente de `signOut` y reloj cliente/servidor para evitar reapariciones en rojo.

## Errores a evitar
- **No bloquear `signIn`/OAuth con política de contraseña ni mutar stores Zustand directamente.**
- **No usar `item.xpAwarded || status.isCompleted` ni coincidencia de texto parcial en estados personalizados.**
- **No exportar constantes de UI desde `.tsx` (regla `react-refresh/only-export-components`) y usar `;` en PowerShell.**
