// Site do cliente: entrada, biblioteca e tela do artista
const EMAILJS_SERVICE_ID = "service_3lbcbeq";
const EMAILJS_TEMPLATE_ID = "template_xhy7djh";
const EMAILJS_PUBLIC_KEY = "EZAvQroJaaE5120Fy";
const PARALLEL_INDEX = 5; // artistas consultados ao mesmo tempo para montar a busca

let user = null;
let artists = [];
let filter = "all";
let trackIndex = [];
let indexDone = 0;
let generation = 0;     // muda ao sair, para descartar respostas antigas
let currentFiles = [];  // arquivos do artista aberto

if (window.emailjs) emailjs.init(EMAILJS_PUBLIC_KEY);

// ---------- telas ----------
const CIFRAS = "https://cifras.excelenciadigital.shop/";
const SCREENS = ["home", "loading", "unauthorized", "error", "library", "artist", "cifras"];
const inCifras = () => /^#cifras(=|$)/.test(location.hash);
function show(name) {
  if (inCifras()) name = "cifras"; // a área de cifras tem login próprio e não depende do login daqui
  document.body.classList.toggle("on-cifras", name === "cifras");
  $("nav-cifras").classList.toggle("active", name === "cifras");
  $("nav-multi").classList.toggle("active", name !== "cifras");
  SCREENS.forEach(s => { $("screen-" + s).hidden = s !== name; });
}

