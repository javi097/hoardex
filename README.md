# Hoardex

**Hoardex** es una aplicación web que he creado para llevar el control de mis colecciones personales en un solo sitio: videojuegos, libros, películas y series, discos, juegos de mesa o cualquier colección hecha a medida. Además de organizar pendientes y completados, incluye un sistema de progreso (niveles, rachas y logros), un resumen anual estilo *Wrapped* y un apartado social para compartir actividad con amigos.

🚀 **[Ver demo en vivo](https://hoardex-one.vercel.app)**

> Puedes entrar y probar toda la interfaz directamente en **Modo invitado** sin necesidad de crear cuenta (los datos viven solo en memoria durante esa visita y se limpian al recargar). Si quieres guardar tus colecciones en la nube y probar la parte social, puedes iniciar sesión con correo, **Google** o **GitHub**.

---

## Qué se puede hacer en la app

- **Gestión de colecciones e ítems:** incluye plantillas listas para empezar (*Videojuegos*, *Libros*, *Películas y Series*, *Juegos de mesa*, *Discos* y *Personalizada*). Cada colección permite definir sus propios estados (por ejemplo *Pendiente*, *En curso*, *Completado*), color de acento, icono, privacidad (pública o privada), valoraciones con estrellas, reseñas personales y filtros.
- **Búsqueda automática en catálogos externos:** al añadir un ítem, la app autocompleta título, año y portada conectándose a distintas APIs según el tipo de colección:
  - **Videojuegos:** RAWG API.
  - **Libros:** Open Library.
  - **Películas y Series:** TMDB (con fallback automático a TVMaze si no hay clave configurada).
  - **Discos:** MusicBrainz combinado con Cover Art Archive.
  - **Juegos de mesa:** catálogo estructurado de BoardGameGeek a través de Wikidata SPARQL (con soporte opcional para token oficial de BGG).
  - Además, siempre está disponible el alta manual por si algún título no aparece o falla una API externa.
- **Enfoque Local-First y sincronización en la nube:** la interfaz responde al instante trabajando sobre estado local con Zustand. Al iniciar sesión, sincroniza automáticamente tus colecciones, ítems y progreso con **Supabase** (PostgreSQL + Storage para avatares + políticas Row-Level Security).
- **Parte social y gamificación:**
  - Perfiles públicos o cuentas privadas estilo Instagram en `/u/:username`.
  - Buscador de usuarios, solicitudes de amistad y muro de actividad en `/social` con reacciones (*Me gusta*), comentarios cortos y centro de notificaciones en la cabecera.
  - Sistema de experiencia (XP idempotente al completar ítems o escribir reseñas), niveles, rachas diarias, logros, retos semanales y tarjeta resumen anual estilo *Hoardex Wrapped*.

---

## Tecnologías utilizadas

- **Frontend:** React 19, TypeScript (modo estricto, sin `any`), Vite y React Router.
- **Estilos y UI:** Tailwind CSS, componentes accesibles basados en Radix UI / Shadcn UI, Lucide Icons y notificaciones con Sonner (con modo claro y oscuro).
- **Estado:** Zustand.
- **Backend y autenticación:** Supabase (Auth con Email, Google y GitHub, PostgreSQL con RLS y Supabase Storage).
- **Testing:** Vitest y React Testing Library.
- **Despliegue:** Vercel (incluyendo función serverless para proxy opcional).

---

## Cómo arrancarlo en local

1. **Clonar el repositorio e instalar dependencias:**

   ```bash
   git clone <url-del-repositorio>
   cd hoardex
   npm install
   ```

2. **Configurar las variables de entorno:**

   Copia el archivo `.env.example` a `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

   Variables disponibles en `.env.local`:
   - `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`: necesarias si quieres activar el inicio de sesión, la sincronización en la nube y las funciones sociales (el esquema completo de tablas y políticas RLS está en `supabase/schema.sql`). Si las dejas vacías, la app funciona igualmente en local.
   - `VITE_RAWG_API_KEY` *(opcional)*: clave gratuita de RAWG para buscar videojuegos.
   - `VITE_TMDB_API_KEY` *(opcional)*: clave de TMDB para películas y series (si se deja vacía, usa TVMaze automáticamente).
   - `VITE_BGG_API_TOKEN` *(opcional)*: token de BoardGameGeek (si se deja vacío, busca juegos de mesa directamente en Wikidata/BGG sin clave).

3. **Levantar el servidor de desarrollo:**

   ```bash
   npm run dev
   ```

### Comandos principales

- `npm run dev` — Inicia el servidor local de Vite.
- `npm run test` — Ejecuta toda la batería de tests con Vitest.
- `npm run lint` — Pasa ESLint sobre el proyecto.
- `npx tsc --noEmit` — Comprueba el tipado de TypeScript.
- `npm run build` — Genera la build de producción en `dist/`.

---

## Qué he aprendido construyendo este proyecto

Hacer Hoardex desde cero me ha servido para enfrentarme a problemas muy distintos a los de un CRUD básico:

- **Sincronizar estado local con la nube sin mezclar cuentas:** diseñar el motor de sincronización entre Zustand y Supabase me obligó a pensar qué pasa cuando alguien prueba la app sin cuenta, cuando recarga la página o cuando dos usuarios distintos inician sesión en el mismo navegador, evitando pisar o filtrar colecciones entre cuentas.
- **Seguridad real en base de datos con RLS:** en lugar de confiar solo en ocultar cosas desde React, aprendí a escribir políticas *Row-Level Security* en PostgreSQL para que las colecciones privadas, las cuentas privadas con amigos aceptados, los *Me gusta* y los comentarios estén protegidos desde la propia base de datos.
- **Integrar APIs externas poco uniformes:** cada API devuelve los datos a su manera (JSON, XML, respuestas sin portada o con bloqueos CORS). Crear un patrón de adaptadores con un formato común y fallbacks automáticos me ayudó mucho a desacoplar la interfaz de los proveedores externos.
- **Separar la lógica pura y apoyarme en tests:** llevar los cálculos de XP, niveles, rachas, logros y construcción del feed a funciones puras (sin depender de React ni de `Date.now()`) hizo muchísimo más fácil escribir tests con Vitest y refactorizar con tranquilidad sin romper lo que ya funcionaba.
