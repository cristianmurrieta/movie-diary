const express = require("express");
const db = require("../db");

const router = express.Router();

// GET /api/posts?movie_id=  -> feed, mas reciente primero
router.get("/", (req, res) => {
  const { movie_id } = req.query;

  let sql = `
    SELECT p.*, m.title AS movie_title, m.poster_path AS movie_poster
    FROM posts p
    LEFT JOIN movies m ON m.id = p.movie_id
  `;
  const params = [];
  if (movie_id) {
    sql += " WHERE p.movie_id = ?";
    params.push(movie_id);
  }
  sql += " ORDER BY p.created_at DESC";

  res.json(db.prepare(sql).all(...params));
});

// POST /api/posts  { movie_id, content }
router.post("/", (req, res) => {
  const { movie_id, content } = req.body;

  if (!content || !content.trim()) {
    return res.status(400).json({ error: "El comentario no puede estar vacio" });
  }
  if (movie_id) {
    const movie = db.prepare("SELECT id FROM movies WHERE id = ?").get(movie_id);
    if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });
  }

  const info = db
    .prepare("INSERT INTO posts (movie_id, content) VALUES (?, ?)")
    .run(movie_id || null, content.trim());

  const post = db
    .prepare(
      `SELECT p.*, m.title AS movie_title, m.poster_path AS movie_poster
       FROM posts p LEFT JOIN movies m ON m.id = p.movie_id
       WHERE p.id = ?`
    )
    .get(info.lastInsertRowid);

  res.status(201).json(post);
});

// DELETE /api/posts/:id
router.delete("/:id", (req, res) => {
  const info = db.prepare("DELETE FROM posts WHERE id = ?").run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: "Post no encontrado" });
  res.status(204).end();
});

module.exports = router;
