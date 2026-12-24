// Botão "Instalar app": no Android e no computador usa o aviso do navegador; no iPhone mostra o passo a passo
(() => {
  const btn = document.getElementById("install-btn");
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let prompt = null;

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.warn);
  if (installed) return;
  if (ios) btn.hidden = false;

  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    prompt = e;
    btn.hidden = false;
  });
  window.addEventListener("appinstalled", () => { btn.hidden = true; });

  btn.addEventListener("click", async () => {
    if (!prompt) { document.getElementById("install-help").hidden = false; return; }
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    prompt = null;
    if (outcome === "accepted") btn.hidden = true;
  });
})();
