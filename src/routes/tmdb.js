const express = require("express");
const { requireAuth } = require("../auth");

const router = express.Router();
router.use(requireAuth);
const TMDB_BASE = "https://api.themoviedb.org/3";
const IMG_BASE = "https://image.tmdb.org/t/p/w500";

// GET /api/tmdb/search?q=titulo
router.get("/search", async (req, res) => {
  const apiKey = process.env.TMDB_API_KEY;
  const { q } = req.query;

  if (!apiKey) {
    return res.status(400).json({
      error:
        "Falta configurar TMDB_API_KEY en tu archivo .env. Consigue una gratis en https://www.themoviedb.org/settings/api",
    });
  }
  if (!q || !q.trim()) {
    return res.status(400).json({ error: "Falta el parametro de busqueda q" });
  }

  try {
    const url = `${TMDB_BASE}/search/movie?query=${encodeURIComponent(
      q
    )}&language=es-ES&include_adult=false`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!response.ok) {
      // Algunas keys son "API key (v3 auth)" en vez de token Bearer (v4); reintenta como query param
      const fallbackUrl = `${TMDB_BASE}/search/movie?api_key=${apiKey}&query=${encodeURIComponent(
        q
      )}&language=es-ES&include_adult=false`;
      const fallback = await fetch(fallbackUrl);
      if (!fallback.ok) {
        return res.status(502).json({ error: "TMDB rechazo la solicitud. Revisa tu API key." });
      }
      const data = await fallback.json();
      return res.json(formatResults(data));
    }

    const data = await response.json();
    res.json(formatResults(data));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "No se pudo contactar a TMDB" });
  }
});

function formatResults(data) {
  return (data.results || []).slice(0, 12).map((m) => ({
    tmdb_id: m.id,
    title: m.title,
    overview: m.overview,
    release_date: m.release_date || null,
    poster_path: m.poster_path ? `${IMG_BASE}${m.poster_path}` : null,
  }));
}

module.exports = router;
