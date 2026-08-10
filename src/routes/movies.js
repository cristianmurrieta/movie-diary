const express = require("express");
const db = require("../db");

const router = express.Router();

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

// GET /api/movies?status=&tag=&q=
router.get("/", (req, res) => {
  const { status, tag, q } = req.query;

  let sql = "SELECT DISTINCT m.* FROM movies m";
  const where = [];
  const params = [];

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
  if (where.length) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY m.created_at DESC";

  const movies = db.prepare(sql).all(...params);
  res.json(movies.map(serializeMovie));
});

// GET /api/movies/:id  (incluye sus posts)
router.get("/:id", (req, res) => {
  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(req.params.id);
  if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });

  const posts = db
    .prepare("SELECT * FROM posts WHERE movie_id = ? ORDER BY created_at DESC")
    .all(movie.id);

  res.json({ ...serializeMovie(movie), posts });
});

// POST /api/movies
router.post("/", (req, res) => {
  const { tmdb_id, title, poster_path, overview, release_date, status, rating, tags } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ error: "El titulo es obligatorio" });
  }

  const info = db
    .prepare(
      `INSERT INTO movies (tmdb_id, title, poster_path, overview, release_date, status, rating)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      tmdb_id || null,
      title.trim(),
      poster_path || null,
      overview || null,
      release_date || null,
      status || "pendiente",
      rating ?? null
    );

  if (Array.isArray(tags)) setTagsForMovie(info.lastInsertRowid, tags);

  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json(serializeMovie(movie));
});

// PATCH /api/movies/:id  (status, rating, tags)
router.patch("/:id", (req, res) => {
  const movie = db.prepare("SELECT * FROM movies WHERE id = ?").get(req.params.id);
  if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });

  const { status, rating, tags } = req.body;

  const nextStatus = status !== undefined ? status : movie.status;
  const nextRating = rating !== undefined ? rating : movie.rating;

  if (nextStatus && !["pendiente", "viendo", "vista"].includes(nextStatus)) {
    return res.status(400).json({ error: "Estado invalido" });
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

// DELETE /api/movies/:id
router.delete("/:id", (req, res) => {
  const info = db.prepare("DELETE FROM movies WHERE id = ?").run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: "Pelicula no encontrada" });
  res.status(204).end();
});

module.exports = router;
