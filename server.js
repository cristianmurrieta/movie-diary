require("dotenv").config();
const path = require("path");
const express = require("express");

require("./src/db"); // asegura que la base de datos y las tablas existan

const moviesRouter = require("./src/routes/movies");
const postsRouter = require("./src/routes/posts");
const tmdbRouter = require("./src/routes/tmdb");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/movies", moviesRouter);
app.use("/api/posts", postsRouter);
app.use("/api/tmdb", tmdbRouter);

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Bitacora de cine corriendo en http://localhost:${PORT}`);
});
