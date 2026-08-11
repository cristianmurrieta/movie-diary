const express = require("express");
const db = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);

function publicProfile(user) {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    avatar_url: user.avatar_url,
    bio: user.bio || null,
  };
}

function getFavorites(userId) {
  return db
    .prepare(
      `SELECT f.position, m.id, m.title, m.poster_path, m.release_date
       FROM favorites f JOIN movies m ON m.id = f.movie_id
       WHERE f.user_id = ? ORDER BY f.position`
    )
    .all(userId);
}

// GET /api/users/search?q=
router.get("/search", (req, res) => {
  const q = (req.query.q || "").trim();
  if (!q) return res.json([]);

  const rows = db
    .prepare(
      `SELECT id, name, username, avatar_url FROM users
       WHERE (username LIKE ? OR name LIKE ?) AND id != ?
       LIMIT 20`
    )
    .all(`%${q}%`, `%${q}%`, req.user.id);

  const followingIds = new Set(
    db
      .prepare("SELECT followee_id FROM follows WHERE follower_id = ?")
      .all(req.user.id)
      .map((r) => r.followee_id)
  );

  res.json(rows.map((u) => ({ ...u, is_following: followingIds.has(u.id) })));
});

// PATCH /api/users/me  (editar perfil propio)
router.patch("/me", (req, res) => {
  const { name, avatar_url, bio } = req.body;
  const current = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);

  db.prepare("UPDATE users SET name = ?, avatar_url = ?, bio = ? WHERE id = ?").run(
    name?.trim() || current.name,
    avatar_url !== undefined ? avatar_url || null : current.avatar_url,
    bio !== undefined ? bio || null : current.bio,
    req.user.id
  );

  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  res.json(publicProfile(updated));
});

// PUT /api/users/me/favorites  { movie_ids: [id, id, id, id] } (hasta 4, en orden)
router.put("/me/favorites", (req, res) => {
  const { movie_ids } = req.body;
  if (!Array.isArray(movie_ids) || movie_ids.length > 4) {
    return res.status(400).json({ error: "Debes enviar como maximo 4 peliculas" });
  }

  for (const id of movie_ids) {
    const movie = db.prepare("SELECT id, user_id FROM movies WHERE id = ?").get(id);
    if (!movie || movie.user_id !== req.user.id) {
      return res.status(400).json({ error: "Solo puedes marcar como favoritas peliculas de tu catalogo" });
    }
  }

  db.prepare("DELETE FROM favorites WHERE user_id = ?").run(req.user.id);
  const insert = db.prepare("INSERT INTO favorites (user_id, position, movie_id) VALUES (?, ?, ?)");
  movie_ids.forEach((id, idx) => insert.run(req.user.id, idx + 1, id));

  res.json(getFavorites(req.user.id));
});

// GET /api/users/:username  -> perfil publico + stats + favoritas + relacion con el usuario actual
router.get("/:username", (req, res) => {
  const user = db
    .prepare("SELECT * FROM users WHERE username = ?")
    .get(req.params.username.toLowerCase());
  if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

  const counts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN status = 'vista' THEN 1 ELSE 0 END) AS seen,
        SUM(CASE WHEN status = 'por_ver' THEN 1 ELSE 0 END) AS watchlist,
        SUM(CASE WHEN status = 'dropeada' THEN 1 ELSE 0 END) AS dropped,
        COUNT(*) AS total
       FROM movies WHERE user_id = ?`
    )
    .get(user.id);

  const followers = db.prepare("SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?").get(user.id).n;
  const following = db.prepare("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?").get(user.id).n;

  const isFollowing = !!db
    .prepare("SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?")
    .get(req.user.id, user.id);

  res.json({
    ...publicProfile(user),
    is_self: user.id === req.user.id,
    is_following: isFollowing,
    stats: { ...counts, followers, following },
    favorites: getFavorites(user.id),
  });
});

// POST /api/users/:username/follow
router.post("/:username/follow", (req, res) => {
  const target = db.prepare("SELECT id FROM users WHERE username = ?").get(req.params.username.toLowerCase());
  if (!target) return res.status(404).json({ error: "Usuario no encontrado" });
  if (target.id === req.user.id) return res.status(400).json({ error: "No puedes seguirte a ti mismo" });

  db.prepare("INSERT OR IGNORE INTO follows (follower_id, followee_id) VALUES (?, ?)").run(
    req.user.id,
    target.id
  );
  res.status(204).end();
});

// DELETE /api/users/:username/follow
router.delete("/:username/follow", (req, res) => {
  const target = db.prepare("SELECT id FROM users WHERE username = ?").get(req.params.username.toLowerCase());
  if (!target) return res.status(404).json({ error: "Usuario no encontrado" });

  db.prepare("DELETE FROM follows WHERE follower_id = ? AND followee_id = ?").run(req.user.id, target.id);
  res.status(204).end();
});

module.exports = router;
