const api = {
  async get(url) {
    const r = await fetch(url);
    if (!r.ok) throw await r.json().catch(() => ({ error: "Error de red", status: r.status }));
    return r.json();
  },
  async send(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw await r.json().catch(() => ({ error: "Error de red", status: r.status }));
    if (r.status === 204) return null;
    return r.json();
  },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let currentUser = null;
let currentProfileUsername = null;
let favoritesDraft = [];

// ---------- Toast ----------
let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
}

// ---------- Helpers ----------
function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function timeAgo(iso) {
  const d = new Date(iso.replace(" ", "T") + "Z");
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "justo ahora";
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `hace ${days} d`;
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

function formatExact(iso) {
  const d = new Date(iso.replace(" ", "T") + "Z");
  return d.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function initials(name = "") {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

function avatarHtml(user, size = 38) {
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px`;
  if (user.avatar_url) {
    return `<div class="avatar-circle" style="${style}"><img src="${user.avatar_url}" alt=""></div>`;
  }
  return `<div class="avatar-circle" style="${style}">${initials(user.name)}</div>`;
}

const STATUS_LABELS = { vista: "Vista", por_ver: "Por ver", dropeada: "Dropeada" };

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

// ================= AUTH =================
$$(".auth-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    $$(".auth-tab").forEach((t) => t.classList.remove("is-active"));
    tab.classList.add("is-active");
    const isLogin = tab.dataset.authTab === "login";
    $("#loginForm").style.display = isLogin ? "flex" : "none";
    $("#registerForm").style.display = isLogin ? "none" : "flex";
  });
});

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#loginHint").textContent = "";
  try {
    const user = await api.send("POST", "/api/auth/login", {
      identifier: $("#loginIdentifier").value,
      password: $("#loginPassword").value,
    });
    onAuthenticated(user);
  } catch (err) {
    $("#loginHint").textContent = err.error || "No se pudo iniciar sesion";
  }
});

$("#registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#registerHint").textContent = "";
  try {
    const user = await api.send("POST", "/api/auth/register", {
      name: $("#registerName").value,
      username: $("#registerUsername").value,
      email: $("#registerEmail").value,
      password: $("#registerPassword").value,
      avatar_url: $("#registerAvatar").value.trim() || null,
    });
    onAuthenticated(user);
  } catch (err) {
    $("#registerHint").textContent = err.error || "No se pudo crear la cuenta";
  }
});

function onAuthenticated(user) {
  currentUser = user;
  $("#authScreen").style.display = "none";
  $("#appRoot").style.display = "block";
  renderUserBadge();
  loadFeed();
  loadComposerMovies();
}

async function checkSession() {
  try {
    const user = await api.get("/api/auth/me");
    onAuthenticated(user);
  } catch {
    $("#authScreen").style.display = "flex";
    $("#appRoot").style.display = "none";
  }
}

function renderUserBadge() {
  $("#userBadge").innerHTML = currentUser.avatar_url
    ? `<img src="${currentUser.avatar_url}" alt="">`
    : initials(currentUser.name);
}

// Menu del user badge (mi perfil / editar perfil / cerrar sesion)
let userDropdown = null;
$("#userBadge").addEventListener("click", (e) => {
  e.stopPropagation();
  if (userDropdown) { userDropdown.remove(); userDropdown = null; return; }
  userDropdown = document.createElement("div");
  userDropdown.className = "user-menu-dropdown is-open";
  userDropdown.innerHTML = `
    <button data-action="profile">Mi perfil</button>
    <button data-action="edit">Editar perfil</button>
    <button data-action="favorites">Elegir favoritas</button>
    <button data-action="logout" class="danger">Cerrar sesión</button>
  `;
  document.body.appendChild(userDropdown);

  userDropdown.querySelector('[data-action="profile"]').addEventListener("click", () => {
    activateTab("profile");
    showProfile(currentUser.username);
    userDropdown.remove(); userDropdown = null;
  });
  userDropdown.querySelector('[data-action="edit"]').addEventListener("click", () => {
    openEditProfile();
    userDropdown.remove(); userDropdown = null;
  });
  userDropdown.querySelector('[data-action="favorites"]').addEventListener("click", () => {
    openFavoritesPicker();
    userDropdown.remove(); userDropdown = null;
  });
  userDropdown.querySelector('[data-action="logout"]').addEventListener("click", async () => {
    await api.send("POST", "/api/auth/logout");
    location.reload();
  });
});
document.addEventListener("click", () => {
  if (userDropdown) { userDropdown.remove(); userDropdown = null; }
});

// ================= TABS =================
function activateTab(view) {
  $$(".tab").forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
  const tabBtn = $(`.tab[data-view="${view}"]`);
  if (tabBtn) { tabBtn.classList.add("is-active"); tabBtn.setAttribute("aria-selected", "true"); }
  $$(".view").forEach((v) => v.classList.remove("is-active"));
  $(`#view-${view}`).classList.add("is-active");
}

$$(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    const view = tab.dataset.view;
    activateTab(view);
    if (view === "feed") loadFeed();
    if (view === "catalog") loadCatalog();
    if (view === "profile") showProfile(currentUser.username);
  });
});

