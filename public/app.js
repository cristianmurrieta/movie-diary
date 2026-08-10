const api = {
  async get(url) {
    const r = await fetch(url);
    if (!r.ok) throw await r.json().catch(() => ({ error: "Error de red" }));
    return r.json();
  },
  async send(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw await r.json().catch(() => ({ error: "Error de red" }));
    if (r.status === 204) return null;
    return r.json();
  },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- Toast ----------
let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
}

// ---------- Tabs ----------
$$(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    $$(".tab").forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
    tab.classList.add("is-active");
    tab.setAttribute("aria-selected", "true");

    const view = tab.dataset.view;
    $$(".view").forEach((v) => v.classList.remove("is-active"));
    $(`#view-${view}`).classList.add("is-active");

    if (view === "feed") loadFeed();
    if (view === "catalog") loadCatalog();
  });
});

// ---------- Modales ----------
function openModal(modal) { modal.classList.add("is-open"); }
function closeModal(modal) { modal.classList.remove("is-open"); }

$$(".modal-overlay").forEach((overlay) => {
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(overlay); });
});
$$("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.closest(".modal-overlay")));
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $$(".modal-overlay.is-open").forEach(closeModal);
});

// ================= FEED / PERFIL =================
function timeAgo(iso) {
  const d = new Date(iso.replace(" ", "T") + "Z");
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "justo ahora";
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `hace ${days} d`;
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

async function loadStats() {
  const movies = await api.get("/api/movies");
  $("#statTotal").textContent = movies.length;
  $("#statSeen").textContent = movies.filter((m) => m.status === "vista").length;
  $("#statWatching").textContent = movies.filter((m) => m.status === "viendo").length;
  $("#statPending").textContent = movies.filter((m) => m.status === "pendiente").length;

  const select = $("#composerMovie");
  select.innerHTML = '<option value="">Post general (sin película)</option>' +
    movies.map((m) => `<option value="${m.id}">${escapeHtml(m.title)}</option>`).join("");
}

async function loadFeed() {
  loadStats();
  const posts = await api.get("/api/posts");
  const list = $("#feedList");

  if (!posts.length) {
    list.innerHTML = '<p class="empty-state">Aún no hay posts. Añade una película y cuenta qué te pareció.</p>';
    return;
  }

  list.innerHTML = posts.map((p) => `
    <article class="feed-post" data-post-id="${p.id}">
      <div class="feed-post-dot">
        ${p.movie_poster ? `<img src="${p.movie_poster}" alt="">` : "🎬"}
      </div>
      <div class="feed-post-body">
        <div class="feed-post-meta">
          ${p.movie_title ? `<span class="feed-post-movie" data-open-movie="${p.movie_id}">${escapeHtml(p.movie_title)}</span>` : `<span class="feed-post-movie" style="color:var(--text-muted)">Post general</span>`}
          <span class="feed-post-date">${timeAgo(p.created_at)}</span>
        </div>
        <p class="feed-post-text">${escapeHtml(p.content)}</p>
        <button class="btn-danger feed-post-del" data-del-post="${p.id}">Eliminar</button>
      </div>
    </article>
  `).join("");

  $$("[data-open-movie]", list).forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.dataset.openMovie;
      if (id && id !== "null") openMovieDetail(id);
    });
  });
  $$("[data-del-post]", list).forEach((el) => {
    el.addEventListener("click", async () => {
      if (!confirm("¿Eliminar este post?")) return;
      await api.send("DELETE", `/api/posts/${el.dataset.delPost}`);
      toast("Post eliminado");
      loadFeed();
    });
  });
}

$("#composerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const movie_id = $("#composerMovie").value || null;
  const content = $("#composerText").value.trim();
  if (!content) return;
  try {
    await api.send("POST", "/api/posts", { movie_id, content });
    $("#composerText").value = "";
    toast("Publicado");
    loadFeed();
  } catch (err) {
    toast(err.error || "No se pudo publicar");
  }
});

