/*
 * Simulator eksposur berbasis FOTO untuk halaman detail produk.
 *
 *  - Eksposur : brightness/contrast + overlay highlight terbakar (dari "stops").
 *  - ISO      : noise luminans + kromatik; sensor kecil lebih berisik.
 *  - Aperture : latar di-blur (depth of field); sensor besar -> bokeh lebih kuat.
 *  - Shutter  : motion blur pada subjek bergerak + guncangan tangan bila rana
 *               lambat (dikurangi stabilisasi kamera atau tripod).
 *
 * Foto ada di static/photos/. Ganti dengan foto asli (nama file sama) dan
 * isi kredit di SCENES + static/photos/CREDITS.md. Mask fokus/gerak di bawah
 * ditulis untuk komposisi foto contoh; sesuaikan bila komposisi fotomu berbeda.
 */
(function () {
  const REF_EV = 11.94; // EV100 referensi endpoint /simulate: ISO100, f/5.6, 1/125 => stops = 0

  const oval = (rx, ry, x, y) => `radial-gradient(ellipse ${rx}% ${ry}% at ${x}% ${y}%,#000 65%,transparent 100%)`;
  const SCENES = [
    { id: "landscape", label: "Lanskap siang", src: "/static/photos/scene-landscape.jpg", ev: 14, dof: 12, ap: 8, iso: 100, ratio: "640/427",
      focus: [oval(24, 55, 29, 58)], motion: { mask: oval(20, 30, 85, 72), speed: 0.25 }, credit: "danielbuechele, CC BY 2.0" },
    { id: "portrait", label: "Potret", src: "/static/photos/scene-portrait.jpg", ev: 11, dof: 30, ap: 2.8, iso: 100, ratio: "1/1",
      focus: [oval(32, 62, 50, 62), oval(22, 22, 76, 82)], motion: { mask: oval(22, 20, 78, 82), speed: 0.8 }, credit: "NASA, domain publik" },
    { id: "night", label: "Senja / cahaya redup", src: "/static/photos/scene-night.jpg", ev: 6, dof: 20, ap: 2.8, iso: 800, ratio: "640/427",
      focus: [oval(9, 48, 52, 62)], motion: { mask: oval(9, 48, 52, 62), speed: 0.2 }, credit: "SpaceX, CC0" },
  ];

  const ISO_STEPS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000, 20000, 25600, 32000, 40000, 51200, 64000, 80000, 102400];
  const AP_STEPS = [1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16, 18, 20, 22, 25, 29, 32];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const shutterSeconds = (s) => { const m = /^1\/(\d+)s$/.exec(s); return m ? 1 / Number(m[1]) : Number(String(s).replace("s", "")); };
  const stepsIn = (list, lo, hi) => {
    const out = list.filter((v) => v >= lo - 1e-9 && v <= hi + 1e-9);
    if (!out.length || Math.abs(out[0] - lo) > 1e-9) out.unshift(lo);
    return out;
  };
  const nearestIndex = (list, v) => list.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(list[best] - v) ? i : best), 0);

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  /* tile noise dibuat sekali (data URL) */
  let noiseUrls = null;
  function noiseTiles() {
    if (noiseUrls) return noiseUrls;
    const make = (chroma) => {
      const c = document.createElement("canvas"); c.width = c.height = 200;
      const g = c.getContext("2d"), img = g.createImageData(200, 200), d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const n = () => clamp(128 + (Math.random() + Math.random() + Math.random() - 1.5) * 150, 0, 255);
        if (chroma) { d[i] = n(); d[i + 1] = n(); d[i + 2] = n(); } else { d[i] = d[i + 1] = d[i + 2] = n(); }
        d[i + 3] = 255;
      }
      g.putImageData(img, 0, 0); return c.toDataURL("image/png");
    };
    noiseUrls = { mono: make(false), chroma: make(true) };
    return noiseUrls;
  }

  let uidCounter = 0;

  function mount(root, product, opts) {
    const uid = ++uidCounter;
    const twin = product.twin;
    const profile = window.sensorProfile ? window.sensorProfile(product.sensor) : { crop: 1.55, noise: 1 };
    const stab = (window.TWIN_MODELS && window.TWIN_MODELS[product.slug] && window.TWIN_MODELS[product.slug].stab) || 0;
    const isoList = stepsIn(ISO_STEPS, twin.iso_min, twin.iso_max);
    const apList = stepsIn(AP_STEPS, twin.aperture_min, twin.aperture_max);
    const shList = twin.shutter_speeds;

    const st = { scene: SCENES[0], iso: 0, ap: 0, sh: 0, tripod: false, dead: false, raf: 0, timer: 0, serverToken: 0 };

    /* ---------- DOM ---------- */
    root.textContent = "";
    const wrap = el("div", "sim");
    const chips = el("div", "sim-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Pilih skena foto");
    const stage = el("div", "sim-stage is-loading");
    const world = el("div", "sim-world");
    const imgBg = el("img", "sim-layer sim-bg"), imgFg = el("img", "sim-layer sim-fg"), imgMv = el("img", "sim-layer sim-mv");
    [imgBg, imgFg, imgMv].forEach((i) => { i.alt = ""; i.draggable = false; i.decoding = "async"; });
    imgBg.alt = "Pratinjau hasil foto simulasi";
    const clip = el("div", "sim-clip");
    world.append(imgBg, imgFg, imgMv, clip);
    const noiseA = el("div", "sim-noise sim-noise-mono"), noiseB = el("div", "sim-noise sim-noise-chroma");
    const tiles = noiseTiles();
    noiseA.style.backgroundImage = `url(${tiles.mono})`; noiseB.style.backgroundImage = `url(${tiles.chroma})`;
    const hud = el("div", "sim-hud"), chip = el("span", "sim-chip", "…");
    const badge = el("span", "sim-badge");
    stage.append(world, noiseA, noiseB, hud, chip, badge);

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.style.position = "absolute";
    const mkFilter = (id) => {
      const f = document.createElementNS(svgNS, "filter"); f.id = id; f.setAttribute("x", "-20%"); f.setAttribute("y", "-20%"); f.setAttribute("width", "140%"); f.setAttribute("height", "140%");
      const b = document.createElementNS(svgNS, "feGaussianBlur"); b.setAttribute("stdDeviation", "0 0"); f.appendChild(b); svg.appendChild(f); return b;
    };
    const motionBlur = mkFilter(`simMotion${uid}`), shakeBlur = mkFilter(`simShake${uid}`);

    const controls = el("div", "sim-controls");
    const mkSlider = (label, max) => {
      const lab = el("label"); lab.append(label + " ");
      const out = el("output"); const input = el("input"); input.type = "range"; input.min = 0; input.max = max; input.step = 1;
      lab.append(out, input); controls.appendChild(lab); return { input, out };
    };
    const sIso = mkSlider("ISO", isoList.length - 1), sAp = mkSlider("Aperture", apList.length - 1), sSh = mkSlider("Shutter", shList.length - 1);
    const tripodLab = el("label", "sim-tripod"); const tripod = el("input"); tripod.type = "checkbox";
    tripodLab.append(tripod, " Pakai tripod (tanpa guncangan tangan)");
    const notes = el("ul", "sim-notes"); notes.setAttribute("aria-live", "polite");
    const credit = el("p", "sim-credit");
    wrap.append(chips, stage, controls, tripodLab, notes, credit, svg);
    root.appendChild(wrap);

    /* ---------- skena ---------- */
    const sceneButtons = SCENES.map((sc) => {
      const b = el("button", "sim-scene", sc.label); b.type = "button"; b.dataset.scene = sc.id;
      b.addEventListener("click", () => selectScene(sc)); chips.appendChild(b); return b;
    });

    function autoBalance(sc) {
      st.iso = nearestIndex(isoList, Math.min(sc.iso, twin.iso_max));
      st.ap = nearestIndex(apList, Math.max(sc.ap, twin.aperture_min));
      const need = -(Math.log2(isoList[st.iso] / 100) + 2 * Math.log2(5.6 / apList[st.ap]) + (sc.ev - REF_EV));
      const t = Math.pow(2, need) / 125;
      st.sh = shList.reduce((best, s, i) => (Math.abs(Math.log2(shutterSeconds(s) / t)) < Math.abs(Math.log2(shutterSeconds(shList[best]) / t)) ? i : best), 0);
    }
    function selectScene(sc) {
      st.scene = sc; autoBalance(sc);
      sceneButtons.forEach((b) => { const on = b.dataset.scene === sc.id; b.classList.toggle("selected", on); b.setAttribute("aria-pressed", String(on)); });
      sIso.input.value = st.iso; sAp.input.value = st.ap; sSh.input.value = st.sh;
      stage.classList.add("is-loading"); stage.classList.remove("is-missing"); stage.style.aspectRatio = sc.ratio;
      [imgBg, imgFg, imgMv].forEach((i) => { i.src = sc.src; });
      imgFg.style.webkitMaskImage = imgFg.style.maskImage = sc.focus.join(",");
      imgMv.style.webkitMaskImage = imgMv.style.maskImage = sc.motion.mask;
      badge.hidden = true;
      credit.textContent = "Foto: " + sc.credit + "";
      requestUpdate(true);
    }
    imgBg.addEventListener("load", () => { stage.classList.remove("is-loading"); requestUpdate(); });
    imgBg.addEventListener("error", () => { stage.classList.remove("is-loading"); stage.classList.add("is-missing"); });

    // foto milik pengunjung (hanya di browser, tidak diunggah)
    const own = el("label", "sim-scene", "Pakai fotomu"), file = el("input"); file.type = "file"; file.accept = "image/*"; file.hidden = true;
    let ownUrl = null;
    own.appendChild(file); chips.appendChild(own);
    file.addEventListener("change", () => {
      const f = file.files[0]; if (!f) return;
      if (ownUrl) URL.revokeObjectURL(ownUrl);
      ownUrl = URL.createObjectURL(f);
      const probe = new Image();
      probe.onload = () => selectScene({ id: "own", src: ownUrl, ev: 12, dof: 20, ap: 4, iso: 100, ratio: `${probe.width}/${probe.height}`,
        focus: [oval(30, 45, 50, 55)], motion: { mask: oval(30, 45, 50, 55), speed: 0.6 }, credit: "fotomu sendiri (fokus dianggap di tengah)" });
      probe.src = ownUrl;
    });

    /* ---------- perhitungan & tampilan ---------- */
    function values() {
      return { iso: isoList[st.iso], ap: apList[st.ap], shutter: shList[st.sh], t: shutterSeconds(shList[st.sh]) };
    }
    function localStops(v) {
      return Math.log2(v.iso / 100) + 2 * Math.log2(5.6 / v.ap) + Math.log2(v.t * 125) + (st.scene.ev - REF_EV);
    }
    const labelFor = (s) => (s < -1 ? "Cenderung gelap" : s > 1 ? "Cenderung terang" : "Seimbang");

    function applyVisual(stopsOverride) {
      const v = values(), sc = st.scene, W = stage.clientWidth || 480, k = W / 900;
      const eff = stopsOverride ?? localStops(v);

      // eksposur
      const bright = clamp(Math.pow(2, eff * 0.5), 0.05, 3.2);
      const contrast = eff > 0 ? 1 + Math.min(eff, 3) * 0.07 : 1 - Math.min(-eff, 4) * 0.025;
      const sat = eff > 2 ? 1 - Math.min(0.55, (eff - 2) * 0.13) : 1;
      // guncangan tangan (aman bila tripod; stabilisasi memperlambat ambang)
      const thresh = Math.pow(2, st.tripod ? 99 : stab) / 60;
      const shakeStops = Math.log2(v.t / thresh);
      const shakePx = shakeStops > 0 ? Math.min(26, 1.2 + shakeStops * 3.2) * k : 0;
      shakeBlur.setAttribute("stdDeviation", `${(shakePx * 0.7).toFixed(2)} ${(shakePx * 0.42).toFixed(2)}`);
      world.style.filter = `${shakePx > 0.15 ? `url(#simShake${uid}) ` : ""}brightness(${bright.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${sat.toFixed(3)})`;
      clip.style.opacity = eff > 0.8 ? Math.min(0.85, (eff - 0.8) * 0.22).toFixed(3) : "0";

      // depth of field: sensor besar -> bokeh lebih kuat
      const bgBlur = Math.min(22, Math.max(0, sc.dof / (v.ap * profile.crop) - 0.4)) * k;
      imgBg.style.filter = bgBlur > 0.25 ? `blur(${bgBlur.toFixed(2)}px)` : "none";

      // motion blur subjek
      const mvPx = Math.min(60, sc.motion.speed * v.t * W);
      motionBlur.setAttribute("stdDeviation", `${(mvPx / 2.2).toFixed(2)} 0`);
      imgMv.style.filter = mvPx > 0.7 ? `url(#simMotion${uid})` : "none";
      imgMv.style.opacity = mvPx > 0.7 ? "1" : "0";

      // noise ISO
      const isoF = Math.log2(v.iso / 100) / 6;
      const under = eff < 0 ? Math.min(-eff, 4) * 0.09 : 0;
      const noise = clamp(isoF * 0.5 * profile.noise * (1 + under), 0, 0.85);
      noiseA.style.opacity = noise.toFixed(3); noiseB.style.opacity = (noise * 0.55).toFixed(3);

      // teks
      sIso.out.textContent = v.iso.toLocaleString("id-ID");
      sAp.out.textContent = "f/" + v.ap;
      sSh.out.textContent = v.shutter;
      hud.textContent = `ISO ${v.iso.toLocaleString("id-ID")} · f/${v.ap} · ${v.shutter}`;
      renderNotes({ eff, bgBlur, noise, mvPx, shakePx, v });
      return eff;
    }

    function renderNotes(m) {
      const { eff, bgBlur, noise, mvPx, shakePx, v } = m;
      const lines = [];
      lines.push(eff < -1 ? "Foto akan gelap: detail bayangan hilang. Buka bukaan, naikkan ISO, atau perlambat rana."
        : eff > 1 ? "Foto akan terlalu terang: area cerah bisa terbakar. Kecilkan bukaan, turunkan ISO, atau percepat rana."
          : "Eksposur seimbang untuk skena ini.");
      lines.push(bgBlur > 6 ? `Bukaan f/${v.ap} pada sensor ${product.sensor} membuat latar sangat blur (bokeh).`
        : bgBlur > 1.5 ? "Latar mulai blur; subjek terpisah dari latar." : "Bukaan kecil: hampir seluruh bidang foto tajam.");
      lines.push(noise > 0.32 ? `ISO ${v.iso.toLocaleString("id-ID")} menimbulkan noise yang jelas${profile.noise > 1 ? " — sensor kecil lebih berisik" : profile.noise < 0.8 ? " — sensor full frame lebih bersih" : ""}.`
        : noise > 0.12 ? "Noise mulai terlihat." : "ISO rendah: gambar bersih.");
      if (shakePx > 0.5) lines.push("Rana terlalu lambat untuk dipegang tangan: foto goyang. Pakai tripod" + (stab ? " atau andalkan stabilisasi yang lebih kuat." : "."));
      else if (mvPx > 3) lines.push("Rana lambat: subjek yang bergerak tampak blur (motion blur).");
      else lines.push("Rana cukup cepat: gerakan subjek tampak membeku.");
      notes.textContent = "";
      lines.forEach((t) => notes.appendChild(el("li", "", t)));
    }

    function requestUpdate(immediate) {
      if (st.dead) return;
      if (!st.raf) st.raf = requestAnimationFrame(() => { st.raf = 0; applyVisual(); });
      clearTimeout(st.timer);
      st.timer = setTimeout(askServer, immediate ? 0 : 120);
    }

    async function askServer() {
      if (st.dead) return;
      const v = values(), token = ++st.serverToken;
      try {
        const r = await opts.simulate({ iso: v.iso, aperture: v.ap, shutter: v.shutter, scene_offset: +(st.scene.ev - REF_EV).toFixed(3) });
        if (st.dead || token !== st.serverToken) return;
        chip.textContent = `${r.exposure} · ${r.stops > 0 ? "+" : ""}${r.stops} stop`;
        chip.dataset.level = r.exposure === "Seimbang" ? "ok" : "warn";
        if (opts.onResult) opts.onResult(r);
        if (Math.abs(r.stops - localStops(v)) > 0.06) applyVisual(r.stops);
      } catch (e) {
        if (st.dead || token !== st.serverToken) return;
        chip.textContent = e.message; chip.dataset.level = "bad";
      }
    }

    [[sIso, "iso"], [sAp, "ap"], [sSh, "sh"]].forEach(([s, key]) => s.input.addEventListener("input", () => { st[key] = Number(s.input.value); requestUpdate(); }));
    tripod.addEventListener("change", () => { st.tripod = tripod.checked; requestUpdate(); });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => requestUpdate()) : null;
    if (ro) ro.observe(stage);

    selectScene(SCENES[0]);
    return {
      dispose() { st.dead = true; cancelAnimationFrame(st.raf); clearTimeout(st.timer); if (ro) ro.disconnect(); },
    };
  }

  window.PhotoSim = { mount, scenes: SCENES };
})();