// ================= FEED =================
async function loadComposerMovies() {
  const movies = await api.get("/api/movies");
  const select = $("#composerMovie");
  select.innerHTML = '<option value="">Post general (sin película)</option>' +
    movies.map((m) => `<option value="${m.id}">${escapeHtml(m.title)}</option>`).join("");
}

async function loadFeed() {
  const posts = await api.get("/api/posts");
  const list = $("#feedList");

  if (!posts.length) {
    list.innerHTML = '<p class="empty-state">Aún no hay nada en tu feed. Sigue a alguien desde "Personas" o publica algo tú.</p>';
    return;
  }

  list.innerHTML = posts.map(feedPostHtml).join("");
  wireFeedItem(list);
}

function feedPostHtml(p) {
  const isSelf = p.author_username === currentUser.username;
  return `
    <article class="feed-post" data-post-id="${p.id}">
      <div class="feed-post-dot feed-post-avatar" data-open-profile="${p.author_username}">
        ${p.movie_poster ? `<img src="${p.movie_poster}" alt="">` : avatarInner(p)}
      </div>
      <div class="feed-post-body">
        <div class="feed-post-meta">
          <span class="feed-post-author" data-open-profile="${p.author_username}">${escapeHtml(p.author_name)}</span>
          ${p.movie_title
            ? `<span class="feed-post-verb">reseñó</span> <span class="feed-post-movie" data-open-movie="${p.movie_id}">${escapeHtml(p.movie_title)}</span>`
            : `<span class="feed-post-verb">publicó</span>`}
        </div>
        <div class="feed-post-meta">
          <span class="feed-post-exact-time" title="${p.created_at}">${formatExact(p.created_at)}</span>
          ${p.watched_on ? `<span class="feed-post-exact-time">· vista el ${p.watched_on}</span>` : ""}
        </div>
        <p class="feed-post-text">${escapeHtml(p.content)}</p>
        <div class="feed-post-comments">
          <button class="feed-post-comment-toggle" data-toggle-comments="${p.id}">💬 ${p.comment_count || 0} comentario${p.comment_count === 1 ? "" : "s"}</button>
          ${isSelf ? `<button class="btn-danger feed-post-del" data-del-post="${p.id}" style="margin-left:12px">Eliminar</button>` : ""}
          <div class="comment-thread" id="comments-${p.id}"></div>
        </div>
      </div>
    </article>
  `;
}

function avatarInner() { return "🎬"; }

