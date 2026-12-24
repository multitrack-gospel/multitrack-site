// Configuração e funções usadas pelo site e pelo painel admin
const CONFIG = { CLIENT_ID: "406813732366-ivm27bscqmo9ne2sla6qck6e5tdr13se.apps.googleusercontent.com" };
const BASE = "https://us-central1-gospel-tracks-9a7bd.cloudfunctions.net";
const SESSION_KEY = "vsgospel_session";
let sessionToken = null;

const $ = id => document.getElementById(id);

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function authHeaders() {
  return sessionToken ? { Authorization: "Bearer " + sessionToken } : {};
}

// Tudo que exige permissão passa pelo servidor, que confere o login do Google.
async function api(action, data) {
  const res = await fetch(BASE + "/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ ...(data || {}), action }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || ("HTTP " + res.status));
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
}
function saveSession(email, name) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ email, name, token: sessionToken })); } catch (e) {}
}
function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  sessionToken = null;
}
