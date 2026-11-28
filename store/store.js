// The store page: the apps from apps/registry.js, and Jiv's progress from this device.
(function () {
  const esc = Kit.esc;
  const apps = window.APPS || [];

  function render() {
    const answers = Kit.load("answers", 0), days = Kit.days();
    const trophies = (window.TRACKS || []).map((t) => Kit.trophy(t.id)).filter(Boolean).length;
    document.querySelector("#stats").innerHTML = answers
      ? [`🔥 ${days} day${days === 1 ? "" : "s"} in a row`, `🪙 ${Kit.coins()} coins`, `🏆 ${trophies} trophies`].map((s) => `<span>${esc(s)}</span>`).join("")
      : `<span>👋 Salut Jiv ! Your first app is ready: tap it below.</span>`;

    const live = apps.find((a) => a.status === "live");
    const { driver, paint } = Kit.kart();
    document.querySelector("#featured").innerHTML = live ? `
      <a class="featured" href="${esc(live.path)}" data-id="${esc(live.id)}" style="--from:${live.colors[0]};--to:${live.colors[1]}">
        <span class="featured-tag">New · ${esc(live.tag)}</span>
        <span class="featured-title">${esc(live.title)}</span>
        <span class="featured-sub">${esc(live.tagline)}</span>
        <span class="featured-kart">${Kit.kartSVG(paint, driver, "idle")}</span>
        <span class="featured-go">Play ›</span>
      </a>` : "";

    document.querySelector("#apps").innerHTML = apps.map((a) => {
      const soon = a.status !== "live";
      const inner = `
          <span class="app-icon" style="background:linear-gradient(135deg, ${a.colors[0]}, ${a.colors[1]})" aria-hidden="true">${a.icon}</span>
          <span class="game-body">
            <span class="game-title">${esc(a.title)}</span>
            <span class="game-sub">${esc(a.tagline)}</span>
            <span class="game-meta">${esc(a.tag)}</span>
          </span>
          <span class="get ${soon ? "soon" : ""}">${soon ? "Soon" : "Open"}</span>`;
      return soon
        ? `<li><div class="game soon" data-id="${esc(a.id)}" aria-disabled="true">${inner}</div></li>`
        : `<li><a class="game" href="${esc(a.path)}" data-id="${esc(a.id)}">${inner}</a></li>`;
    }).join("");
  }

  render();
  addEventListener("pageshow", (e) => { if (e.persisted) render(); });
})();