function wireFeedItem(root) {
  $$("[data-open-profile]", root).forEach((el) => {
    el.addEventListener("click", () => {
      activateTab("profile");
      showProfile(el.dataset.openProfile);
    });
  });
  $$("[data-open-movie]", root).forEach((el) => {
    el.addEventListener("click", () => openMovieDetail(el.dataset.openMovie));
  });
  $$("[data-del-post]", root).forEach((el) => {
    el.addEventListener("click", async () => {
      if (!confirm("¿Eliminar este post?")) return;
      await api.send("DELETE", `/api/posts/${el.dataset.delPost}`);
      toast("Post eliminado");
      el.closest(".feed-post").remove();
    });
  });
  $$("[data-toggle-comments]", root).forEach((btn) => {
    btn.addEventListener("click", () => toggleComments(btn.dataset.toggleComments, btn));
  });
}

async function toggleComments(postId, btn) {
  const thread = $(`#comments-${postId}`);
  if (thread.classList.contains("is-open")) {
    thread.classList.remove("is-open");
    return;
  }
  thread.classList.add("is-open");
  if (!thread.dataset.loaded) {
    const comments = await api.get(`/api/posts/${postId}/comments`);
    renderComments(thread, postId, comments);
    thread.dataset.loaded = "1";
  }
}

function renderComments(thread, postId, comments) {
  thread.innerHTML = `
    <div class="comment-list">
      ${comments.map(commentHtml).join("")}
    </div>
    <form class="comment-form" data-comment-form="${postId}">
      <input type="text" placeholder="Escribe un comentario..." required />
      <button type="submit">Enviar</button>
    </form>
  `;
  $$("[data-open-profile]", thread).forEach((el) => {
    el.addEventListener("click", () => { activateTab("profile"); showProfile(el.dataset.openProfile); });
  });
  const form = $(`[data-comment-form="${postId}"]`, thread);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = form.querySelector("input");
    const content = input.value.trim();
    if (!content) return;
    const comment = await api.send("POST", `/api/posts/${postId}/comments`, { content });
    input.value = "";
    thread.querySelector(".comment-list").insertAdjacentHTML("beforeend", commentHtml(comment));
    const countEl = $(`[data-toggle-comments="${postId}"]`);
    const n = (parseInt(countEl.textContent.match(/\d+/)?.[0] || "0", 10)) + 1;
    countEl.textContent = `💬 ${n} comentario${n === 1 ? "" : "s"}`;
  });
}

function commentHtml(c) {
  return `
    <div class="comment-item">
      ${avatarHtml(c, 26)}
      <div class="comment-body">
        <span class="comment-author" data-open-profile="${c.author_username}">${escapeHtml(c.author_name)}</span>
        <p class="comment-text">${escapeHtml(c.content)}</p>
        <span class="feed-post-exact-time">${formatExact(c.created_at)}</span>
      </div>
    </div>
  `;
}

