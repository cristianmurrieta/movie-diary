const express = require("express");
const db = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);

// DELETE /api/comments/:id -> solo el autor
router.delete("/:id", (req, res) => {
  const comment = db.prepare("SELECT * FROM comments WHERE id = ?").get(req.params.id);
  if (!comment) return res.status(404).json({ error: "Comentario no encontrado" });
  if (comment.user_id !== req.user.id) {
    return res.status(403).json({ error: "No puedes eliminar un comentario que no es tuyo" });
  }

  db.prepare("DELETE FROM comments WHERE id = ?").run(comment.id);
  res.status(204).end();
});

module.exports = router;
