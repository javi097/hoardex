# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.0` (`package.json` en `"0.9.2"`). Incrementar 4.º dígito para correcciones y 3.º dígito para nuevas funciones antes de `1.0.0.0`. Badge visible en `Header` y `AccountMenu`.
- **Etapa 2 & 3 completadas:** OAuth (`prompt: 'select_account'`), `/u/:username`, `/social`, colección privada inteligente `Guardados` (`/saved`, `savedItems.store.ts`, `savedItemsSync.ts`), fichas enriquecidas con traducción castellano (`/api/translate`) y medias estrellas SVG en `StarRating`.
- **Auditoría y endurecimiento integral (`0.9.2.0`):**
  - **Registro manual (`passwordPolicy.ts`, `AuthDialog.tsx`, `useAuth.ts`):** Doble verificación (`Confirmar contraseña` + toggle mostrar/ocultar) y política robusta (`validateStrongPassword`: ≥10 chars, mayúscula, minúscula, dígito, carácter especial) exclusiva del registro manual.
  - **Sanitización, CSP y Serverless (`securitySanitizer.ts`, `vercel.json`, `public/theme-init.js`, `api/*.ts`):** Anti-FOUC en `/theme-init.js` (`script-src 'self'` sin `'unsafe-inline'`), cabeceras de seguridad y CSP estricta, sanitización de URLs/texto y validación en `/api/*`.
  - **Portadas en Supabase Storage (`coverUploadService.ts`, `ItemForm.tsx`, `ItemDetailSheet.tsx`, `items.store.ts`):** Comprime a WebP (máx. 800 px) y sube a `covers/${userId}/${itemId}-${timestamp}.webp` cuando hay sesión activa (guardando solo URL pública en `items.cover_url`), con fallback Base64 en modo invitado y limpieza de huérfanos en Storage al borrar ítems.
  - **Supabase (`supabase/security_hardening.sql` + `supabase/schema.sql`):** RLS con `(select auth.uid())`, buckets `avatars` (2 MB) y `covers` (3 MB) restringidos por carpeta `auth.uid()` y MIME, e índices compuestos.

## Decisiones de arquitectura (y su porqué)
- **Política de contraseña en `passwordPolicy.ts` separada de `AuthDialog.tsx`:** Evita avisos `react-refresh/only-export-components` y permite validación pura compartida entre UI y `useAuth.signUp`.
- **Limpieza de portadas en `items.store.ts` (`removeItem` / `removeItemsByCollection`):** Centraliza el borrado en Storage (`deleteCoverFromStorage`) ante cualquier eliminación de ítem o colección.
- **Script anti-FOUC externo `/theme-init.js`:** Mantiene carga síncrona de tema oscuro sin `'unsafe-inline'` en `script-src`.

## Errores a evitar
- **No bloquear `signIn` ni OAuth con la política nueva de contraseña:** Mantener cuentas existentes funcionando con validación legacy en login (`minLength 6`).
- **En `useAuth.signUp`, comprobar `isSupabaseConfigured` antes que la política local:** Mantiene predecible el error de configuración en modo Local-First.
- **No exportar utilidades desde `.tsx` ni mutar stores Zustand directamente; en PowerShell encadenar con `;`.**