$("#composerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const movie_id = $("#composerMovie").value || null;
  const content = $("#composerText").value.trim();
  const watched_on = $("#composerWatchedOn").value || null;
  if (!content) return;
  try {
    await api.send("POST", "/api/posts", { movie_id, content, watched_on });
    $("#composerText").value = "";
    $("#composerWatchedOn").value = "";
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

  grid.innerHTML = movies.map(ticketHtml).join("");

  $$(".ticket", grid).forEach((card) => {
    card.addEventListener("click", () => openMovieDetail(card.dataset.movieId));
  });
}

function ticketHtml(m) {
  return `
    <div class="ticket" data-movie-id="${m.id}">
      <div class="ticket-poster">
        ${m.poster_path ? `<img src="${m.poster_path}" alt="Póster de ${escapeHtml(m.title)}">` : `<div class="no-poster">${escapeHtml(m.title)}</div>`}
      </div>
      <div class="ticket-seam"></div>
      <div class="ticket-info">
        <p class="ticket-title">${escapeHtml(m.title)}</p>
        <span class="ticket-year">${m.release_date ? m.release_date.slice(0, 4) : "s/f"}</span>
        <div class="ticket-footer">
          <span class="status-badge status-${m.status}">${STATUS_LABELS[m.status] || m.status}</span>
          <span class="ticket-rating">${m.rating ? "★ " + m.rating : ""}</span>
        </div>
        ${m.tags && m.tags.length ? `<div class="ticket-tags">${m.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
      </div>
    </div>
  `;
}

let catalogDebounce;
["#catalogSearch", "#catalogTagFilter"].forEach((sel) => {
  $(sel).addEventListener("input", () => {
    clearTimeout(catalogDebounce);
    catalogDebounce = setTimeout(loadCatalog, 300);
  });
});
$("#catalogStatusFilter").addEventListener("change", loadCatalog);

// ================= HALF-STAR WIDGET =================
function setStarsDisplay(container, rating) {
  container.dataset.rating = rating;
  $$(".star-slot", container).forEach((slot) => {
    const idx = Number(slot.dataset.index);
    const fg = $(".star-fg", slot);
    if (rating >= idx) fg.style.width = "100%";
    else if (rating >= idx - 0.5) fg.style.width = "50%";
    else fg.style.width = "0%";
  });
}

function wireStars(container) {
  $$(".star-slot", container).forEach((slot) => {
    slot.addEventListener("click", (e) => {
      const idx = Number(slot.dataset.index);
      const rect = slot.getBoundingClientRect();
      const isLeftHalf = e.clientX - rect.left < rect.width / 2;
      const rating = isLeftHalf ? idx - 0.5 : idx;
      setStarsDisplay(container, rating);
    });
  });
}

// ================= AÑADIR PELICULA (flujo de 2 pasos) =================
let movieDraft = null;

$("#openAddMovie").addEventListener("click", () => {
  $("#tmdbSearchInput").value = "";
  $("#tmdbResults").innerHTML = "";
  $("#tmdbHint").textContent = "";
  $("#addMovieStep1").style.display = "block";
  $("#addMovieStep2").style.display = "none";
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
        <button class="btn btn-accent" data-pick-tmdb>Elegir</button>
      </div>
    `).join("");

    $$("[data-pick-tmdb]", $("#tmdbResults")).forEach((btn) => {
      btn.addEventListener("click", () => {
        const data = JSON.parse(btn.closest(".tmdb-result").dataset.tmdb.replace(/&apos;/g, "'"));
        goToStep2(data);
      });
    });
  } catch (err) {
    $("#tmdbHint").style.color = "var(--danger)";
    $("#tmdbHint").textContent = err.error || "No se pudo buscar en TMDB";
  }
}
$("#tmdbSearchBtn").addEventListener("click", runTmdbSearch);
$("#tmdbSearchInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runTmdbSearch(); } });

$("#manualForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("#manualTitle").value.trim();
  const year = $("#manualYear").value.trim();
  const poster_path = $("#manualPoster").value.trim();
  if (!title) return;
  goToStep2({ title, release_date: year ? `${year}-01-01` : null, poster_path: poster_path || null });
  $("#manualForm").reset();
});

function goToStep2(data) {
  movieDraft = data;
  $("#addMovieStep1").style.display = "none";
  $("#addMovieStep2").style.display = "block";

  $("#confirmTitle").textContent = data.title;
  $("#confirmYear").textContent = data.release_date ? data.release_date.slice(0, 4) : "s/f";
  $("#confirmPoster").innerHTML = data.poster_path ? `<img src="${data.poster_path}" alt="">` : "";
  $("#confirmReview").value = "";
  $("#confirmTags").value = "";
  $("#confirmWatchedOn").value = new Date().toISOString().slice(0, 10);
  setStarsDisplay($("#confirmStars"), 0);
  wireStars($("#confirmStars"));

  setStatusChoice("vista");
}

function setStatusChoice(status) {
  $$(".status-option", $("#statusChoice")).forEach((btn) => {
    btn.classList.toggle("is-selected", btn.dataset.status === status);
  });
  $("#confirmRatingBlock").style.display = status === "vista" ? "block" : "none";
}
$$(".status-option", $("#statusChoice")).forEach((btn) => {
  btn.addEventListener("click", () => setStatusChoice(btn.dataset.status));
});

