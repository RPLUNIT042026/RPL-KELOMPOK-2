/*
 * Konfigurasi digital twin 3D per kamera. Kunci = slug produk di database.
 * Ukuran dalam milimeter, mengacu pada dimensi resmi (dibulatkan) bodi + lensa kit
 * dalam posisi terlipat. Bentuk dibuat prosedural dengan primitif Three.js, jadi
 * hasilnya MENDEKATI siluet kamera asli (bukan replika detail / aset resmi).
 *
 *  type      : mirrorless | dslr | compact
 *  body      : [lebar, tinggi, tebal total termasuk grip]
 *  gripOut   : seberapa jauh grip menonjol ke depan
 *  hump      : {w,h,d,x}  EVF / rumah viewfinder di atas bodi (mirrorless/compact)
 *  prism     : {w,h}      pentaprisma (DSLR)
 *  lens      : sections [{r,len,ring?}] dari mount ke depan; fixed = lensa tetap
 *  stab      : perkiraan stabilisasi gambar (stop) untuk simulator guncangan tangan
 *              -> PERKIRAAN, verifikasi ke spesifikasi resmi sebelum dipublikasikan.
 */
(function () {
  const BLACK = "#121214";
  const SILVER = "#c4c4c8";

  const M = {
    "canon-eos-r50": {
      type: "mirrorless", body: [116, 86, 69], gripOut: 14, bodyColor: BLACK,
      hump: { w: 46, h: 15, d: 40, x: 0 }, flash: true, dials: ["mode"], mountDot: "#c8202b",
      lens: { mountR: 31, sections: [{ r: 34.5, len: 30, ring: "zoom" }, { r: 31, len: 14 }] },
      stab: 4, tilt: "none",
    },
    "canon-eos-r8": {
      type: "mirrorless", body: [133, 86, 70], gripOut: 16, bodyColor: BLACK,
      hump: { w: 54, h: 17, d: 48, x: 0 }, dials: ["mode"], mountDot: "#c8202b",
      lens: { mountR: 31, sections: [{ r: 34.5, len: 30, ring: "zoom" }, { r: 31, len: 14 }] },
      stab: 4,
    },
    "canon-eos-r6-mark-ii": {
      type: "mirrorless", body: [138, 98, 88], gripOut: 26, bodyColor: BLACK,
      hump: { w: 60, h: 21, d: 58, x: 0 }, dials: ["mode", "front"], mountDot: "#c8202b",
      lens: { mountR: 31, sections: [{ r: 38, len: 58, ring: "zoom" }, { r: 34, len: 30 }] },
      stab: 8,
    },
    "canon-eos-90d": {
      type: "dslr", body: [141, 105, 77], gripOut: 22, bodyColor: BLACK,
      prism: { w: 62, h: 32 }, flash: true, dials: ["mode", "front"], mountDot: "#c8202b",
      lens: { mountR: 33, sections: [{ r: 38, len: 32, ring: "zoom" }, { r: 33, len: 64, ring: "focus" }] },
      stab: 4,
    },
    "canon-eos-2000d": {
      type: "dslr", body: [129, 101, 78], gripOut: 20, bodyColor: BLACK,
      prism: { w: 56, h: 28 }, flash: true, dials: ["mode"], mountDot: "#c8202b",
      lens: { mountR: 33, sections: [{ r: 34.5, len: 38, ring: "zoom" }, { r: 30, len: 23, ring: "focus" }] },
      stab: 4,
    },
    "canon-powershot-g7-x-mark-iii": {
      type: "compact", body: [105, 61, 41], gripOut: 6, bodyColor: BLACK, plate: SILVER, plateH: 9,
      hump: { w: 26, h: 7, d: 22, x: 22 }, dials: ["mode"], lensOffset: [-8, 0],
      lens: { fixed: true, mountR: 22, sections: [{ r: 23, len: 14, ring: "zoom", color: SILVER }, { r: 20, len: 8 }] },
      stab: 3,
    },
    "sony-alpha-a7-iv": {
      type: "mirrorless", body: [131, 96, 80], gripOut: 28, bodyColor: BLACK,
      hump: { w: 62, h: 23, d: 60, x: 0 }, dials: ["mode", "front", "ev"], mountDot: "#f2f2f2",
      lens: { mountR: 33, sections: [{ r: 36, len: 54, ring: "zoom" }, { r: 33, len: 29 }] },
      stab: 5.5,
    },
    "sony-zv-e10": {
      type: "mirrorless", body: [115, 64, 45], gripOut: 14, bodyColor: BLACK, nvf: true, mic: true,
      dials: ["mode"], mountDot: "#f2f2f2",
      lens: { mountR: 31, sections: [{ r: 32.5, len: 22, ring: "zoom" }, { r: 29, len: 8 }] },
      stab: 3,
    },
    "nikon-z6-ii": {
      type: "mirrorless", body: [134, 101, 70], gripOut: 26, bodyColor: BLACK,
      hump: { w: 76, h: 22, d: 52, x: 0 }, dials: ["mode", "front"], oledTop: true, mountDot: "#f2f2f2",
      lens: { mountR: 36, sections: [{ r: 39, len: 58, ring: "zoom" }, { r: 36, len: 30 }] },
      stab: 5,
    },
    "nikon-d3500": {
      type: "dslr", body: [124, 97, 70], gripOut: 20, bodyColor: BLACK,
      prism: { w: 54, h: 28 }, flash: true, dials: ["mode"], mountDot: "#f2f2f2",
      lens: { mountR: 33, sections: [{ r: 32, len: 40, ring: "zoom" }, { r: 28, len: 22, ring: "focus" }] },
      stab: 4,
    },
    "fujifilm-x-t30-ii": {
      type: "mirrorless", body: [118, 83, 47], gripOut: 6, bodyColor: BLACK, plate: SILVER, plateH: 10,
      hump: { w: 34, h: 17, d: 34, x: 36 }, dials: ["fuji"], lensOffset: [-4, 0],
      lens: { mountR: 31, sections: [{ r: 31, len: 30, ring: "zoom" }, { r: 28, len: 14 }] },
      stab: 3,
    },
    "fujifilm-x100vi": {
      type: "compact", body: [128, 75, 55], gripOut: 6, bodyColor: BLACK, plate: SILVER, plateH: 14, plateBottom: 9,
      hump: { w: 34, h: 14, d: 34, x: 40 }, dials: ["fuji"], lensOffset: [-8, -2], ovf: true,
      lens: { fixed: true, mountR: 27, sections: [{ r: 27, len: 14, ring: "zoom", color: SILVER }, { r: 24, len: 20, color: SILVER }] },
      stab: 6,
    },
  };

  /* Pengali kekuatan efek (menyesuaikan karakter sensor kamera) */
  function sensorProfile(sensorText) {
    const s = String(sensorText || "").toLowerCase();
    if (s.includes("full")) return { crop: 1.0, noise: 0.72 };
    if (s.includes("1 inci") || s.includes("1-inch") || s.includes("1 inch")) return { crop: 2.7, noise: 1.35 };
    return { crop: 1.55, noise: 1.0 }; // APS-C
  }

  window.TWIN_MODELS = M;
  window.sensorProfile = sensorProfile;
})();
