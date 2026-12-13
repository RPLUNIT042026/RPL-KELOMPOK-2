const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency", currency: "IDR", maximumFractionDigits: 0,
});
const shippingPrices = { Reguler: 18000, Ekspres: 30000, "Hari Ini": 45000 };
const paymentMethods = ["QRIS", "Transfer Bank", "DANA", "OVO", "GoPay"];
const state = { products: [], category: "Semua", search: "", cart: null, order: null, product: null, activeView: "catalog", paymentMethod: "QRIS", toastTimer: null, csrfToken: document.body.dataset.csrfToken };
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

async function api(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (method !== "GET") headers["X-CSRF-Token"] = state.csrfToken;
  const response = await fetch(url, {
    ...options,
    headers,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Permintaan tidak dapat diproses.");
  return body;
}

function showAuthMessage(message) {
  const element = $("#auth-message");
  element.textContent = message;
  element.classList.remove("hidden");
}

function setAuthMode(mode) {
  const registering = mode === "register";
  $("#login-form").classList.toggle("hidden", registering);
  $("#register-form").classList.toggle("hidden", !registering);
  $("#auth-title").textContent = registering ? "Buat akun baru" : "Selamat datang kembali";
  $(".auth-subtitle").textContent = registering
    ? "Daftar untuk menyimpan keranjang dan pesananmu."
    : "Masuk untuk melanjutkan perjalananmu.";
  $("#auth-message").classList.add("hidden");
  $$(".auth-tab").forEach((tab) => {
    const selected = tab.dataset.authMode === mode;
    tab.classList.toggle("selected", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
}

async function submitAuth(event, mode) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('button[type="submit"]', form);
  const fields = Object.fromEntries(new FormData(form).entries());
  if (mode === "register" && fields.password !== fields.password_confirmation) {
    showAuthMessage("Kata sandi dan konfirmasi tidak sama.");
    return;
  }
  delete fields.password_confirmation;
  button.disabled = true;
  $("#auth-message").classList.add("hidden");
  try {
    const result = await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(fields) });
    state.csrfToken = result.csrf_token;
    window.location.assign("index.html");
  } catch (error) {
    showAuthMessage(error.message);
    button.disabled = false;
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function setView(view) {
  state.activeView = view;
  $$(".page-view").forEach((section) => section.classList.toggle("hidden", section.id !== `${view}-view`));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateHeader() {
  $("#cart-count").textContent = state.cart?.count || 0;
  $$(".nav-link[data-view]").forEach((link) => link.classList.toggle("active", state.activeView === link.dataset.view));
}

function artMarkup(className = "product-art", tint = "#e9e1d5") {
  return `<div class="${className}" style="--art-bg:${tint}" aria-hidden="true"><div class="camera-mini"><i class="camera-dot"></i></div></div>`;
}

function renderProducts() {
  const grid = $("#product-grid");
  if (!state.products.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><h2>Kamera belum ditemukan</h2><p>Coba kata kunci atau kategori lain.</p></div>`;
    return;
  }
  const colors = ["#e8dfd1", "#d9e0db", "#eadfd8"];
  grid.innerHTML = state.products.map((product, index) => `
    <article class="product-card" data-product="${product.id}" tabindex="0" role="button" aria-label="Lihat ${escapeHtml(product.name)}">
      ${artMarkup("product-art", colors[index % colors.length])}
      <span class="product-tag">${escapeHtml(product.category)}</span>
      <div class="product-card-body">
        <p class="product-brand">${escapeHtml(product.brand)}</p>
        <div class="product-name-row"><h3>${escapeHtml(product.name)}</h3><p class="product-price">${rupiah.format(product.price)}</p></div>
        <div class="product-meta"><span>${escapeHtml(product.sensor)}</span><span>${product.resolution_mp} MP</span><span>Stok ${product.stock}</span></div>
        <div class="product-open">Lihat detail & simulasi foto <span>↗</span></div>
      </div>
    </article>`).join("");
  fillCardPhotos();
  $$(".product-card", grid).forEach((card) => {
    card.addEventListener("click", () => openProduct(Number(card.dataset.product)));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") openProduct(Number(card.dataset.product));
    });
  });
}

// Foto produk asli (static/products/<slug>.jpg|png|webp) dipakai bila ada.
function findPhoto(slug, done, exts = ["png", "jpg", "webp"]) {
  if (!exts.length) return;
  const probe = new Image();
  probe.onload = () => done(probe.src);
  probe.onerror = () => findPhoto(slug, done, exts.slice(1));
  probe.src = `static/products/${slug}.${exts[0]}`;
}

function fillCardPhotos() {
  state.products.forEach((product) => {
    const art = $(`.product-card[data-product="${product.id}"] .product-art`);
    if (!art) return;
    const show = (src) => { art.classList.add("has-image"); art.innerHTML = `<img src="${src}" alt="">`; };
    findPhoto(product.slug, show);
  });
}

async function loadProducts() {
  const query = new URLSearchParams();
  if (state.search) query.set("search", state.search);
  if (state.category !== "Semua") query.set("category", state.category);
  state.products = await api(`/api/products?${query}`);
  renderProducts();
}

async function openProduct(id) {
  try {
    state.product = await api(`/api/products/${id}`);
    renderProductDetail();
    setView("detail");
  } catch (error) {
    showToast(error.message);
  }
}

function renderProductDetail() {
  const p = state.product;
  const colors = { Mirrorless: "#e8dfd1", DSLR: "#d9e0db", Pocket: "#eadfd8" };
  $("#product-detail").innerHTML = `
    <div class="detail-layout">
      <section class="gallery" aria-label="Foto kamera">
        <div class="gallery-stage"><img id="product-photo" alt="Foto ${escapeHtml(p.name)}" hidden></div>
      </section>
      <section class="detail-info">
        <p class="eyebrow">${escapeHtml(p.brand)} · ${escapeHtml(p.category)}</p>
        <h1>${escapeHtml(p.name)}</h1>
        <p class="price">${rupiah.format(p.price)}</p>
        <p class="description">${escapeHtml(p.description)}</p>
        <p class="stock-line">${p.stock > 0 ? `● Tersedia · ${p.stock} unit` : "● Stok habis"}</p>
        <div class="spec-grid">
          <div class="spec"><small>Sensor</small><b>${escapeHtml(p.sensor)}</b></div>
          <div class="spec"><small>Resolusi</small><b>${p.resolution_mp} MP</b></div>
          <div class="spec"><small>Video</small><b>${escapeHtml(p.video)}</b></div>
          <div class="spec"><small>Fitur</small><b>${escapeHtml(p.feature)}</b></div>
        </div>
        <div class="detail-actions">
          <button class="button button-orange" data-action="add-cart" ${p.stock < 1 ? "disabled" : ""}>Tambah ke keranjang <span>＋</span></button>
          <button class="button button-outline" data-action="buy-now" ${p.stock < 1 ? "disabled" : ""}>Beli sekarang <span>→</span></button>
        </div>
      </section>
    </div>
    <section class="sim-section">
      <h2>Coba hasil fotonya</h2>
      <p class="muted">Pilih skena, lalu geser ISO, aperture, dan shutter. Hasilnya adalah perkiraan, bukan hasil jepretan asli ${escapeHtml(p.name)}.</p>
      <div id="photo-sim"></div>
    </section>`;
  setupViewer();
  setupSimulator();
}

let sim = null;

function setupViewer() {
  const photo = $("#product-photo");
  findPhoto(state.product.slug, (src) => { photo.src = src; photo.hidden = false; });
}

function setupSimulator() {
  const p = state.product;
  if (sim) sim.dispose();
  sim = window.PhotoSim.mount($("#photo-sim"), p, {
    simulate: (body) => api(`/api/products/${p.id}/simulate`, { method: "POST", body: JSON.stringify(body) }),
  });
}

async function refreshCart() {
  state.cart = await api("/api/cart");
  updateHeader();
  return state.cart;
}

function renderCart() {
  const cart = state.cart;
  if (!cart?.items.length) {
    $("#cart-content").innerHTML = `<div class="empty-state"><div class="empty-icon">◌</div><h2>Keranjangmu masih kosong</h2><p>Temukan kamera yang cocok untuk cerita berikutnya.</p><button class="button button-dark" data-action="back-catalog">Jelajahi kamera ↗</button></div>`;
    return;
  }
  $("#cart-content").innerHTML = `
    <p class="eyebrow">BELANJAANMU</p><h1 class="page-title">Keranjang</h1>
    <div class="cart-layout">
      <div class="cart-items">${cart.items.map((item, index) => `
        <article class="cart-item">
          <div class="cart-thumb" style="background:${["#e8dfd1","#d9e0db","#eadfd8"][index % 3]}"><div class="camera-mini"></div></div>
          <div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.brand)} · ${escapeHtml(item.category)}</p>
            <div class="quantity-control"><button data-action="quantity" data-id="${item.id}" data-change="-1" aria-label="Kurangi jumlah">−</button><span>${item.quantity}</span><button data-action="quantity" data-id="${item.id}" data-change="1" aria-label="Tambah jumlah">＋</button></div>
            <button class="remove-item" data-action="remove-cart" data-id="${item.id}">Hapus</button>
          </div><span class="cart-price">${rupiah.format(item.subtotal)}</span>
        </article>`).join("")}</div>
      <aside class="summary-card"><h3>Ringkasan</h3><div class="summary-row"><span>Subtotal (${cart.count} item)</span><span>${rupiah.format(cart.subtotal)}</span></div><div class="summary-row"><span>Pengiriman</span><span>Dihitung saat checkout</span></div><div class="summary-row total"><span>Total sementara</span><span>${rupiah.format(cart.subtotal)}</span></div><button class="button button-orange" data-action="checkout">Lanjut checkout →</button></aside>
    </div>`;
}

function renderCheckout() {
  const cart = state.cart;
  if (!cart?.items.length) {
    showToast("Tambahkan kamera ke keranjang sebelum checkout.");
    setView("cart");
    renderCart();
    return;
  }
  $("#checkout-content").innerHTML = `
    <p class="eyebrow">SATU LANGKAH LAGI</p><h1 class="page-title">Checkout</h1>
    <form id="checkout-form" class="checkout-layout">
      <section class="form-card"><h3>Informasi pengiriman</h3>
        <div class="form-field"><label for="recipient">Nama penerima</label><input id="recipient" name="name" required minlength="2" maxlength="100" autocomplete="name" placeholder="Nama lengkap"></div>
        <div class="form-field"><label for="phone">Nomor telepon</label><input id="phone" name="phone" required inputmode="tel" autocomplete="tel" placeholder="08xxxxxxxxxx"></div>
        <div class="form-field"><label for="address">Alamat lengkap</label><textarea id="address" name="address" required minlength="8" maxlength="250" autocomplete="street-address" placeholder="Jalan, nomor rumah, kecamatan"></textarea></div>
        <div class="form-field"><label for="city">Kota / Kabupaten</label><input id="city" name="city" required minlength="2" maxlength="100" autocomplete="address-level2" placeholder="Contoh: Bandung"></div>
        <div class="form-field"><label for="shipping">Pilihan pengiriman (tarif simulasi)</label><select id="shipping" name="shipping"><option value="Reguler">Reguler · ${rupiah.format(shippingPrices.Reguler)}</option><option value="Ekspres">Ekspres · ${rupiah.format(shippingPrices.Ekspres)}</option><option value="Hari Ini">Hari Ini · ${rupiah.format(shippingPrices["Hari Ini"])}</option></select></div>
      </section>
      <aside class="summary-card checkout-summary"><h3>Rincian belanja</h3>${cart.items.map((item) => `<div class="summary-row"><span>${escapeHtml(item.name)} × ${item.quantity}</span><span>${rupiah.format(item.subtotal)}</span></div>`).join("")}<div class="summary-row"><span>Subtotal</span><span id="checkout-subtotal">${rupiah.format(cart.subtotal)}</span></div><div class="summary-row"><span>Pengiriman</span><span id="checkout-shipping">${rupiah.format(shippingPrices.Reguler)}</span></div><div class="summary-row total"><span>Total</span><span id="checkout-total">${rupiah.format(cart.subtotal + shippingPrices.Reguler)}</span></div><button class="button button-orange" type="submit">Buat pesanan →</button></aside>
    </form>`;
  $("#shipping").addEventListener("change", updateCheckoutTotal);
  $("#checkout-form").addEventListener("submit", submitCheckout);
}

function updateCheckoutTotal() {
  const cost = shippingPrices[$("#shipping").value];
  $("#checkout-shipping").textContent = rupiah.format(cost);
  $("#checkout-total").textContent = rupiah.format(state.cart.subtotal + cost);
}

async function submitCheckout(event) {
  event.preventDefault();
  const button = $('button[type="submit"]', event.currentTarget);
  button.disabled = true;
  try {
    const fields = Object.fromEntries(new FormData(event.currentTarget).entries());
    state.order = await api("/api/checkout", { method: "POST", body: JSON.stringify(fields) });
    await refreshCart();
    renderPayment();
    setView("payment");
    await refreshNotifications();
  } catch (error) {
    showToast(error.message);
    button.disabled = false;
  }
}

function renderPayment() {
  const order = state.order;
  const methods = paymentMethods.map((method) => `
    <button type="button" class="payment-method ${state.paymentMethod === method ? "selected" : ""}" data-action="method" data-method="${method}">
      ${method}<small>Mode simulasi lokal</small>
    </button>`).join("");
  $("#payment-content").innerHTML = `
    <p class="eyebrow">PEMBAYARAN</p><h1 class="page-title">Selesaikan pesanan</h1>
    <div class="payment-layout">
      <section class="payment-card"><h3>Pilih metode pembayaran</h3><div class="payment-methods">${methods}</div>
        <div class="sandbox-note"><b>Sandbox lokal — bukan transaksi sungguhan.</b><br>Tidak ada data kartu, PIN, atau kredensial yang diminta. Pilih hasil simulasi untuk menyelesaikan demo.</div>
        <div class="payment-outcome"><label for="payment-outcome">Hasil simulasi</label><select id="payment-outcome"><option value="success">Berhasil</option><option value="failure">Gagal (uji skenario)</option></select></div>
        <button class="button button-orange" data-action="pay">Bayar ${rupiah.format(order.total)} →</button>
      </section>
      <aside class="summary-card"><h3>Ringkasan pesanan</h3><p class="order-reference">${order.id}</p>${order.items.map((item) => `<div class="summary-row"><span>${escapeHtml(item.product_name)} × ${item.quantity}</span><span>${rupiah.format(item.subtotal)}</span></div>`).join("")}<div class="summary-row"><span>Subtotal</span><span>${rupiah.format(order.subtotal)}</span></div><div class="summary-row"><span>${escapeHtml(order.shipping)}</span><span>${rupiah.format(order.shipping_cost)}</span></div><div class="summary-row total"><span>Total</span><span>${rupiah.format(order.total)}</span></div></aside>
    </div>`;
}

async function submitPayment() {
  const button = $('[data-action="pay"]');
  button.disabled = true;
  try {
    state.order = await api(`/api/orders/${state.order.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ method: state.paymentMethod, outcome: $("#payment-outcome").value }),
    });
    renderConfirmation();
    setView("confirmation");
    await refreshProducts();
    await refreshNotifications();
  } catch (error) {
    showToast(error.message);
    button.disabled = false;
  }
}

function renderConfirmation() {
  const order = state.order;
  const success = order.status === "diproses";
  const statusText = success ? "Pembayaran berhasil" : "Pembayaran belum berhasil";
  const method = order.payment?.method || state.paymentMethod;
  $("#confirmation-content").innerHTML = `
    <div class="confirmation-wrap"><section class="confirmation-card">
      <div class="success-mark">${success ? "✓" : "↻"}</div><p class="eyebrow">${success ? "PESANAN DITERIMA" : "COBA LAGI KAPAN SAJA"}</p>
      <h1>${statusText}</h1><p>${success ? "Pesananmu akan segera kami proses." : "Tidak ada dana yang diproses dalam simulasi ini. Pembayaran dapat dicoba kembali."}</p>
      <div class="confirmation-detail"><div class="summary-row"><span>Nomor pesanan</span><b>${order.id}</b></div><div class="summary-row"><span>Status pesanan</span><b>${success ? "Diproses" : "Pembayaran gagal"}</b></div><div class="summary-row"><span>Metode simulasi</span><b>${escapeHtml(method)}</b></div><div class="summary-row"><span>Total</span><b>${rupiah.format(order.total)}</b></div></div>
      ${success
        ? `<button class="button button-dark" data-view="catalog">Kembali ke katalog ↗</button>`
        : `<button class="button button-orange" data-action="retry-payment">Coba pembayaran lagi →</button>`}
    </section></div>`;
}

async function refreshNotifications() {
  try {
    const result = await api("/api/notifications");
    $("#notification-count").textContent = result.unread;
    $("#notification-count").classList.toggle("hidden", result.unread < 1);
    $("#notification-list").innerHTML = result.items.length
      ? result.items.map((item) => `<article class="notification-item ${item.is_read ? "" : "unread"}"><b>${escapeHtml(item.title)}</b><p>${escapeHtml(item.message)}</p><small>${escapeHtml(item.order_id)} · ${escapeHtml(item.created_at)}</small></article>`).join("")
      : `<div class="notification-empty">Belum ada pembaruan.</div>`;
    return result;
  } catch (error) {
    showToast(error.message);
    return null;
  }
}

async function openNotifications() {
  $("#notification-panel").classList.remove("hidden");
  await refreshNotifications();
  await api("/api/notifications/read", { method: "POST", body: "{}" });
  $("#notification-count").classList.add("hidden");
  $$(".notification-item").forEach((item) => item.classList.remove("unread"));
}

async function refreshProducts() {
  await loadProducts();
  if (state.product) {
    const updated = state.products.find((product) => product.id === state.product.id);
    if (updated) state.product.stock = updated.stock;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

document.addEventListener("click", async (event) => {
  const viewLink = event.target.closest("[data-view]");
  if (viewLink) {
    event.preventDefault();
    state.product = null;
    await loadProducts();
    setView(viewLink.dataset.view);
    return;
  }
  const category = event.target.closest("[data-category]");
  if (category) {
    state.category = category.dataset.category;
    $$(".category-tab").forEach((tab) => tab.classList.toggle("selected", tab === category));
    await loadProducts();
    return;
  }
  const action = event.target.closest("[data-action]");
  if (!action) return;
  try {
    switch (action.dataset.action) {
      case "cart":
        await refreshCart();
        renderCart();
        setView("cart");
        break;
      case "back-catalog":
        setView("catalog");
        break;
      case "add-cart":
        await api("/api/cart/items", { method: "POST", body: JSON.stringify({ product_id: state.product.id, quantity: 1 }) });
        await refreshCart();
        showToast(`${state.product.name} ditambahkan ke keranjang.`);
        break;
      case "buy-now":
        action.disabled = true;
        try {
          await refreshCart();
          // jangan menambah jumlah kalau kamera ini sudah ada di keranjang
          if (!state.cart.items.some((entry) => entry.id === state.product.id)) {
            await api("/api/cart/items", { method: "POST", body: JSON.stringify({ product_id: state.product.id, quantity: 1 }) });
            await refreshCart();
          }
          renderCheckout();
          setView("checkout");
        } finally {
          action.disabled = false;
        }
        break;
      case "quantity": {
        const item = state.cart.items.find((entry) => entry.id === Number(action.dataset.id));
        const quantity = item.quantity + Number(action.dataset.change);
        if (quantity < 1) break;
        state.cart = await api(`/api/cart/items/${item.id}`, { method: "PUT", body: JSON.stringify({ quantity }) });
        renderCart();
        updateHeader();
        break;
      }
      case "remove-cart":
        state.cart = await api(`/api/cart/items/${action.dataset.id}`, { method: "DELETE" });
        renderCart();
        updateHeader();
        break;
      case "checkout":
        renderCheckout();
        setView("checkout");
        break;
      case "method":
        state.paymentMethod = action.dataset.method;
        renderPayment();
        break;
      case "pay":
        await submitPayment();
        break;
      case "retry-payment":
        renderPayment();
        setView("payment");
        break;
      case "notifications":
        await openNotifications();
        break;
      case "logout":
        await api("/api/auth/logout", { method: "POST", body: "{}" });
        window.location.assign("index.html");
        break;
      case "close-notifications":
        $("#notification-panel").classList.add("hidden");
        break;
      default:
        break;
    }
  } catch (error) {
    showToast(error.message);
  }
});

if (document.body.dataset.authenticated === "true") {
  $("#search-input").addEventListener("input", (event) => {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(async () => {
      state.search = event.target.value.trim();
      await loadProducts();
    }, 180);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest("#notification-panel, [data-action='notifications']")) {
      $("#notification-panel").classList.add("hidden");
    }
  });

  (async function start() {
    try {
      await refreshCart();
      await Promise.all([loadProducts(), refreshNotifications()]);
    } catch (error) {
      $("#product-grid").innerHTML = `<div class="empty-state" style="grid-column:1/-1"><h2>Aplikasi belum siap</h2><p>${escapeHtml(error.message)}</p></div>`;
    }
  })();
} else {
  $$(".auth-tab").forEach((tab) => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
  });
  $("#login-form").addEventListener("submit", (event) => submitAuth(event, "login"));
  $("#register-form").addEventListener("submit", (event) => submitAuth(event, "register"));
}

document.addEventListener("click", (event) => {
  const link = event.target.closest("[data-open]");
  if (link) openProduct(Number(link.dataset.open));
});