$("#backToStep1").addEventListener("click", () => {
  $("#addMovieStep1").style.display = "block";
  $("#addMovieStep2").style.display = "none";
});

$("#confirmForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const status = $(".status-option.is-selected", $("#statusChoice"))?.dataset.status || "por_ver";
  const rating = status === "vista" ? Number($("#confirmStars").dataset.rating) || null : null;
  const watched_on = status === "vista" ? ($("#confirmWatchedOn").value || null) : null;
  const post_content = $("#confirmReview").value.trim() || null;
  const tags = $("#confirmTags").value.split(",").map((t) => t.trim()).filter(Boolean);

  try {
    await api.send("POST", "/api/movies", { ...movieDraft, status, rating, watched_on, post_content, tags });
    toast(`"${movieDraft.title}" guardada en tu bitácora`);
    closeModal($("#addMovieModal"));
    loadComposerMovies();
    if ($("#view-catalog").classList.contains("is-active")) loadCatalog();
    if ($("#view-feed").classList.contains("is-active")) loadFeed();
    if ($("#view-profile").classList.contains("is-active") && currentProfileUsername === currentUser.username) {
      showProfile(currentUser.username);
    }
  } catch (err) {
    toast(err.error || "No se pudo guardar la película");
  }
});

// ================= DETALLE DE PELICULA =================
async function openMovieDetail(id) {
  const movie = await api.get(`/api/movies/${id}`);
  renderMovieDetail(movie);
  openModal($("#movieDetailModal"));
}

