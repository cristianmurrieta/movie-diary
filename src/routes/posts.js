const express = require("express");
const db = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);

const SELECT_POST = `
  SELECT p.*, m.title AS movie_title, m.poster_path AS movie_poster, m.status AS movie_status,
         m.user_id AS movie_owner_id,
         u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar,
         (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count
  FROM posts p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN movies m ON m.id = p.movie_id
`;

// GET /api/posts?movie_id=&username=  -> feed (yo + a quienes sigo), o el diario publico de un usuario
router.get("/", (req, res) => {
  const { movie_id, username } = req.query;

  let sql = SELECT_POST;
  const where = [];
  const params = [];

  if (movie_id) {
    where.push("p.movie_id = ?");
    params.push(movie_id);
  }

  if (username) {
    const target = db.prepare("SELECT id FROM users WHERE username = ?").get(username.toLowerCase());
    if (!target) return res.status(404).json({ error: "Usuario no encontrado" });
    where.push("p.user_id = ?");
    params.push(target.id);
  } else {
    where.push("(p.user_id = ? OR p.user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?))");
    params.push(req.user.id, req.user.id);
  }

  sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY p.created_at DESC";

  res.json(db.prepare(sql).all(...params));
});

// POST /api/posts  { movie_id, content, watched_on }
router.post("/", (req, res) => {
  const { movie_id, content, watched_on } = req.body;

  if (!content || !content.trim()) {
    return res.status(400).json({ error: "El comentario no puede estar vacio" });
  }

  if (movie_id) {
    const movie = db.prepare("SELECT id, user_id FROM movies WHERE id = ?").get(movie_id);
    if (!movie) return res.status(404).json({ error: "Pelicula no encontrada" });
    if (movie.user_id !== req.user.id) {
      return res.status(403).json({ error: "Solo puedes publicar sobre peliculas de tu catalogo" });
    }
  }

  const info = db
    .prepare("INSERT INTO posts (user_id, movie_id, content, watched_on) VALUES (?, ?, ?, ?)")
    .run(req.user.id, movie_id || null, content.trim(), watched_on || null);

  const post = db.prepare(SELECT_POST + " WHERE p.id = ?").get(info.lastInsertRowid);
  res.status(201).json(post);
});

// DELETE /api/posts/:id -> solo el autor
router.delete("/:id", (req, res) => {
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });
  if (post.user_id !== req.user.id) {
    return res.status(403).json({ error: "No puedes eliminar un post que no es tuyo" });
  }

  db.prepare("DELETE FROM posts WHERE id = ?").run(post.id);
  res.status(204).end();
});

// GET /api/posts/:id/comments
router.get("/:id/comments", (req, res) => {
  const comments = db
    .prepare(
      `SELECT c.*, u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.post_id = ? ORDER BY c.created_at ASC`
    )
    .all(req.params.id);
  res.json(comments);
});

// POST /api/posts/:id/comments  { content }
router.post("/:id/comments", (req, res) => {
  const post = db.prepare("SELECT id FROM posts WHERE id = ?").get(req.params.id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  const { content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ error: "El comentario no puede estar vacio" });
  }

  const info = db
    .prepare("INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)")
    .run(post.id, req.user.id, content.trim());

  const comment = db
    .prepare(
      `SELECT c.*, u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar
       FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`
    )
    .get(info.lastInsertRowid);

  res.status(201).json(comment);
});

module.exports = router;
