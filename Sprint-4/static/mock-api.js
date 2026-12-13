/*
 * Pengganti backend Flask untuk GitHub Pages.
 * Semua endpoint /api/* dari app.py ditiru di browser, dan datanya disimpan di
 * localStorage (per browser, tidak ada server). Isi respons dan pesan error
 * dibuat sama dengan versi Flask supaya app.js / admin.html tidak perlu diubah.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "canonian_db_v1";
  const SESSION_HOURS = 12;
  const PAYMENT_METHODS = ["QRIS", "Transfer Bank", "DANA", "OVO", "GoPay"];
  const SHIPPING = { Reguler: 18000, Ekspres: 30000, "Hari Ini": 45000 };
  const REVENUE = ["diproses", "dikirim", "selesai"];
  const FLOW = {
    menunggu_pembayaran: ["dibatalkan"],
    pembayaran_gagal: ["dibatalkan"],
    diproses: ["dikirim"],
    dikirim: ["selesai"],
  };
  const STATUS_MSG = {
    dikirim: "Pesanan {id} sedang dalam pengiriman.",
    selesai: "Pesanan {id} telah selesai. Terima kasih sudah berbelanja!",
    dibatalkan: "Pesanan {id} dibatalkan oleh admin.",
  };
  const CARD_CAPACITY = 200;
  const SHOTS = { shoot: [1, 2, 1], burst: [25, 15, 8] }; // foto, baterai, suhu
  const DEMO = {
    admin: { name: "Admin Demo", email: "admin@canonian.demo" },
    customer: { name: "Pelanggan Demo", email: "customer@canonian.demo" },
  };
  const CUSTOMER_ONLY = ["/api/cart", "/api/checkout", "/api/orders", "/api/notifications", "/api/twins"];

  // ---------- penyimpanan ----------
  let memory = null; // cadangan bila localStorage diblokir
  function freshDb() {
    const products = {};
    window.CATALOG.forEach((p) => { products[p.id] = { price: p.price, stock: p.stock }; });
    return {
      seq: { user: 2, item: 0, twin: 0, notif: 0 },
      users: [
        { id: 1, name: DEMO.admin.name, email: DEMO.admin.email, hash: null, salt: null, role: "admin", created_at: now() },
        { id: 2, name: DEMO.customer.name, email: DEMO.customer.email, hash: null, salt: null, role: "customer", created_at: now() },
      ],
      products,
      carts: {},          // userId -> [{product_id, quantity}]
      orders: [],         // terbaru di akhir
      payments: {},       // order_id -> payment
      notifications: [],
      twins: [],
      session: null,      // {user_id, name, role, expires}
    };
  }
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (_) { /* diabaikan */ }
    if (raw) { try { return JSON.parse(raw); } catch (_) { /* rusak -> buat baru */ } }
    if (memory) return memory;
    const db = freshDb();
    save(db);
    return db;
  }
  function save(db) {
    memory = db;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch (_) { /* tetap di memori */ }
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  function now() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }
  const epoch = () => Math.floor(Date.now() / 1000);

  // ---------- util ----------
  class ApiError extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
  }
  class Reply { constructor(data, status) { this.data = data; this.status = status; } }
  const fail = (message, status = 400) => { throw new ApiError(message, status); };

  function normalizeEmail(v) { return typeof v === "string" ? v.trim().toLowerCase() : ""; }
  function isValidEmail(email) {
    if (!email || email.length > 254 || /\s/.test(email)) return false;
    const at = email.indexOf("@");
    if (at < 1) return false;
    const local = email.slice(0, at), domain = email.slice(at + 1);
    if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
    const labels = domain.split(".");
    return labels.length >= 2 && labels.every((l) => l.length > 0 && l.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(l));
  }
  function randomHex(bytes) {
    const a = new Uint8Array(bytes);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function hashPassword(password, salt) {
    const text = salt + ":" + password;
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57; // cadangan bila SubtleCrypto tidak ada
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    }
    return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }
  function formatRupiah(n) { return "Rp" + Math.round(n).toLocaleString("id-ID"); }
  function shutterSeconds(v) {
    const m = /^1\/(\d+)s$/.exec(v);
    if (m) return 1 / Number(m[1]);
    return parseFloat(v.replace(/s$/, ""));
  }
  const toInt = (v) => {
    if (typeof v === "number" && Number.isInteger(v)) return v;
    if (typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v)) return parseInt(v, 10);
    return NaN;
  };

  // ---------- sesi ----------
  function currentSession(db) {
    const s = db.session;
    if (!s) return null;
    if (s.expires <= epoch()) { db.session = null; save(db); return null; }
    const user = db.users.find((u) => u.id === s.user_id);
    if (!user) { db.session = null; save(db); return null; }
    s.role = user.role; s.name = user.name;
    return s;
  }
  function beginSession(db, user) {
    db.session = { user_id: user.id, name: user.name, role: user.role, expires: epoch() + SESSION_HOURS * 3600 };
    save(db);
    return authPayload(db.session);
  }
  const authPayload = (s) => ({ user: { id: s.user_id, name: s.name, role: s.role }, csrf_token: "static-site" });

  // ---------- produk ----------
  function productRow(db, id) {
    const base = window.CATALOG.find((p) => p.id === id);
    if (!base) return null;
    const o = db.products[id] || {};
    return { ...base, price: o.price ?? base.price, stock: o.stock ?? base.stock, twin: { ...base.twin } };
  }
  const allProducts = (db) => window.CATALOG.map((p) => productRow(db, p.id));

  function cartOf(db, uid) { return (db.carts[uid] = db.carts[uid] || []); }
  function cartSnapshot(db, uid) {
    const items = cartOf(db, uid)
      .map((c) => { const p = productRow(db, c.product_id); return { p, c }; })
      .filter((x) => x.p)
      .sort((a, b) => a.p.id - b.p.id)
      .map(({ p, c }) => ({
        id: p.id, name: p.name, brand: p.brand, category: p.category, price: p.price, stock: p.stock,
        quantity: c.quantity, subtotal: p.price * c.quantity,
      }));
    return {
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
      subtotal: items.reduce((s, i) => s + i.subtotal, 0),
    };
  }

  function orderSnapshot(db, id, uid) {
    const o = db.orders.find((x) => x.id === id && x.user_id === uid);
    if (!o) return null;
    const { items, ...rest } = o;
    return {
      ...rest,
      items: items.map((i) => ({ product_name: i.product_name, quantity: i.quantity, unit_price: i.unit_price, subtotal: i.subtotal })),
      payment: db.payments[id] ? { ...db.payments[id] } : null,
    };
  }
  function addNotification(db, uid, orderId, title, message) {
    db.notifications.push({
      id: ++db.seq.notif, user_id: uid, cart_id: "account:" + uid, order_id: orderId,
      title, message, is_read: 0, created_at: now(),
    });
  }

  // ---------- digital twin ----------
  function twinTemp(t) { return Math.round(Math.max(28, t.temperature - (epoch() - t.updated_at) / 10)); }
  function syncTwins(db) {
    db.orders.forEach((o) => {
      if (!REVENUE.includes(o.status)) return;
      o.items.forEach((item) => {
        for (let unit = 1; unit <= item.quantity; unit++) {
          if (db.twins.some((t) => t.order_item_id === item.id && t.unit_no === unit)) continue;
          db.twins.push({
            id: ++db.seq.twin, order_item_id: item.id, unit_no: unit, user_id: o.user_id,
            product_id: item.product_id,
            serial: `CN-${pad(item.product_id)}-${String(item.id).padStart(5, "0")}-${unit}`,
            battery: 100, shutter_count: 0, card_photos: 0, temperature: 28, updated_at: epoch(),
          });
        }
      });
    });
    save(db);
  }
  function twinListing(db, uid) {
    syncTwins(db);
    const items = db.twins
      .filter((t) => uid == null || t.user_id === uid)
      .sort((a, b) => b.id - a.id)
      .map((t) => {
        const p = window.CATALOG.find((x) => x.id === t.product_id);
        const owner = db.users.find((u) => u.id === t.user_id);
        const temp = twinTemp(t);
        const alerts = [];
        if (t.battery <= 20) alerts.push("Baterai lemah, segera isi daya.");
        if (t.card_photos >= CARD_CAPACITY * 0.9) alerts.push("Memori hampir penuh.");
        if (temp >= 45) alerts.push("Kamera panas, istirahatkan sebentar.");
        return {
          id: t.id, serial: t.serial, name: p.name, slug: p.slug, product_id: t.product_id,
          owner: owner ? owner.name : "", battery: t.battery, shutter_count: t.shutter_count,
          card_photos: t.card_photos, card_capacity: CARD_CAPACITY, temperature: temp, alerts,
        };
      });
    return { items };
  }

  // ---------- rute ----------
  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp("^" + pattern.replace(/<(\w+)>/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
    routes.push({ method, re, keys, handler });
  };

  route("GET", "/api/auth/session", (ctx) => ({
    user: ctx.session ? { id: ctx.session.user_id, name: ctx.session.name, role: ctx.session.role } : null,
    demo_enabled: true,
    csrf_token: "static-site",
  }));

  route("POST", "/api/auth/register", async (ctx) => {
    const b = ctx.body();
    const name = String(b.name ?? "").trim();
    const email = normalizeEmail(b.email);
    const password = b.password;
    if (!(name.length >= 2 && name.length <= 80)) fail("Nama harus berisi 2–80 karakter.");
    if (!isValidEmail(email)) fail("Masukkan alamat email yang valid.");
    if (typeof password !== "string" || password.length < 8 || password.length > 128) fail("Kata sandi harus berisi 8–128 karakter.");
    if (ctx.db.users.some((u) => u.email === email)) fail("Email sudah terdaftar. Silakan masuk.", 409);
    const salt = randomHex(16);
    const user = {
      id: ++ctx.db.seq.user, name, email, salt, hash: await hashPassword(password, salt),
      role: "customer", created_at: now(),
    };
    ctx.db.users.push(user);
    return new Reply(beginSession(ctx.db, user), 201);
  });

  route("POST", "/api/auth/login", async (ctx) => {
    const b = ctx.body();
    const email = normalizeEmail(b.email);
    const password = b.password;
    if (!isValidEmail(email) || typeof password !== "string") fail("Email atau kata sandi tidak cocok.", 401);
    const user = ctx.db.users.find((u) => u.email === email);
    if (!user || !user.hash || (await hashPassword(password, user.salt)) !== user.hash) fail("Email atau kata sandi tidak cocok.", 401);
    return beginSession(ctx.db, user);
  });

  route("POST", "/api/auth/logout", (ctx) => {
    ctx.db.session = null;
    save(ctx.db);
    return { ok: true, csrf_token: "static-site" };
  });

  route("POST", "/api/auth/demo", (ctx) => {
    const role = ctx.body().role;
    if (!DEMO[role]) fail("Pilih peran demo: admin atau customer.");
    const user = ctx.db.users.find((u) => u.email === DEMO[role].email && u.role === role);
    if (!user) fail("Akun demo belum tersedia. Mulai ulang aplikasi.", 404);
    return beginSession(ctx.db, user);
  });

  // --- admin ---
  route("GET", "/api/admin/stats", (ctx) => {
    const { db } = ctx;
    const paid = db.orders.filter((o) => REVENUE.includes(o.status));
    const byStatus = {};
    db.orders.forEach((o) => { byStatus[o.status] = (byStatus[o.status] || 0) + 1; });
    return {
      customers: db.users.filter((u) => u.role === "customer").length,
      orders_total: db.orders.length,
      orders_paid: paid.length,
      revenue: paid.reduce((s, o) => s + o.total, 0),
      orders_by_status: byStatus,
      low_stock: allProducts(db).filter((p) => p.stock <= 5).length,
    };
  });

  route("GET", "/api/admin/orders", (ctx) => {
    const { db } = ctx;
    const status = (ctx.query.get("status") || "").trim();
    const items = db.orders
      .filter((o) => !status || o.status === status)
      .slice().reverse().slice(0, 100)
      .map((o) => {
        const u = db.users.find((x) => x.id === o.user_id);
        const { items: lines, ...rest } = o;
        return {
          ...rest,
          customer_name: u ? u.name : null,
          customer_email: u ? u.email : null,
          items_summary: lines.map((i) => `${i.product_name} x${i.quantity}`).join(", "),
          payment_method: db.payments[o.id] ? db.payments[o.id].method : null,
        };
      });
    const flow = {};
    Object.entries(FLOW).forEach(([k, v]) => { flow[k] = v.slice().sort(); });
    return { items, flow };
  });

  route("PATCH", "/api/admin/orders/<id>/status", (ctx) => {
    const { db } = ctx;
    const newStatus = String(ctx.body().status ?? "");
    const order = db.orders.find((o) => o.id === ctx.params.id);
    if (!order) fail("Pesanan tidak ditemukan.", 404);
    if (!(FLOW[order.status] || []).includes(newStatus)) fail(`Status ${order.status} tidak dapat diubah menjadi ${newStatus}.`, 409);
    order.status = newStatus;
    addNotification(db, order.user_id, order.id, "Status pesanan diperbarui", STATUS_MSG[newStatus].replace("{id}", order.id));
    save(db);
    return { ok: true, id: order.id, status: newStatus };
  });

  route("PATCH", "/api/admin/products/<id>", (ctx) => {
    const { db } = ctx;
    const id = toInt(ctx.params.id);
    const b = ctx.body();
    if (!productRow(db, id)) fail("Produk tidak ditemukan.", 404);
    const patch = {};
    if ("price" in b) {
      const price = toInt(b.price);
      if (Number.isNaN(price)) fail("Harga dan stok harus berupa angka.");
      if (price < 0 || price > 1000000000) fail("Harga harus antara 0 dan 1.000.000.000.");
      patch.price = price;
    }
    if ("stock" in b) {
      const stock = toInt(b.stock);
      if (Number.isNaN(stock)) fail("Harga dan stok harus berupa angka.");
      if (stock < 0 || stock > 100000) fail("Stok harus antara 0 dan 100.000.");
      patch.stock = stock;
    }
    if (!Object.keys(patch).length) fail("Tidak ada perubahan yang dikirim.");
    db.products[id] = { ...db.products[id], ...patch };
    save(db);
    return productRow(db, id);
  });

  route("GET", "/api/admin/customers", (ctx) => {
    const { db } = ctx;
    const items = db.users
      .filter((u) => u.role === "customer")
      .sort((a, b) => b.id - a.id).slice(0, 100)
      .map((u) => {
        const mine = db.orders.filter((o) => o.user_id === u.id);
        return {
          id: u.id, name: u.name, email: u.email, order_count: mine.length,
          total_spent: mine.filter((o) => REVENUE.includes(o.status)).reduce((s, o) => s + o.total, 0),
        };
      });
    return { items };
  });

  route("GET", "/api/admin/twins", (ctx) => twinListing(ctx.db, null));

  // --- katalog ---
  route("GET", "/api/products", (ctx) => {
    const search = (ctx.query.get("search") || "").trim().toLowerCase();
    const category = (ctx.query.get("category") || "").trim();
    return allProducts(ctx.db).filter((p) => {
      if (search && ![p.name, p.brand, p.category, p.description].some((f) => f.toLowerCase().includes(search))) return false;
      if (category && category !== "Semua" && p.category !== category) return false;
      return true;
    });
  });

  route("GET", "/api/products/<id>", (ctx) => {
    const p = productRow(ctx.db, toInt(ctx.params.id));
    if (!p) fail("Produk tidak ditemukan.", 404);
    return p;
  });

  route("POST", "/api/products/<id>/simulate", (ctx) => {
    const product = productRow(ctx.db, toInt(ctx.params.id));
    if (!product) fail("Produk tidak ditemukan.", 404);
    const b = ctx.body();
    const iso = toInt(b.iso);
    const aperture = Number(b.aperture);
    const shutter = String(b.shutter);
    const sceneOffset = Number(b.scene_offset ?? 0);
    if (b.iso == null || b.aperture == null || b.shutter == null || Number.isNaN(iso) || !Number.isFinite(aperture) || Number.isNaN(sceneOffset)) {
      fail("ISO, aperture, dan shutter wajib diisi dengan nilai yang valid.");
    }
    if (!Number.isFinite(sceneOffset) || sceneOffset < -12 || sceneOffset > 6) fail("Kecerahan skena tidak valid.");
    const t = product.twin;
    if (iso < t.iso_min || iso > t.iso_max) fail(`ISO harus berada di antara ${t.iso_min} dan ${t.iso_max}.`);
    if (aperture < t.aperture_min || aperture > t.aperture_max) fail(`Aperture harus berada di antara f/${t.aperture_min} dan f/${t.aperture_max}.`);
    if (!t.shutter_speeds.includes(shutter)) fail("Kecepatan rana tidak tersedia untuk kamera ini.");
    const stops =
      Math.log2(iso / 100) + 2 * Math.log2(5.6 / aperture) + Math.log2(shutterSeconds(shutter) / (1 / 125)) + sceneOffset;
    const exposure = stops < -1 ? "Cenderung gelap" : stops > 1 ? "Cenderung terang" : "Seimbang";
    return { stops: Math.round(stops * 100) / 100, exposure };
  });

  // --- keranjang ---
  route("GET", "/api/cart", (ctx) => cartSnapshot(ctx.db, ctx.uid));

  route("POST", "/api/cart/items", (ctx) => {
    const { db, uid } = ctx;
    const b = ctx.body();
    const productId = toInt(b.product_id);
    const quantity = "quantity" in b ? toInt(b.quantity) : 1;
    if (Number.isNaN(productId) || Number.isNaN(quantity)) fail("Produk dan jumlah harus berupa angka.");
    if (quantity < 1) fail("Jumlah minimal satu.");
    const product = productRow(db, productId);
    if (!product) fail("Produk tidak ditemukan.", 404);
    const cart = cartOf(db, uid);
    const existing = cart.find((c) => c.product_id === productId);
    const total = quantity + (existing ? existing.quantity : 0);
    if (total > product.stock) fail("Jumlah melebihi stok yang tersedia.", 409);
    if (existing) existing.quantity = total; else cart.push({ product_id: productId, quantity: total });
    save(db);
    return new Reply(cartSnapshot(db, uid), 201);
  });

  route("PUT", "/api/cart/items/<id>", (ctx) => {
    const { db, uid } = ctx;
    const productId = toInt(ctx.params.id);
    const quantity = toInt(ctx.body().quantity);
    if (Number.isNaN(quantity)) fail("Jumlah harus berupa angka.");
    if (quantity < 1) fail("Jumlah minimal satu.");
    const product = productRow(db, productId);
    if (!product) fail("Produk tidak ditemukan.", 404);
    const item = cartOf(db, uid).find((c) => c.product_id === productId);
    if (!item) fail("Item tidak ditemukan di keranjang.", 404);
    if (quantity > product.stock) fail("Jumlah melebihi stok yang tersedia.", 409);
    item.quantity = quantity;
    save(db);
    return cartSnapshot(db, uid);
  });

  route("DELETE", "/api/cart/items/<id>", (ctx) => {
    const productId = toInt(ctx.params.id);
    ctx.db.carts[ctx.uid] = cartOf(ctx.db, ctx.uid).filter((c) => c.product_id !== productId);
    save(ctx.db);
    return cartSnapshot(ctx.db, ctx.uid);
  });

  // --- checkout & pembayaran ---
  route("POST", "/api/checkout", (ctx) => {
    const { db, uid } = ctx;
    const b = ctx.body();
    const name = String(b.name ?? "").trim();
    const phone = String(b.phone ?? "").trim();
    const address = String(b.address ?? "").trim();
    const city = String(b.city ?? "").trim();
    const shipping = String(b.shipping ?? "").trim();
    const digits = phone.replace(/\D/g, "").length;
    if (!(name.length >= 2 && name.length <= 100)) fail("Nama penerima harus berisi 2–100 karakter.");
    if (digits < 8 || digits > 16) fail("Nomor telepon harus berisi 8–16 digit.");
    if (!(address.length >= 8 && address.length <= 250) || !(city.length >= 2 && city.length <= 100)) fail("Alamat atau kota belum lengkap.");
    if (!(shipping in SHIPPING)) fail("Pilih opsi pengiriman yang tersedia.");

    const rows = cartOf(db, uid)
      .map((c) => ({ p: productRow(db, c.product_id), quantity: c.quantity }))
      .filter((r) => r.p)
      .sort((a, b2) => a.p.id - b2.p.id);
    if (!rows.length) fail("Keranjang masih kosong.");
    if (rows.some((r) => r.quantity > r.p.stock)) fail("Stok produk berubah. Periksa kembali keranjang.", 409);

    const subtotal = rows.reduce((s, r) => s + r.p.price * r.quantity, 0);
    const shippingCost = SHIPPING[shipping];
    const id = "CC-" + randomHex(5).toUpperCase();
    db.orders.push({
      id, user_id: uid, cart_id: "account:" + uid, recipient: name, phone, address, city, shipping,
      shipping_cost: shippingCost, subtotal, total: subtotal + shippingCost, status: "menunggu_pembayaran",
      created_at: now(),
      items: rows.map((r) => ({
        id: ++db.seq.item, product_id: r.p.id, product_name: r.p.name, quantity: r.quantity,
        unit_price: r.p.price, subtotal: r.p.price * r.quantity,
      })),
    });
    db.carts[uid] = [];
    addNotification(db, uid, id, "Pesanan dibuat", `Pesanan ${id} siap dibayar dengan total ${formatRupiah(subtotal + shippingCost)}.`);
    save(db);
    return new Reply(orderSnapshot(db, id, uid), 201);
  });

  route("GET", "/api/orders/<id>", (ctx) => {
    const order = orderSnapshot(ctx.db, ctx.params.id, ctx.uid);
    if (!order) fail("Pesanan tidak ditemukan.", 404);
    return order;
  });

  route("POST", "/api/orders/<id>/pay", (ctx) => {
    const { db, uid } = ctx;
    const b = ctx.body();
    const method = String(b.method ?? "");
    const outcome = String(b.outcome ?? "");
    if (!PAYMENT_METHODS.includes(method)) fail("Metode pembayaran tidak tersedia.");
    if (outcome !== "success" && outcome !== "failure") fail("Pilih hasil pembayaran simulasi.");

    const order = db.orders.find((o) => o.id === ctx.params.id && o.user_id === uid);
    if (!order) fail("Pesanan tidak ditemukan.", 404);
    if (order.status === "diproses") fail("Pesanan ini sudah dibayar.", 409);
    if (order.status !== "menunggu_pembayaran" && order.status !== "pembayaran_gagal") fail("Status pesanan tidak dapat dibayar.");

    let paymentStatus, orderStatus, message;
    if (outcome === "success") {
      for (const item of order.items) {
        const p = productRow(db, item.product_id);
        if (!p || p.stock < item.quantity) fail("Stok tidak lagi mencukupi. Pesanan belum dibayar.", 409);
      }
      order.items.forEach((item) => {
        const p = productRow(db, item.product_id);
        db.products[item.product_id] = { ...db.products[item.product_id], stock: p.stock - item.quantity };
      });
      paymentStatus = "sukses"; orderStatus = "diproses";
      message = `Pembayaran ${order.id} berhasil. Pesanan sedang diproses.`;
    } else {
      paymentStatus = "gagal"; orderStatus = "pembayaran_gagal";
      message = `Pembayaran ${order.id} gagal. Anda dapat mencoba kembali.`;
    }
    const prev = db.payments[order.id];
    db.payments[order.id] = {
      method, amount: order.total, status: paymentStatus,
      paid_at: paymentStatus === "sukses" ? now() : null,
      attempt_count: prev ? prev.attempt_count + 1 : 1,
    };
    order.status = orderStatus;
    addNotification(db, uid, order.id, "Status pembayaran diperbarui", message);
    save(db);
    return orderSnapshot(db, order.id, uid);
  });

  // --- notifikasi ---
  route("GET", "/api/notifications", (ctx) => {
    const rows = ctx.db.notifications
      .filter((n) => n.user_id === ctx.uid)
      .sort((a, b) => b.id - a.id).slice(0, 20)
      .map(({ id, order_id, title, message, is_read, created_at }) => ({ id, order_id, title, message, is_read, created_at }));
    return { items: rows, unread: rows.filter((r) => !r.is_read).length };
  });

  route("POST", "/api/notifications/read", (ctx) => {
    ctx.db.notifications.forEach((n) => { if (n.user_id === ctx.uid) n.is_read = 1; });
    save(ctx.db);
    return { ok: true };
  });

  // --- digital twin (customer) ---
  route("GET", "/api/twins", (ctx) => twinListing(ctx.db, ctx.uid));

  route("POST", "/api/twins/<id>/action", (ctx) => {
    const { db } = ctx;
    const action = ctx.body().action;
    const t = db.twins.find((x) => x.id === toInt(ctx.params.id) && x.user_id === ctx.uid);
    if (!t) fail("Kamera tidak ditemukan.", 404);
    let { battery, shutter_count: count, card_photos: photos } = t;
    let temp = twinTemp(t);
    if (action in SHOTS) {
      const [shots, power, heat] = SHOTS[action];
      if (battery < power) fail("Baterai tidak cukup. Isi daya dulu.", 409);
      if (photos + shots > CARD_CAPACITY) fail("Memori penuh. Format kartu dulu.", 409);
      battery -= power; count += shots; photos += shots;
      temp = Math.min(60, temp + heat);
    } else if (action === "charge") {
      battery = 100;
    } else if (action === "format") {
      photos = 0;
    } else {
      fail("Aksi tidak dikenal.", 400);
    }
    Object.assign(t, { battery, shutter_count: count, card_photos: photos, temperature: temp, updated_at: epoch() });
    save(db);
    return { ok: true };
  });

  // ---------- dispatcher (meniru protect_api) ----------
  const AUTH_ROUTES = ["/api/auth/session", "/api/auth/register", "/api/auth/login", "/api/auth/logout", "/api/auth/demo"];
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

  async function handle(rawUrl, init) {
    const url = new URL(rawUrl, location.href);
    let path = url.pathname;
    const apiAt = path.indexOf("/api/");
    path = path.slice(apiAt);
    const method = ((init && init.method) || "GET").toUpperCase();
    try {
      const db = load();
      const session = currentSession(db);
      if (path === "/api/auth/logout" && !session) fail("Sesi masuk tidak ditemukan.", 401);
      if (!AUTH_ROUTES.includes(path) && !session) fail("Silakan masuk atau daftar untuk melanjutkan.", 401);
      const role = session && session.role;
      if (path.startsWith("/api/admin/") && role !== "admin") fail("Fitur ini hanya tersedia untuk admin.", 403);
      if (role === "admin" && CUSTOMER_ONLY.some((p) => path.startsWith(p))) fail("Akun admin tidak memiliki keranjang atau pesanan pribadi.", 403);

      for (const r of routes) {
        if (r.method !== method) continue;
        const m = r.re.exec(path);
        if (!m) continue;
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        const ctx = {
          db, session, uid: session ? session.user_id : null, params, query: url.searchParams,
          body() {
            let parsed = null;
            try { parsed = JSON.parse((init && init.body) || "null"); } catch (_) { /* tidak valid */ }
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail("Isi permintaan harus berupa objek JSON.");
            return parsed;
          },
        };
        const result = await r.handler(ctx);
        return result instanceof Reply ? json(result.data, result.status) : json(result);
      }
      return json({ error: "Tidak ditemukan." }, 404);
    } catch (err) {
      if (err instanceof ApiError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: "Terjadi kesalahan di aplikasi." }, 500);
    }
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input && input.url;
    if (typeof url === "string" && /^(\.?\/)?api\//.test(url.replace(/^\.\//, ""))) {
      return handle(url, init);
    }
    return realFetch(input, init);
  };

  // ---------- util halaman ----------
  window.CanonianStatic = {
    session() {
      const s = currentSession(load());
      return s ? { id: s.user_id, name: s.name, role: s.role } : null;
    },
    reset() {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* diabaikan */ }
      memory = null;
    },
  };
})();