function renderMovieDetail(movie) {
  const content = $("#movieDetailContent");

  if (!movie.is_owner) {
    content.innerHTML = `
      <div class="detail-header">
        <div class="detail-poster">${movie.poster_path ? `<img src="${movie.poster_path}" alt="">` : ""}</div>
        <div>
          <h2 class="detail-title">${escapeHtml(movie.title)}</h2>
          <span class="ticket-year">${movie.release_date ? movie.release_date.slice(0, 4) : "s/f"}</span>
          ${movie.overview ? `<p class="detail-overview">${escapeHtml(movie.overview)}</p>` : ""}
          <div class="ticket-footer" style="margin-top:10px">
            <span class="status-badge status-${movie.status}">${STATUS_LABELS[movie.status] || movie.status}</span>
            <span class="ticket-rating">${movie.rating ? "★ " + movie.rating : ""}</span>
          </div>
          ${movie.tags.length ? `<div class="ticket-tags" style="margin-top:8px">${movie.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
        </div>
      </div>
      <div class="detail-posts">
        ${movie.posts.length ? movie.posts.map((p) => `
          <div class="detail-post-item">
            <p>${escapeHtml(p.content)}</p>
            <span class="feed-post-date">${formatExact(p.created_at)}</span>
          </div>
        `).join("") : '<p class="empty-state">Sin reseñas todavía.</p>'}
      </div>
    `;
    return;
  }

  content.innerHTML = `
    <div class="detail-header">
      <div class="detail-poster">${movie.poster_path ? `<img src="${movie.poster_path}" alt="">` : ""}</div>
      <div>
        <h2 class="detail-title">${escapeHtml(movie.title)}</h2>
        <span class="ticket-year">${movie.release_date ? movie.release_date.slice(0, 4) : "s/f"}</span>
        ${movie.overview ? `<p class="detail-overview">${escapeHtml(movie.overview)}</p>` : ""}

        <div class="detail-controls">
          <select id="detailStatus">
            <option value="vista" ${movie.status === "vista" ? "selected" : ""}>Vista</option>
            <option value="por_ver" ${movie.status === "por_ver" ? "selected" : ""}>Por ver</option>
            <option value="dropeada" ${movie.status === "dropeada" ? "selected" : ""}>Dropeada</option>
          </select>
          <input type="text" id="detailTags" placeholder="tags separados por coma" value="${movie.tags.join(", ")}" />
        </div>

        <div class="stars" id="detailStars" style="margin-top:10px" data-rating="${movie.rating || 0}">
          ${[1,2,3,4,5].map((n) => `<span class="star-slot" data-index="${n}"><span class="star-bg">★</span><span class="star-fg" style="width:0%">★</span></span>`).join("")}
        </div>

        <div style="margin-top:12px; display:flex; gap:10px;">
          <button class="btn btn-primary" id="saveDetail">Guardar cambios</button>
          <button class="btn btn-danger" id="deleteMovie">Eliminar película</button>
        </div>
      </div>
    </div>

    <div class="detail-posts">
      <form class="detail-post-form" id="detailPostForm">
        <textarea id="detailPostText" rows="2" placeholder="Escribe una reseña sobre esta película..." required></textarea>
        <button type="submit" class="btn btn-accent">Publicar</button>
      </form>
      <div id="detailPostList">
        ${movie.posts.length ? movie.posts.map(postItem).join("") : '<p class="empty-state">Sin posts todavía.</p>'}
      </div>
    </div>
  `;

  setStarsDisplay($("#detailStars", content), movie.rating || 0);
  wireStars($("#detailStars", content));

  $("#saveDetail", content).addEventListener("click", async () => {
    const status = $("#detailStatus", content).value;
    const tags = $("#detailTags", content).value.split(",").map((t) => t.trim()).filter(Boolean);
    const rating = Number($("#detailStars", content).dataset.rating) || null;
    await api.send("PATCH", `/api/movies/${movie.id}`, { status, rating, tags });
    toast("Cambios guardados");
    if ($("#view-catalog").classList.contains("is-active")) loadCatalog();
  });

  $("#deleteMovie", content).addEventListener("click", async () => {
    if (!confirm(`¿Eliminar "${movie.title}" y todas sus reseñas?`)) return;
    await api.send("DELETE", `/api/movies/${movie.id}`);
    toast("Película eliminada");
    closeModal($("#movieDetailModal"));
    loadCatalog();
    loadComposerMovies();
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
      <span class="feed-post-date">${formatExact(p.created_at)}</span>
    </div>
  `;
}

// ================= PERSONAS (buscar / seguir) =================
$("#openPeopleSearch").addEventListener("click", () => {
  $("#peopleSearchInput").value = "";
  $("#peopleResults").innerHTML = "";
  openModal($("#peopleModal"));
  $("#peopleSearchInput").focus();
});

let peopleDebounce;
$("#peopleSearchInput").addEventListener("input", () => {
  clearTimeout(peopleDebounce);
  peopleDebounce = setTimeout(runPeopleSearch, 300);
});

async function runPeopleSearch() {
  const q = $("#peopleSearchInput").value.trim();
  const box = $("#peopleResults");
  if (!q) { box.innerHTML = ""; return; }

  const results = await api.get(`/api/users/search?q=${encodeURIComponent(q)}`);
  if (!results.length) { box.innerHTML = '<p class="empty-state">Sin resultados.</p>'; return; }

  box.innerHTML = results.map((u) => `
    <div class="person-row" data-username="${u.username}">
      ${avatarHtml(u, 38)}
      <div class="person-info">
        <div class="person-name" data-open-profile="${u.username}">${escapeHtml(u.name)}</div>
        <div class="person-username">@${escapeHtml(u.username)}</div>
      </div>
      <button class="follow-btn ${u.is_following ? "is-following" : ""}" data-follow="${u.username}">
        ${u.is_following ? "Siguiendo" : "Agregar"}
      </button>
    </div>
  `).join("");

  $$("[data-open-profile]", box).forEach((el) => {
    el.addEventListener("click", () => {
      closeModal($("#peopleModal"));
      activateTab("profile");
      showProfile(el.dataset.openProfile);
    });
  });

  $$("[data-follow]", box).forEach((btn) => {
    btn.addEventListener("click", async () => {
      const username = btn.dataset.follow;
      const following = btn.classList.contains("is-following");
      await api.send(following ? "DELETE" : "POST", `/api/users/${username}/follow`);
      btn.classList.toggle("is-following");
      btn.textContent = following ? "Agregar" : "Siguiendo";
      if ($("#view-feed").classList.contains("is-active")) loadFeed();
    });
  });
}

// ================= PERFIL =================
async function showProfile(username) {
  currentProfileUsername = username;
  const box = $("#profileContent");
  box.innerHTML = '<p class="empty-state">Cargando...</p>';

  const [profile, posts] = await Promise.all([
    api.get(`/api/users/${username}`),
    api.get(`/api/posts?username=${username}`),
  ]);

  const isSelf = profile.is_self;

  box.innerHTML = `
    <div class="profile-header">
      ${avatarHtml(profile, 84)}
      <div class="profile-header-info">
        <h2 class="profile-name">${escapeHtml(profile.name)}</h2>
        <span class="profile-username">@${escapeHtml(profile.username)}</span>
        ${profile.bio ? `<p class="profile-bio">${escapeHtml(profile.bio)}</p>` : ""}
        <div class="profile-stats">
          <div class="stat"><span class="stat-num">${profile.stats.total || 0}</span><span class="stat-label">en su bitácora</span></div>
          <div class="stat"><span class="stat-num">${profile.stats.seen || 0}</span><span class="stat-label">vistas</span></div>
          <div class="stat"><span class="stat-num">${profile.stats.followers || 0}</span><span class="stat-label">seguidores</span></div>
          <div class="stat"><span class="stat-num">${profile.stats.following || 0}</span><span class="stat-label">siguiendo</span></div>
        </div>
        <div class="profile-actions">
          ${isSelf
            ? `<button class="btn btn-primary" id="profileEditBtn">Editar perfil</button>
               <button class="btn btn-primary" id="profileFavBtn">Elegir favoritas</button>`
            : `<button class="follow-btn ${profile.is_following ? "is-following" : ""}" id="profileFollowBtn">
                 ${profile.is_following ? "Siguiendo" : "Agregar"}
               </button>`}
        </div>
      </div>
    </div>

    <div class="favorites-section">
      <h3>Películas favoritas</h3>
      <div class="favorites-grid">
        ${[1,2,3,4].map((pos) => {
          const fav = profile.favorites.find((f) => f.position === pos);
          if (fav) return `<div class="favorite-slot picked" data-open-movie="${fav.id}">${fav.poster_path ? `<img src="${fav.poster_path}" alt="${escapeHtml(fav.title)}">` : escapeHtml(fav.title)}</div>`;
          return `<div class="favorite-slot">${isSelf ? "Elegir" : "—"}</div>`;
        }).join("")}
      </div>
    </div>

    <h3 style="font-size:14px; color:var(--text-muted); font-family:var(--font-mono); font-weight:500; margin-bottom:12px; text-transform:uppercase; letter-spacing:0.03em;">
      ${isSelf ? "Mis publicaciones" : "Publicaciones"}
    </h3>
    <div class="feed-list" id="profilePostList">
      ${posts.length ? posts.map(feedPostHtml).join("") : '<p class="empty-state">Todavía no hay publicaciones.</p>'}
    </div>
  `;

  wireFeedItem($("#profilePostList"));
  $$("[data-open-movie]", box).forEach((el) => {
    el.addEventListener("click", () => openMovieDetail(el.dataset.openMovie));
  });

  if (isSelf) {
    $("#profileEditBtn").addEventListener("click", openEditProfile);
    $("#profileFavBtn").addEventListener("click", openFavoritesPicker);
  } else {
    $("#profileFollowBtn").addEventListener("click", async () => {
      const btn = $("#profileFollowBtn");
      const following = btn.classList.contains("is-following");
      await api.send(following ? "DELETE" : "POST", `/api/users/${username}/follow`);
      btn.classList.toggle("is-following");
      btn.textContent = following ? "Agregar" : "Siguiendo";
    });
  }
}

// ================= EDITAR PERFIL =================
function openEditProfile() {
  $("#editName").value = currentUser.name;
  $("#editAvatar").value = currentUser.avatar_url || "";
  $("#editBio").value = currentUser.bio || "";
  openModal($("#editProfileModal"));
}

$("#editProfileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const updated = await api.send("PATCH", "/api/users/me", {
    name: $("#editName").value.trim(),
    avatar_url: $("#editAvatar").value.trim() || null,
    bio: $("#editBio").value.trim() || null,
  });
  currentUser = { ...currentUser, ...updated };
  renderUserBadge();
  toast("Perfil actualizado");
  closeModal($("#editProfileModal"));
  if (currentProfileUsername === currentUser.username) showProfile(currentUser.username);
});

