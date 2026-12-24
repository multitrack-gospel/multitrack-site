// Painel admin: o servidor confere a permissão em cada ação
let tab = "users";
let downloads = [];

const when = (t, onlyDate) => t ? new Date(t.seconds * 1000)[onlyDate ? "toLocaleDateString" : "toLocaleString"]("pt-BR") : "";
const row = (title, meta, extra) => '<div class="track"><div class="track-info"><span class="track-name">' + title + '</span><span class="track-meta">' + meta + "</span></div>" + (extra || "") + "</div>";
const list = (rows, empty) => rows.length ? '<div class="list">' + rows.join("") + "</div>" : '<p class="status">' + empty + "</p>";

async function loadTab() {
  const current = tab;
  $("add-form").hidden = tab !== "users";
  $("filter").hidden = tab === "pending";
  $("content").innerHTML = '<p class="status">Carregando...</p>';
  try {
    if (tab === "users") {
      const users = (await api("listEmails")).emails;
      if (current === tab) { downloads = users; render(); }
    } else if (tab === "downloads") {
      const d = (await api("listDownloads")).downloads;
      if (current === tab) { downloads = d; render(); }
    } else {
      const reqs = (await api("listRequests")).requests;
      if (current !== tab) return;
      setBadge(reqs.length);
      $("content").innerHTML = list(reqs.map(r => row(esc(r.nome),
        "Compra: " + esc(r.emailCompra) + "<br>Google: " + esc(r.emailGoogle) +
        (r.mensagem ? "<br><i>" + esc(r.mensagem) + "</i>" : "") + "<br>" + when(r.createdAt) +
        '<span class="row-actions"><button class="btn small" data-approve="' + esc(r.id) + '">APROVAR</button><button class="btn small quiet" data-reject="' + esc(r.id) + '">REJEITAR</button></span>')),
        "Nenhuma solicitação pendente.");
    }
  } catch (e) {
    console.error(e);
    $("content").innerHTML = '<p class="status error">Erro ao carregar.</p>';
  }
}

function render() {
  if (tab === "pending") return;
  const q = $("filter").value.toLowerCase();
  const has = (...v) => v.join(" ").toLowerCase().includes(q);
  if (tab === "users") {
    $("content").innerHTML = list(downloads.filter(u => has(u.email)).map(u => row(esc(u.email),
      when(u.addedAt, true) + (u.source === "hotmart" ? " · Hotmart" : u.source === "manual" ? " · Manual" : ""),
      '<button class="btn small quiet" data-remove="' + esc(u.email) + '">REMOVER</button>')), "Nenhum usuário encontrado.");
  } else {
    $("content").innerHTML = list(downloads.filter(d => has(d.email, d.fileName, d.artistName || "")).map(d => row(
      esc((d.artistName ? d.artistName + " — " : "") + d.fileName), esc(d.email) + " · " + when(d.downloadedAt))), "Nenhum download registrado.");
  }
}

function setBadge(n) { $("badge").textContent = n; $("badge").hidden = !n; }

async function act(action, data) {
  try { await api(action, data); }
  catch (e) { console.error(e); alert("Não foi possível concluir a ação. Tente novamente."); }
  loadTab();
}

document.addEventListener("click", e => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.tab) {
    tab = t.dataset.tab;
    $("filter").value = "";
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b === t));
    loadTab();
  } else if (t.dataset.approve) { t.disabled = true; act("approveRequest", { id: t.dataset.approve }); }
  else if (t.dataset.reject) { if (confirm("Rejeitar esta solicitação?")) act("rejectRequest", { id: t.dataset.reject }); }
  else if (t.dataset.remove) { if (confirm("Remover o acesso de " + t.dataset.remove + "?")) act("removeEmail", { email: t.dataset.remove }); }
});

$("add-form").addEventListener("submit", e => {
  e.preventDefault();
  const email = $("add-email").value.trim().toLowerCase();
  if (!email) return;
  $("add-email").value = "";
  act("addEmail", { email });
});
$("filter").addEventListener("input", render);

(async function start() {
  const saved = readSession();
  if (!saved || !saved.token) { location.replace("./"); return; }
  sessionToken = saved.token;
  try {
    const s = await api("session");
    if (s.token) sessionToken = s.token;
    saveSession(s.email, s.name || saved.name);
    if (!s.isAdmin) { location.replace("./"); return; }
    $("panel").hidden = false;
    $("admin-status").textContent = "";
    loadTab();
    api("listRequests").then(r => setBadge(r.requests.length)).catch(console.error);
  } catch (e) {
    console.error(e);
    if (e.status === 401 || e.status === 403) location.replace("./");
    else $("admin-status").textContent = "Erro ao conferir o acesso. Atualize a página.";
  }
})();
