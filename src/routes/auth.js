const express = require("express");
const db = require("../db");
const {
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  SESSION_COOKIE,
} = require("../auth");

const router = express.Router();

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    avatar_url: user.avatar_url,
    bio: user.bio || null,
  };
}

// POST /api/auth/register
router.post("/register", async (req, res) => {
  const { name, username, email, password, avatar_url } = req.body;

  if (!name?.trim() || !username?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: "Faltan campos obligatorios" });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "La contrasena debe tener al menos 6 caracteres" });
  }

  const cleanUsername = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();

  const exists = db
    .prepare("SELECT id FROM users WHERE username = ? OR email = ?")
    .get(cleanUsername, cleanEmail);
  if (exists) {
    return res.status(409).json({ error: "Ese usuario o correo ya esta registrado" });
  }

  const { hash, salt } = await hashPassword(password);

  const info = db
    .prepare(
      `INSERT INTO users (name, username, email, password_hash, password_salt, avatar_url)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(name.trim(), cleanUsername, cleanEmail, hash, salt, avatar_url || null);

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(info.lastInsertRowid);
  const session = createSession(user.id);
  setSessionCookie(res, session.id, session.expires);

  res.status(201).json(publicUser(user));
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier?.trim() || !password) {
    return res.status(400).json({ error: "Falta usuario/correo o contrasena" });
  }

  const clean = identifier.trim().toLowerCase();
  const user = db
    .prepare("SELECT * FROM users WHERE username = ? OR email = ?")
    .get(clean, clean);

  if (!user) return res.status(401).json({ error: "Credenciales invalidas" });

  const ok = await verifyPassword(password, user.password_hash, user.password_salt);
  if (!ok) return res.status(401).json({ error: "Credenciales invalidas" });

  const session = createSession(user.id);
  setSessionCookie(res, session.id, session.expires);

  res.json(publicUser(user));
});

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  const cookies = parseCookies(req);
  const sessionId = cookies[SESSION_COOKIE];
  if (sessionId) destroySession(sessionId);
  clearSessionCookie(res);
  res.status(204).end();
});

// GET /api/auth/me
router.get("/me", requireAuth, (req, res) => {
  res.json(publicUser(req.user));
});

module.exports = router;