// ================= FAVORITAS (elegir 4) =================
async function openFavoritesPicker() {
  const movies = await api.get("/api/movies");
  const profile = await api.get(`/api/users/${currentUser.username}`);
  favoritesDraft = profile.favorites.sort((a, b) => a.position - b.position).map((f) => f.id);

  const picker = $("#favoritesPicker");
  if (!movies.length) {
    picker.innerHTML = '<p class="empty-state">Agrega películas a tu catálogo antes de elegir tus favoritas.</p>';
  } else {
    picker.innerHTML = movies.map((m) => favoritePickHtml(m)).join("");
    wireFavoritePicker();
  }
  openModal($("#favoritesModal"));
}

function favoritePickHtml(m) {
  const pos = favoritesDraft.indexOf(m.id);
  return `
    <div class="ticket favorite-pick ${pos !== -1 ? "picked" : ""}" data-movie-id="${m.id}" style="cursor:pointer">
      <div class="ticket-poster" style="position:relative">
        ${pos !== -1 ? `<span class="pick-badge" style="position:absolute;top:6px;left:6px;z-index:1">${pos + 1}</span>` : ""}
        ${m.poster_path ? `<img src="${m.poster_path}" alt="">` : `<div class="no-poster">${escapeHtml(m.title)}</div>`}
      </div>
      <div class="ticket-seam"></div>
      <div class="ticket-info"><p class="ticket-title">${escapeHtml(m.title)}</p></div>
    </div>
  `;
}