// ---------- login ----------
function initGoogleAuth() {
  try {
    google.accounts.id.initialize({
      client_id: CONFIG.CLIENT_ID,
      callback: handleCredential,
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    $("login-btn").disabled = false;
  } catch (e) { console.error("initGoogleAuth:", e); }
}

function requestLogin() {
  google.accounts.id.prompt(n => {
    if (n.isNotDisplayed() || n.isSkippedMoment()) google.accounts.id.prompt();
  });
}

async function handleCredential(response) {
  if (!response.credential) { show("error"); return; }
  show("loading");
  try {
    const r = await api("login", { credential: response.credential });
    sessionToken = r.token;
    enter(r.email, r.name, r.isAdmin);
    if (r.firstAccess) {
      $("welcome-name").textContent = r.name || "";
      $("welcome").hidden = false;
    }
  } catch (e) {
    if (e.status === 403 && e.body && e.body.error === "not_authorized") {
      user = { email: e.body.email || "" };
      $("unauth-msg").textContent = (e.body.email || "Este e-mail") + " ainda não está na lista de usuários autorizados.";
      show("unauthorized");
      return;
    }
    console.error("Erro no login:", e);
    show("error");
  }
}

async function restoreSession() {
  const saved = readSession();
  if (!saved || !saved.token) { clearSession(); show("home"); return; }
  sessionToken = saved.token;
  show("loading");
  try {
    const s = await api("session");
    if (s.token) sessionToken = s.token;
    enter(s.email, s.name || saved.name, s.isAdmin);
  } catch (e) {
    if (e.status === 401 || e.status === 403) { clearSession(); show("home"); }
    else { console.error("Erro ao restaurar sessão:", e); show("error"); }
  }
}

function enter(email, name, isAdmin) {
  user = { email, name };
  saveSession(email, name);
  $("user-email").textContent = email;
  $("user-email").hidden = false;
  $("admin-link").hidden = !isAdmin;
  $("logout-btn").hidden = false;
  show("library");
  loadArtists();
  enviarSessaoCifras();
}

// Login único: a área de cifras (no quadro) pede a sessão daqui. Só vai para o endereço das cifras.
function enviarSessaoCifras() {
  const frame = $("cifras-frame");
  if (sessionToken && frame.getAttribute("src") && frame.contentWindow) {
    frame.contentWindow.postMessage({ tipo: "multitrack:sessao", token: sessionToken }, new URL(CIFRAS).origin);
  }
}
window.addEventListener("message", e => {
  if (e.origin === new URL(CIFRAS).origin && e.source === $("cifras-frame").contentWindow
      && e.data && e.data.tipo === "cifras:pedir-sessao") enviarSessaoCifras();
});

function logout() {
  clearSession();
  generation++;
  user = null; artists = []; trackIndex = []; indexDone = 0;
  ["user-email", "admin-link", "logout-btn"].forEach(id => { $(id).hidden = true; });
  $("search").value = "";
  history.replaceState(null, "", location.pathname);
  try { google.accounts.id.disableAutoSelect(); } catch (e) {}
  show("home");
}

// ---------- dados ----------
function photoUrl(url) {
  const m = /drive\.google\.com\/thumbnail\?id=([^&]+)/.exec(url || "");
  return m ? "https://lh3.googleusercontent.com/d/" + m[1] + "=w400" : url;
}

async function fetchItems(folderId) {
  const res = await fetch(BASE + "/getArtistFiles?folderId=" + encodeURIComponent(folderId), { headers: authHeaders() });
  if (!res.ok) throw new Error("Erro ao buscar arquivos: " + res.status);
  return (await res.json()).items || [];
}

async function loadArtists() {
  const gen = generation;
  $("library-status").textContent = "Carregando artistas...";
  $("sections").innerHTML = "";
  try {
    const res = await fetch(BASE + "/getArtists", { headers: authHeaders() });
    if (res.status === 401 || res.status === 403) { logout(); return; }
    if (!res.ok) throw new Error("Erro ao buscar artistas: " + res.status);
    const data = await res.json();
    if (gen !== generation) return;
    artists = (data.artists || []).map(a => ({ ...a, photoUrl: photoUrl(a.photoUrl) }));
    $("library-status").textContent = "";
    renderLibrary();
    route();
    buildIndex(gen);
  } catch (e) {
    console.error(e);
    $("library-status").textContent = "Erro ao carregar a biblioteca. Atualize a página para tentar de novo.";
  }
}

function fileInfo(item) {
  const ext = item.name.split(".").pop().toUpperCase();
  const size = item.size ? (Math.round(item.size / 1024 / 1024 * 10) / 10).toLocaleString("pt-BR") + " MB" : "";
  return [ext, size].filter(Boolean).join(" · ");
}

// Monta o índice de músicas com várias consultas em paralelo
async function buildIndex(gen) {
  const queue = artists.slice();
  let lastRender = 0;
  async function worker() {
    while (queue.length && gen === generation) {
      const artist = queue.shift();
      try {
        const items = await fetchItems(artist.folderId);
        if (gen !== generation) return;
        items.filter(i => i.type !== "folder").forEach(item => trackIndex.push({ artist, item, key: normalize(item.name) }));
      } catch (e) { console.warn(artist.name, e); }
      indexDone++;
      if ($("search").value.trim().length >= 2 && (Date.now() - lastRender > 800 || indexDone === artists.length)) {
        lastRender = Date.now();
        renderLibrary();
      } else {
        updateIndexStatus();
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL_INDEX }, worker));
}

function updateIndexStatus() {
  const searching = $("search").value.trim().length >= 2;
  $("index-status").textContent = searching && indexDone < artists.length
    ? "Buscando músicas... " + indexDone + " de " + artists.length + " artistas verificados" : "";
}

// ---------- favoritos ----------
function favorites() {
  try { return JSON.parse(localStorage.getItem("fav_artists") || "[]"); } catch (e) { return []; }
}
function toggleFavorite(id) {
  const favs = favorites();
  const next = favs.includes(id) ? favs.filter(f => f !== id) : favs.concat(id);
  try { localStorage.setItem("fav_artists", JSON.stringify(next)); } catch (e) {}
  renderLibrary();
}

// ---------- biblioteca ----------
function normalize(str) {
  return String(str).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/gi, "").toLowerCase().trim();
}

function initials(name) {
  const all = String(name).trim().split(/\s+/);
  const words = all.filter(w => w.length > 2);
  const src = words.length ? words : all;
  return (src.length === 1 ? src[0].slice(0, 2) : src[0][0] + src[src.length - 1][0]).toUpperCase();
}

function picture(artist) {
  return '<span class="pic" data-initials="' + esc(initials(artist.name)) + '">' + (artist.photoUrl
    ? '<img src="' + esc(artist.photoUrl) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
    : esc(initials(artist.name))) + "</span>";
}

function card(a, favs) {
  const fav = favs.includes(a.folderId);
  return '<div class="artist">' +
    '<button type="button" class="artist-open" data-open="' + esc(a.folderId) + '">' + picture(a) +
    '<span class="artist-info"><span class="artist-name">' + esc(a.name) + '</span>' +
    '<span class="artist-count">' + esc(a.trackCount) + (a.trackCount === 1 ? " multitrack" : " multitracks") + '</span></span></button>' +
    '<button type="button" class="fav ' + (fav ? "active" : "") + '" data-fav="' + esc(a.folderId) + '" aria-pressed="' + fav + '" aria-label="Favoritar ' + esc(a.name) + '">' + (fav ? "♥" : "♡") + "</button></div>";
}

function section(title, list, favs, empty) {
  return '<h2 class="label">' + title + '</h2><div class="grid">' +
    (list.length ? list.map(a => card(a, favs)).join("") : '<div class="empty">' + empty + "</div>") + "</div>";
}

function highlight(text, query) {
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + query.length)) + "</mark>" + esc(text.slice(i + query.length));
}

