# MEMORY.md — Hoardex

## Estado actual
- **Versión actual (`src/config/version.ts`):** `BETA · v0.9.2.0` (`package.json` en `"0.9.2"`). Incrementar 4.º dígito para correcciones y 3.º dígito para nuevas funciones antes de `1.0.0.0`. Badge visible en `Header` y `AccountMenu`.
- **Etapa 2 & 3 completadas:** OAuth (`prompt: 'select_account'`), `/u/:username`, `/social`, colección privada inteligente `Guardados` (`/saved`, `savedItems.store.ts`, `savedItemsSync.ts`), fichas enriquecidas con traducción castellano (`/api/translate`) y medias estrellas SVG en `StarRating`.
- **Auditoría y endurecimiento integral de seguridad (`0.9.2.0`):**
  - **Registro manual (`passwordPolicy.ts`, `AuthDialog.tsx`, `useAuth.ts`):** Doble verificación (`Confirmar contraseña` + toggle mostrar/ocultar) y política robusta (`validateStrongPassword`: ≥10 chars, mayúscula, minúscula, dígito, carácter especial) aplicada exclusivamente al registro manual.
  - **Sanitización, CSP y Serverless (`securitySanitizer.ts`, `vercel.json`, `public/theme-init.js`, `api/*.ts`):** Anti-FOUC movido a `/theme-init.js` para habilitar `script-src 'self'` sin `'unsafe-inline'`; cabeceras `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` y CSP estricta con orígenes explícitos; sanitización de URLs de portada/avatar/enlaces (`javascript:`/`vbscript:`/`data:text/html` bloqueados); validación de método/longitud/SSRF y `AbortSignal.timeout` en `/api/*`.
  - **Supabase (`supabase/security_hardening.sql` + `supabase/schema.sql`):** RLS estricto con `(select auth.uid())`, aislamiento de colecciones/ítems privados, `saved_items` y gamificación privada ante terceros/`anon`, validación anti-IDOR en `items`, políticas de `avatars` restringidas a carpeta por usuario + MIME (`jpeg`/`png`/`webp`), e índices compuestos.

## Decisiones de arquitectura (y su porqué)
- **Política de contraseña en `passwordPolicy.ts` separada de `AuthDialog.tsx`:** Evita avisos `react-refresh/only-export-components` y permite validación pura compartida entre UI y `useAuth.signUp`.
- **Script anti-FOUC externo `/theme-init.js`:** Preserva la carga síncrona del tema oscuro sin FOUC permitiendo eliminar `'unsafe-inline'` de `script-src` en la CSP.
- **Toast overlay y Guardados aislados:** `Sonner` en `z-[9999]` con `stopPropagation`; `Guardados` aislado en `savedItems.store.ts` para no contaminar stats ni XP.

## Errores a evitar
- **No bloquear `signIn` ni OAuth con la política nueva de contraseña:** Mantener cuentas existentes funcionando con validación legacy en login (`minLength 6`).
- **En `useAuth.signUp`, comprobar `isSupabaseConfigured` antes que la política local:** Mantiene predecible el error de configuración en modo Local-First.
- **No exportar utilidades desde `.tsx` ni mutar stores Zustand directamente; en PowerShell encadenar con `;`.**