function wireFavoritePicker() {
  $$(".favorite-pick", $("#favoritesPicker")).forEach((card) => {
    card.addEventListener("click", () => {
      const id = Number(card.dataset.movieId);
      const idx = favoritesDraft.indexOf(id);
      if (idx !== -1) {
        favoritesDraft.splice(idx, 1);
      } else {
        if (favoritesDraft.length >= 4) { toast("Ya elegiste 4 favoritas, quita una primero"); return; }
        favoritesDraft.push(id);
      }
      // re-render badges
      $$(".favorite-pick", $("#favoritesPicker")).forEach((c) => {
        const cid = Number(c.dataset.movieId);
        const cpos = favoritesDraft.indexOf(cid);
        c.classList.toggle("picked", cpos !== -1);
        const poster = $(".ticket-poster", c);
        const existingBadge = $(".pick-badge", poster);
        if (existingBadge) existingBadge.remove();
        if (cpos !== -1) {
          poster.insertAdjacentHTML("afterbegin", `<span class="pick-badge" style="position:absolute;top:6px;left:6px;z-index:1">${cpos + 1}</span>`);
        }
      });
    });
  });
}

$("#saveFavorites").addEventListener("click", async () => {
  await api.send("PUT", "/api/users/me/favorites", { movie_ids: favoritesDraft });
  toast("Favoritas actualizadas");
  closeModal($("#favoritesModal"));
  if (currentProfileUsername === currentUser.username) showProfile(currentUser.username);
});

// ---------- Init ----------
checkSession();
