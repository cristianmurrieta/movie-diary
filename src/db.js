const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const dbPath = path.join(__dirname, "..", "data.db");
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`);

// 2. FORZAR RECREACIÓN DE TABLAS VIEJAS
// Si quieres reiniciar el esquema en Render, elimina las tablas obsoletas:
db.exec(`
  DROP TABLE IF EXISTS favorites;
  DROP TABLE IF EXISTS comments;
  DROP TABLE IF EXISTS posts;
  DROP TABLE IF EXISTS movie_tags;
  DROP TABLE IF EXISTS tags;
  DROP TABLE IF EXISTS movies;
  DROP TABLE IF EXISTS sessions;
  DROP TABLE IF EXISTS users;
`);

// Volver a activar llaves foráneas
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    avatar_url TEXT,
    bio TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tmdb_id INTEGER,
    title TEXT NOT NULL,
    poster_path TEXT,
    overview TEXT,
    release_date TEXT,
    status TEXT NOT NULL DEFAULT 'por_ver' CHECK (status IN ('vista', 'por_ver', 'dropeada')),
    rating REAL CHECK (rating IS NULL OR (rating >= 0.5 AND rating <= 5)),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
  );

  CREATE TABLE IF NOT EXISTS movie_tags (
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (movie_id, tag_id)
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    movie_id INTEGER REFERENCES movies(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    watched_on TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS follows (
    follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (follower_id, followee_id)
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 4),
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, position)
  );

  CREATE INDEX IF NOT EXISTS idx_posts_movie ON posts(movie_id);
  CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id);
  CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at);
  CREATE INDEX IF NOT EXISTS idx_movies_status ON movies(status);
  CREATE INDEX IF NOT EXISTS idx_movies_user ON movies(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
  CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id);
  CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee_id);
`);

migrateLegacySchema();

// Migra bases de datos creadas con versiones anteriores del proyecto:
// - agrega la columna users.bio si falta
// - recrea la tabla movies si todavia usa los status viejos (pendiente/viendo/vista)
function migrateLegacySchema() {
  const userCols = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
  if (!userCols.includes("bio")) {
    db.exec("ALTER TABLE users ADD COLUMN bio TEXT");
  }

  const movieTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='movies'")
    .get();

  if (movieTable && movieTable.sql.includes("'pendiente'")) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(`
      CREATE TABLE movies_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tmdb_id INTEGER,
        title TEXT NOT NULL,
        poster_path TEXT,
        overview TEXT,
        release_date TEXT,
        status TEXT NOT NULL DEFAULT 'por_ver' CHECK (status IN ('vista', 'por_ver', 'dropeada')),
        rating REAL CHECK (rating IS NULL OR (rating >= 0.5 AND rating <= 5)),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO movies_new (id, user_id, tmdb_id, title, poster_path, overview, release_date, status, rating, created_at)
        SELECT id, user_id, tmdb_id, title, poster_path, overview, release_date,
          CASE status
            WHEN 'vista' THEN 'vista'
            WHEN 'pendiente' THEN 'por_ver'
            WHEN 'viendo' THEN 'por_ver'
            ELSE 'por_ver'
          END,
          rating, created_at
        FROM movies;
      DROP TABLE movies;
      ALTER TABLE movies_new RENAME TO movies;
      CREATE INDEX IF NOT EXISTS idx_movies_status ON movies(status);
      CREATE INDEX IF NOT EXISTS idx_movies_user ON movies(user_id);
    `);
    db.exec("PRAGMA foreign_keys = ON");
  }
}

module.exports = db;