function trackRow(name, meta, url) {
  return '<div class="track"><div class="track-info"><span class="track-name">' + name + '</span><span class="track-meta">' + esc(meta) + "</span></div>" +
    '<a class="btn small ghost" href="' + esc(url) + '" target="_blank" rel="noreferrer">↓ Baixar</a></div>';
}

function renderLibrary() {
  if (!artists.length) return;
  const favs = favorites();
  const query = $("search").value.trim();
  const q = normalize(query);
  let html = "";

  if (q) {
    const found = artists.filter(a => normalize(a.name).includes(q));
    if (found.length) html += section("ARTISTAS", found, favs, "");
    const tracks = query.length >= 2
      ? trackIndex.filter(t => t.key.includes(q)).sort((a, b) => a.item.name.localeCompare(b.item.name, "pt-BR"))
      : [];
    if (tracks.length) {
      html += '<h2 class="label">MÚSICAS</h2><div class="list">' + tracks.slice(0, 60).map(t =>
        trackRow(highlight(t.item.name, query), t.artist.name + " · " + fileInfo(t.item), t.item.downloadUrl)).join("") + "</div>";
      if (tracks.length > 60) html += '<p class="status">Mais ' + (tracks.length - 60) + " resultados. Refine a busca.</p>";
    }
    if (!html && indexDone >= artists.length) html = '<p class="status">Nada encontrado para "' + esc(query) + '".</p>';
  } else if (filter === "favorites") {
    html = section("MEUS FAVORITOS", artists.filter(a => favs.includes(a.folderId)), favs, "Toque em ♡ em um artista para guardar aqui.");
  } else if (filter === "recent") {
    html = section("ADICIONADOS RECENTEMENTE", artists.slice(0, 6), favs, "");
  } else {
    html = section("TODOS OS ARTISTAS", artists, favs, "");
  }
  $("sections").innerHTML = html;
  updateIndexStatus();
}

// ---------- tela do artista (#artista=ID, o botão Voltar do navegador funciona) ----------
function openCifras() {
  const m = /^#cifras=(.+)$/.exec(location.hash);
  const url = CIFRAS + (m ? "#/" + m[1] : "");
  const frame = $("cifras-frame");
  if (frame.getAttribute("src") !== url) frame.src = url;
  $("cifras-full").href = url;
  show("cifras");
}

function route() {
  if (inCifras()) { openCifras(); return; }
  if (!user) { show("home"); return; }
  if (!artists.length) { show("library"); return; }
  const m = /^#artista=(.+)$/.exec(location.hash);
  const artist = m && artists.find(a => String(a.folderId) === decodeURIComponent(m[1]));
  if (artist) openArtist(artist);
  else show("library");
}

async function openArtist(artist) {
  const gen = generation;
  const hash = location.hash;
  show("artist");
  window.scrollTo(0, 0);
  $("artist-head").innerHTML = picture(artist) + "<div><h1>" + esc(artist.name) + "</h1><p>" + esc(artist.trackCount) + (artist.trackCount === 1 ? " multitrack" : " multitracks") + "</p></div>";
  $("artist-search").value = "";
  $("artist-cifras").href = "#cifras=buscar/" + encodeURIComponent(artist.name);
  $("artist-files").innerHTML = '<p class="status">Carregando...</p>';
  currentFiles = [];
  try {
    const items = await fetchItems(artist.folderId);
    if (gen !== generation || hash !== location.hash) return;
    currentFiles = items;
    renderFiles();
  } catch (e) {
    console.error(e);
    if (hash === location.hash) $("artist-files").innerHTML = '<p class="status">Erro ao carregar os arquivos.</p>';
  }
}

