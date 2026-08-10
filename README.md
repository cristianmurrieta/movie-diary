# Bitácora — tu diario personal de cine

App web para catalogar las películas que ves (pendiente / viendo / vista), ponerles rating y
tags, y publicar comentarios tipo "post" sobre cada una en un feed estilo perfil.

Stack: **Node.js + Express + SQLite** (usando el módulo `node:sqlite` que ya viene integrado
en Node, sin dependencias nativas que compilar) en el backend, **HTML/CSS/JS vanilla** en el
frontend (sin build step), e integración con **TMDB** para buscar películas y traer
póster/sinopsis automáticamente.

## 1. Requisitos

- Node.js **22.13 o superior** (idealmente 24+) instalado en tu computadora. Esto es porque
  la app usa el SQLite integrado de Node (`node:sqlite`) para no depender de compilar nada
  nativo en tu máquina. Revisa tu versión con `node -v`.
- Una API key gratuita de TMDB (opcional, solo si quieres búsqueda automática de pósters).

## 2. Instalación local

```bash
cd movie-diary
npm install
cp .env.example .env
```

Abre `.env` y (opcional) pega tu API key de TMDB:

```
TMDB_API_KEY=tu_api_key_aqui
PORT=3000
```

Para conseguir la key gratis:
1. Crea una cuenta en https://www.themoviedb.org/
2. Ve a Configuración → API → https://www.themoviedb.org/settings/api
3. Genera una "API Read Access Token" (v4) o "API Key" (v3), cualquiera funciona.

> Si no configuras la key, la app funciona igual: solo usa el formulario "Añadir manualmente"
> dentro del modal de añadir película.

## 3. Correr localmente

```bash
npm start
```

Abre http://localhost:3000 en tu navegador. La base de datos se crea sola como `data.db` en
la carpeta del proyecto (SQLite, un solo archivo, no necesitas instalar ningún motor de BD aparte).

Para desarrollo con recarga automática al guardar cambios:

```bash
npm run dev
```

## 4. Cómo se usa

- **Perfil**: tu feed de posts, tipo diario. Puedes escribir un post general o ligado a una
  película desde el selector del composer. Arriba ves contadores de tu bitácora.
- **Catálogo**: grid de tus películas en formato ticket de cine. Filtra por texto, estado o tag.
  Click en una tarjeta abre el detalle donde puedes cambiar estado, poner rating (estrellas),
  editar tags y publicar posts específicos de esa película.
- **+ Añadir película**: busca en TMDB (trae póster y sinopsis automáticamente) o usa el
  formulario manual si prefieres cargar todo tú mismo.

## 5. Deploy

Como es un solo proceso Node que sirve API + archivos estáticos, corre en cualquier hosting
que soporte Node:

- **Railway / Render**: conecta el repo, comando de build `npm install`, comando de start
  `npm start`. Configura la variable de entorno `TMDB_API_KEY` en el panel del servicio.
- **Fly.io**: `fly launch`, y agrega `TMDB_API_KEY` con `fly secrets set`.
- **VPS propio**: `git clone`, `npm install`, `npm start` (idealmente detrás de `pm2` o un
  servicio systemd, y un reverse proxy como nginx si quieres HTTPS con dominio propio).

Nota sobre la base de datos: `data.db` es un archivo local. En hosts con filesystem efímero
(como el free tier de algunos PaaS) el archivo puede resetearse en cada deploy — si te pasa,
busca la opción de "persistent volume/disk" del proveedor y monta la carpeta del proyecto ahí,
o cambia a un volumen persistente para `data.db`.

## 6. Estructura del proyecto

```
movie-diary/
├── server.js              # arranque del servidor Express
├── src/
│   ├── db.js               # conexión SQLite + creación de tablas
│   └── routes/
│       ├── movies.js       # CRUD de películas, tags, estado, rating
│       ├── posts.js        # feed de posts/comentarios
│       └── tmdb.js         # proxy de búsqueda a la API de TMDB
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js               # SPA vanilla JS (sin build step)
└── data.db                  # se crea automáticamente al primer arranque
```