// ================= CATALOGO =================
async function loadCatalog() {
  const params = new URLSearchParams();
  const q = $("#catalogSearch").value.trim();
  const status = $("#catalogStatusFilter").value;
  const tag = $("#catalogTagFilter").value.trim();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (tag) params.set("tag", tag);

  const movies = await api.get(`/api/movies?${params.toString()}`);
  const grid = $("#catalogGrid");

  if (!movies.length) {
    grid.innerHTML = '<p class="empty-state">Tu catálogo está vacío. Usa "+ Añadir película" para empezar.</p>';
    return;
  }

  grid.innerHTML = movies.map((m) => `
    <div class="ticket" data-movie-id="${m.id}">
      <div class="ticket-poster">
        ${m.poster_path ? `<img src="${m.poster_path}" alt="Póster de ${escapeHtml(m.title)}">` : `<div class="no-poster">${escapeHtml(m.title)}</div>`}
      </div>
      <div class="ticket-seam"></div>
      <div class="ticket-info">
        <p class="ticket-title">${escapeHtml(m.title)}</p>
        <span class="ticket-year">${m.release_date ? m.release_date.slice(0, 4) : "s/f"}</span>
        <div class="ticket-footer">
          <span class="status-badge status-${m.status}">${m.status}</span>
          <span class="ticket-rating">${m.rating ? "★ " + m.rating : ""}</span>
        </div>
        ${m.tags.length ? `<div class="ticket-tags">${m.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
      </div>
    </div>
  `).join("");

  $$(".ticket", grid).forEach((card) => {
    card.addEventListener("click", () => openMovieDetail(card.dataset.movieId));
  });
}

let catalogDebounce;
["#catalogSearch", "#catalogTagFilter"].forEach((sel) => {
  $(sel).addEventListener("input", () => {
    clearTimeout(catalogDebounce);
    catalogDebounce = setTimeout(loadCatalog, 300);
  });
});
$("#catalogStatusFilter").addEventListener("change", loadCatalog);

// ================= AÑADIR PELICULA =================
$("#openAddMovie").addEventListener("click", () => {
  $("#tmdbSearchInput").value = "";
  $("#tmdbResults").innerHTML = "";
  $("#tmdbHint").textContent = "";
  openModal($("#addMovieModal"));
});

async function runTmdbSearch() {
  const q = $("#tmdbSearchInput").value.trim();
  if (!q) return;
  $("#tmdbHint").textContent = "Buscando...";
  $("#tmdbHint").style.color = "var(--text-muted)";
  try {
    const results = await api.get(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
    $("#tmdbHint").textContent = results.length ? "" : "Sin resultados.";
    $("#tmdbResults").innerHTML = results.map((m) => `
      <div class="tmdb-result" data-tmdb='${JSON.stringify(m).replace(/'/g, "&apos;")}'>
        ${m.poster_path ? `<img src="${m.poster_path}" alt="">` : `<div class="no-poster-sm"></div>`}
        <div>
          <div class="tmdb-result-title">${escapeHtml(m.title)}</div>
          <div class="tmdb-result-year">${m.release_date ? m.release_date.slice(0, 4) : "s/f"}</div>
        </div>
        <button class="btn btn-accent" data-add-tmdb>Añadir</button>
      </div>
    `).join("");

    $$("[data-add-tmdb]", $("#tmdbResults")).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const data = JSON.parse(btn.closest(".tmdb-result").dataset.tmdb.replace(/&apos;/g, "'"));
        await addMovie(data);
      });
    });
  } catch (err) {
    $("#tmdbHint").style.color = "var(--danger)";
    $("#tmdbHint").textContent = err.error || "No se pudo buscar en TMDB";
  }
}
$("#tmdbSearchBtn").addEventListener("click", runTmdbSearch);
$("#tmdbSearchInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runTmdbSearch(); } });

$("#manualForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("#manualTitle").value.trim();
  const year = $("#manualYear").value.trim();
  const poster_path = $("#manualPoster").value.trim();
  if (!title) return;
  await addMovie({ title, release_date: year ? `${year}-01-01` : null, poster_path: poster_path || null });
  $("#manualForm").reset();
});

async function addMovie(data) {
  try {
    const movie = await api.send("POST", "/api/movies", { ...data, status: "pendiente" });
    toast(`"${movie.title}" añadida a tu catálogo`);
    closeModal($("#addMovieModal"));
    loadStats();
    if ($("#view-catalog").classList.contains("is-active")) loadCatalog();
  } catch (err) {
    toast(err.error || "No se pudo añadir la película");
  }
}

// ================= DETALLE DE PELICULA =================
async function openMovieDetail(id) {
  const movie = await api.get(`/api/movies/${id}`);
  renderMovieDetail(movie);
  openModal($("#movieDetailModal"));
}

function renderMovieDetail(movie) {
  const content = $("#movieDetailContent");
  content.innerHTML = `
    <div class="detail-header">
      <div class="detail-poster">
        ${movie.poster_path ? `<img src="${movie.poster_path}" alt="">` : ""}
      </div>
      <div>
        <h2 class="detail-title">${escapeHtml(movie.title)}</h2>
        <span class="ticket-year">${movie.release_date ? movie.release_date.slice(0, 4) : "s/f"}</span>
        ${movie.overview ? `<p class="detail-overview">${escapeHtml(movie.overview)}</p>` : ""}

        <div class="detail-controls">
          <select id="detailStatus">
            <option value="pendiente" ${movie.status === "pendiente" ? "selected" : ""}>Pendiente</option>
            <option value="viendo" ${movie.status === "viendo" ? "selected" : ""}>Viendo</option>
            <option value="vista" ${movie.status === "vista" ? "selected" : ""}>Vista</option>
          </select>
          <input type="text" id="detailTags" placeholder="tags separados por coma" value="${movie.tags.join(", ")}" />
        </div>

        <div class="stars" id="detailStars" style="margin-top:10px">
          ${[1,2,3,4,5].map((n) => `<span class="star ${movie.rating >= n ? "is-filled" : ""}" data-star="${n}">★</span>`).join("")}
        </div>

        <div style="margin-top:12px; display:flex; gap:10px;">
          <button class="btn btn-primary" id="saveDetail">Guardar cambios</button>
          <button class="btn btn-danger" id="deleteMovie">Eliminar película</button>
        </div>
      </div>
    </div>

    <div class="detail-posts">
      <form class="detail-post-form" id="detailPostForm">
        <textarea id="detailPostText" rows="2" placeholder="Escribe un post sobre esta película..." required></textarea>
        <button type="submit" class="btn btn-accent">Publicar</button>
      </form>
      <div id="detailPostList">
        ${movie.posts.length ? movie.posts.map(postItem).join("") : '<p class="empty-state">Sin posts todavía.</p>'}
      </div>
    </div>
  `;

  let selectedRating = movie.rating || 0;
  $$("#detailStars .star", content).forEach((star) => {
    star.addEventListener("click", () => {
      selectedRating = Number(star.dataset.star);
      $$("#detailStars .star", content).forEach((s) => s.classList.toggle("is-filled", Number(s.dataset.star) <= selectedRating));
    });
  });

  $("#saveDetail", content).addEventListener("click", async () => {
    const status = $("#detailStatus", content).value;
    const tags = $("#detailTags", content).value.split(",").map((t) => t.trim()).filter(Boolean);
    await api.send("PATCH", `/api/movies/${movie.id}`, { status, rating: selectedRating || null, tags });
    toast("Cambios guardados");
    loadStats();
    if ($("#view-catalog").classList.contains("is-active")) loadCatalog();
  });

  $("#deleteMovie", content).addEventListener("click", async () => {
    if (!confirm(`¿Eliminar "${movie.title}" y todos sus posts?`)) return;
    await api.send("DELETE", `/api/movies/${movie.id}`);
    toast("Película eliminada");
    closeModal($("#movieDetailModal"));
    loadStats();
    loadCatalog();
    if ($("#view-feed").classList.contains("is-active")) loadFeed();
  });

  $("#detailPostForm", content).addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("#detailPostText", content).value.trim();
    if (!text) return;
    const updated = await api.send("POST", "/api/posts", { movie_id: movie.id, content: text });
    movie.posts.unshift(updated);
    $("#detailPostList", content).innerHTML = movie.posts.map(postItem).join("");
    $("#detailPostText", content).value = "";
    toast("Publicado");
  });
}

function postItem(p) {
  return `
    <div class="detail-post-item">
      <p>${escapeHtml(p.content)}</p>
      <span class="feed-post-date">${timeAgo(p.created_at)}</span>
    </div>
  `;
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------- Init ----------
loadFeed();
