# Bitácora — tu diario social de cine

App tipo mezcla de Letterboxd (tracking de películas) + X (publicar, comentar, seguir gente).
Cada persona crea su cuenta, cataloga lo que ve, publica reseñas y sigue a otras cuentas para
ver sus publicaciones en un feed compartido.

Stack: **Node.js + Express + SQLite** (módulo `node:sqlite` integrado en Node, sin dependencias
nativas que compilar) en el backend, **HTML/CSS/JS vanilla** en el frontend, e integración con
**TMDB** para buscar películas y traer póster/sinopsis automáticamente.

## Funciones

- **Cuentas**: registro con nombre, usuario, correo y contraseña (hasheada con `crypto.scrypt`,
  nada de dependencias externas). Sesión por cookie httpOnly, dura 30 días.
- **Perfil**: foto (por URL), bio, y tus **4 películas favoritas** elegidas de tu catálogo.
- **Seguir gente**: busca usuarios desde "Personas" y agrégalos. Tu feed muestra tus posts +
  los de quienes sigues, con hora exacta de publicación.
- **Comentarios**: cada post del feed se puede comentar.
- **Publicar en un solo paso**: al añadir una película eliges su estado, la calificas
  (1 a 5 con medios puntos) y escribes la reseña todo junto — no hace falta añadir y luego
  volver a comentar por separado.
- **Estados**: `vista`, `por_ver` (watchlist) y `dropeada`.
- **Catálogo por cuenta**: cada usuario tiene su propio catálogo y watchlist, independientes.

## 1. Requisitos

- Node.js **22.13 o superior** (usa el SQLite integrado de Node, sin compilar nada nativo).
- Una API key gratuita de TMDB (opcional, solo para la búsqueda automática de pósters).

## 2. Instalación local

```bash
cd movie-diary
npm install
cp .env.example .env
```

Abre `.env` y pega tu API key de TMDB si quieres búsqueda automática (si no, usa "Añadir
manualmente" dentro del modal de añadir película):

```
TMDB_API_KEY=tu_api_key_aqui
PORT=3000
```

## 3. Correr localmente

```bash
npm start
```

Abre http://localhost:3000, crea tu cuenta y listo. `npm run dev` reinicia solo al guardar cambios.

## 4. Notas sobre la base de datos

- Es un solo archivo SQLite (`data.db`), se crea solo al primer arranque.
- **Migración automática**: si vienes de una versión anterior de este proyecto (sin cuentas,
  con estados `pendiente/viendo/vista`), al arrancar el servidor la base de datos se actualiza
  sola: se crean las tablas nuevas (usuarios, sesiones, seguidores, comentarios, favoritas) y
  las películas viejas se re-mapean (`pendiente`/`viendo` → `por_ver`, `vista` se mantiene).
  No pierdes tus datos.

## 5. Deploy

Un solo proceso Node que sirve API + archivos estáticos, corre en cualquier host con Node:

- **Railway / Render**: build `npm install`, start `npm start`, variable de entorno
  `TMDB_API_KEY` en el panel del servicio.
- **Fly.io**: `fly launch`, `fly secrets set TMDB_API_KEY=...`.
- **VPS propio**: `git clone`, `npm install`, `npm start` (idealmente con `pm2` o systemd,
  y nginx como reverse proxy si quieres HTTPS con dominio propio).

Como varias personas van a usar la misma instalación con cuentas reales, si haces deploy en
un host con filesystem efímero asegúrate de usar un volumen persistente para `data.db` — si
no, se borra en cada deploy y todos pierden sus cuentas y catálogos.

## 6. Estructura del proyecto

```
movie-diary/
├── server.js
├── src/
│   ├── db.js               # esquema SQLite + migracion automatica
│   ├── auth.js              # hash de contraseñas, sesiones, cookies
│   └── routes/
│       ├── auth.js          # registro, login, logout, /me
│       ├── users.js         # perfil publico, buscar, seguir, favoritas, editar perfil
│       ├── movies.js        # catalogo por usuario, alta combinada pelicula+reseña
│       ├── posts.js         # feed (yo + seguidos), comentarios
│       ├── comments.js      # eliminar comentario propio
│       └── tmdb.js          # proxy de busqueda a TMDB
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
└── data.db                  # se crea solo
```