function renderFiles() {
  const query = $("artist-search").value.trim();
  const q = normalize(query);
  const list = q ? currentFiles.filter(i => i.type !== "folder" && normalize(i.name).includes(q)) : currentFiles;
  $("artist-files").innerHTML = list.length
    ? '<div class="list">' + list.map(i => i.type === "folder"
        ? '<div class="folder">' + esc(i.name) + "</div>"
        : trackRow(highlight(i.name, query), fileInfo(i), i.downloadUrl)).join("") + "</div>"
    : '<p class="status">Nenhum arquivo encontrado.</p>';
}

// ---------- solicitação de acesso ----------
function openRequest() {
  $("request-form").reset();
  $("request-form").hidden = false;
  $("request-success").hidden = true;
  $("request-error").textContent = "";
  $("req-google").value = (user && user.email) || "";
  $("request").hidden = false;
  $("req-name").focus();
}

async function submitRequest(event) {
  event.preventDefault();
  const nome = $("req-name").value.trim();
  const emailCompra = $("req-buy").value.trim();
  const emailGoogle = $("req-google").value.trim();
  const mensagem = $("req-msg").value.trim();
  const btn = $("request-submit");
  btn.disabled = true;
  btn.textContent = "ENVIANDO...";
  $("request-error").textContent = "";
  try {
    await api("requestAccess", { nome, emailCompra, emailGoogle, mensagem });
    await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
      nome, email_compra: emailCompra, email_google: emailGoogle,
      mensagem: mensagem || "Sem mensagem adicional.",
    });
    $("request-form").hidden = true;
    $("request-success").hidden = false;
  } catch (e) {
    console.error("Erro ao enviar solicitação:", e);
    $("request-error").textContent = "Erro ao enviar. Tente de novo ou escreva para multitrackdeexcelencia@gmail.com.";
  } finally {
    btn.disabled = false;
    btn.textContent = "ENVIAR SOLICITAÇÃO";
  }
}

// ---------- eventos ----------
$("login-btn").addEventListener("click", requestLogin);
$("logout-btn").addEventListener("click", logout);
$("request-form").addEventListener("submit", submitRequest);
$("search").addEventListener("input", renderLibrary);
$("artist-search").addEventListener("input", renderFiles);
window.addEventListener("hashchange", route);
document.addEventListener("keydown", e => { if (e.key === "Escape") { $("request").hidden = true; $("welcome").hidden = true; } });

document.addEventListener("click", e => {
  const t = e.target.closest("[data-open],[data-fav],[data-filter],[data-action]");
  if (!t) { if (e.target === $("request")) $("request").hidden = true; return; }
  if (t.dataset.open) location.hash = "artista=" + encodeURIComponent(t.dataset.open);
  else if (t.dataset.fav) toggleFavorite(t.dataset.fav);
  else if (t.dataset.filter) {
    filter = t.dataset.filter;
    $("search").value = "";
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b === t));
    renderLibrary();
  }
  else if (t.dataset.action === "request") openRequest();
  else if (t.dataset.action === "close") t.closest(".overlay").hidden = true;
  else if (t.dataset.action === "close-promo") {
    $("promo").hidden = true;
    try { sessionStorage.setItem("promo_closed", "1"); } catch (err) {}
  }
  else if (t.dataset.action === "back") location.hash = "";
});

// Foto que falhar vira as iniciais do artista
document.addEventListener("error", e => {
  const box = e.target.tagName === "IMG" && e.target.closest(".pic");
  if (box) box.textContent = box.dataset.initials;
}, true);

try { if (sessionStorage.getItem("promo_closed")) $("promo").hidden = true; } catch (e) {}
// Se a biblioteca do Google carregou antes deste script, o onload não achou initGoogleAuth
if (window.google && google.accounts && google.accounts.id) initGoogleAuth();
if (inCifras()) openCifras();
restoreSession();
