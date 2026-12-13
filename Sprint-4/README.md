# Sprint 4 — Canonian Camera (versi GitHub Pages)

Versi statis dari aplikasi toko kamera Flask. Semua fitur sama (login/daftar, akun demo customer & admin, katalog, simulasi foto, keranjang, checkout, pembayaran simulasi, notifikasi, Kamera Saya / digital twin, panel admin), tetapi **tanpa server**: backend Flask + SQLite diganti `static/mock-api.js` yang berjalan di browser.

- Data (akun, keranjang, pesanan, stok) disimpan di `localStorage` **per browser**. Tidak dibagikan antar perangkat dan hilang jika data situs dihapus.
- Katalog awal ada di `static/catalog-data.js` (dibuat dari `database/seed.sql` versi Flask).
- Tombol "Reset data demo" di halaman login mengembalikan semuanya ke kondisi awal.
- Kata sandi di-hash (SHA-256 + salt) hanya untuk demo; jangan dipakai untuk akun sungguhan.

## Deploy ke GitHub Pages
1. Taruh folder ini di repo (mis. `RPL-KELOMPOK-2/Sprint-4/`), lalu `git add . && git commit -m "Sprint 4" && git push`.
2. Repo → Settings → Pages → Source: *Deploy from a branch* → Branch `main` / `(root)`.
3. Buka `https://<user>.github.io/<repo>/Sprint-4/`.

## Menjalankan lokal
```
python -m http.server 8000
```
lalu buka <http://localhost:8000>.

> Proyek tugas perkuliahan; Canonian Camera tidak berafiliasi dengan Canon dan tidak menggunakan merek dagang atau aset resmi Canon.
