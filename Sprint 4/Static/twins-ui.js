// Halaman "Kamera Saya": kondisi digital twin diperbarui tiap 4 detik.
(function () {
  const view = document.querySelector("#twins-view");
  if (!view) return;
  const list = view.querySelector(".twin-list");
  const nav = document.querySelector("[data-twins]");

  const card = (t) => `
    <article class="twin-card">
      <img src="/static/products/${escapeHtml(t.slug)}.png" alt="">
      <h3>${escapeHtml(t.name)}</h3><p class="muted">No. seri ${escapeHtml(t.serial)}</p>
      <dl>
        <div><dt>Baterai</dt><dd>${t.battery}%</dd><progress max="100" value="${t.battery}"></progress></div>
        <div><dt>Memori</dt><dd>${t.card_photos}/${t.card_capacity}</dd><progress max="${t.card_capacity}" value="${t.card_photos}"></progress></div>
        <div><dt>Total jepretan</dt><dd>${t.shutter_count}</dd></div>
        <div><dt>Suhu</dt><dd>${t.temperature}°C</dd></div>
      </dl>
      ${t.alerts.map((a) => `<p class="twin-alert">${escapeHtml(a)}</p>`).join("") || '<p class="twin-ok">Kondisi normal</p>'}
      <div class="twin-actions">
        <button data-act="shoot" data-twin="${t.id}">Ambil foto</button>
        <button data-act="burst" data-twin="${t.id}">Beruntun 25x</button>
        <button data-act="charge" data-twin="${t.id}">Isi daya</button>
        <button data-act="format" data-twin="${t.id}">Format kartu</button>
      </div>
      <button class="twin-link" data-open="${t.product_id}">Coba simulasi foto →</button>
    </article>`;

  async function load() {
    try {
      const { items } = await api("/api/twins");
      list.innerHTML = items.map(card).join("") ||
        '<p class="muted">Belum ada kamera. Kembaran digital dibuat otomatis setelah pembayaran berhasil.</p>';
    } catch (error) {
      showToast(error.message);
    }
  }

  nav.addEventListener("click", () => { setView("twins"); load(); });
  new MutationObserver(() => {
    const open = !view.classList.contains("hidden");
    nav.classList.toggle("active", open);
    if (open) document.querySelectorAll(".nav-link[data-view]").forEach((l) => l.classList.remove("active"));
  }).observe(view, { attributes: true, attributeFilter: ["class"] });

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-act]");
    if (!button) return;
    try {
      await api(`/api/twins/${button.dataset.twin}/action`, { method: "POST", body: JSON.stringify({ action: button.dataset.act }) });
      await load();
    } catch (error) {
      showToast(error.message);
    }
  });
  setInterval(() => { if (!view.classList.contains("hidden") && !document.hidden) load(); }, 4000);
})();
