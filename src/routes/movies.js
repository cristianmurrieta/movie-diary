const express = require("express");
const db = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);

const STATUSES = ["vista", "por_ver", "dropeada"];

function getTagsForMovie(movieId) {
  return db
    .prepare(
      `SELECT t.id, t.name FROM tags t
       JOIN movie_tags mt ON mt.tag_id = t.id
       WHERE mt.movie_id = ?
       ORDER BY t.name`
    )
    .all(movieId);
}

function setTagsForMovie(movieId, tagNames = []) {
  const clean = [...new Set(tagNames.map((t) => t.trim().toLowerCase()).filter(Boolean))];

  db.prepare("DELETE FROM movie_tags WHERE movie_id = ?").run(movieId);

  const insertTag = db.prepare("INSERT OR IGNORE INTO tags (name) VALUES (?)");
  const findTag = db.prepare("SELECT id FROM tags WHERE name = ?");
  const linkTag = db.prepare("INSERT OR IGNORE INTO movie_tags (movie_id, tag_id) VALUES (?, ?)");

  for (const name of clean) {
    insertTag.run(name);
    const tag = findTag.get(name);
    linkTag.run(movieId, tag.id);
  }
}

function serializeMovie(movie) {
  return { ...movie, tags: getTagsForMovie(movie.id).map((t) => t.name) };
}

// GET /api/movies?status=&tag=&q=  -> catalogo del usuario logueado
router.get("/", (req, res) => {
  const { status, tag, q } = req.query;

  let sql = "SELECT DISTINCT m.* FROM movies m";
  const where = ["m.user_id = ?"];
  const params = [req.user.id];

  if (tag) {
    sql += " JOIN movie_tags mt ON mt.movie_id = m.id JOIN tags t ON t.id = mt.tag_id";
    where.push("t.name = ?");
    params.push(String(tag).toLowerCase());
  }
  if (status) {
    where.push("m.status = ?");
    params.push(status);
  }
  if (q) {
    where.push("m.title LIKE ?");
    params.push(`%${q}%`);
  }
  sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY m.created_at DESC";

  const movies = db.prepare(sql).all(...params);
  res.json(movies.map(serializeMovie));
});

// GET /api/movies/:id  (visible para cualquier usuario logueado, para referencia desde el feed/perfiles)
router.get("/:id", (req, res) => {
  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(req.params.id);
  if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });

  const posts = db
    .prepare(
      `SELECT p.*, u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar
       FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.movie_id = ? ORDER BY p.created_at DESC`
    )
    .all(movie.id);

  res.json({ ...serializeMovie(movie), posts, is_owner: movie.user_id === req.user.id });
});

// POST /api/movies
// Body: { tmdb_id, title, poster_path, overview, release_date, status, rating, tags,
//         watched_on, post_content }
// Si viene post_content, crea la pelicula Y el primer post/reseña juntos en una sola accion.
router.post("/", (req, res) => {
  const {
    tmdb_id,
    title,
    poster_path,
    overview,
    release_date,
    status,
    rating,
    tags,
    watched_on,
    post_content,
  } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ error: "El titulo es obligatorio" });
  }

  const finalStatus = STATUSES.includes(status) ? status : "por_ver";
  if (rating !== null && rating !== undefined && (rating < 0.5 || rating > 5)) {
    return res.status(400).json({ error: "El rating debe estar entre 0.5 y 5" });
  }

  let movieId;
  let createdPost = null;

  try {
    db.exec("BEGIN");

    const info = db
      .prepare(
        `INSERT INTO movies (user_id, tmdb_id, title, poster_path, overview, release_date, status, rating)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        tmdb_id || null,
        title.trim(),
        poster_path || null,
        overview || null,
        release_date || null,
        finalStatus,
        rating ?? null
      );
    movieId = info.lastInsertRowid;

    if (Array.isArray(tags)) setTagsForMovie(movieId, tags);

    if (post_content && post_content.trim()) {
      const postInfo = db
        .prepare("INSERT INTO posts (user_id, movie_id, content, watched_on) VALUES (?, ?, ?, ?)")
        .run(req.user.id, movieId, post_content.trim(), watched_on || null);
      createdPost = db.prepare("SELECT * FROM posts WHERE id = ?").get(postInfo.lastInsertRowid);
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    console.error(err);
    return res.status(500).json({ error: "No se pudo guardar la pelicula" });
  }

  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(movieId);
  res.status(201).json({ ...serializeMovie(movie), post: createdPost });
});

// PATCH /api/movies/:id  (status, rating, tags) -> solo el dueno
router.patch("/:id", (req, res) => {
  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(req.params.id);
  if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });
  if (movie.user_id !== req.user.id) {
    return res.status(403).json({ error: "No puedes editar una pelicula que no es tuya" });
  }

  const { status, rating, tags } = req.body;

  const nextStatus = status !== undefined ? status : movie.status;
  const nextRating = rating !== undefined ? rating : movie.rating;

  if (nextStatus && !STATUSES.includes(nextStatus)) {
    return res.status(400).json({ error: "Estado invalido" });
  }
  if (nextRating !== null && nextRating !== undefined && (nextRating < 0.5 || nextRating > 5)) {
    return res.status(400).json({ error: "El rating debe estar entre 0.5 y 5" });
  }

  db.prepare("UPDATE movies SET status = ?, rating = ? WHERE id = ?").run(
    nextStatus,
    nextRating,
    movie.id
  );

  if (Array.isArray(tags)) setTagsForMovie(movie.id, tags);

  const updated = db.prepare("SELECT * FROM movies WHERE id = ?").get(movie.id);
  res.json(serializeMovie(updated));
});

// DELETE /api/movies/:id -> solo el dueno
router.delete("/:id", (req, res) => {
  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(req.params.id);
  if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });
  if (movie.user_id !== req.user.id) {
    return res.status(403).json({ error: "No puedes eliminar una pelicula que no es tuya" });
  }

  db.prepare("DELETE FROM movies WHERE id = ?").run(movie.id);
  res.status(204).end();
});

module.exports = router;
