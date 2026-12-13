# Sprint 3 — Canonian Camera

Aplikasi demo toko kamera digital berbahasa Indonesia: registrasi/login lokal, katalog, detail produk, digital twin ilustratif yang dapat diputar/di-zoom, simulasi ISO/aperture/shutter, keranjang, checkout, pembayaran sandbox lokal, notifikasi in-app, dan logout.

Semua produk, merek, harga, stok, dan tarif pengiriman adalah **data contoh fiktif**. Model kamera pada viewer digambar dengan CSS untuk demo interaksi; aplikasi tidak mengunduh model 3D atau aset kamera dari produsen. Pembayaran hanya mengubah status transaksi lokal di SQLite. Tidak ada gateway, bank, e-wallet, kredensial pembayaran, email, atau layanan ongkir eksternal.

## Menjalankan aplikasi

Membutuhkan Python 3.10+ dan Flask 3.x.

```powershell
cd "Sprint 3"
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Buka <http://127.0.0.1:5000>, lalu daftar atau masuk sebelum membuka katalog. Basis data `instance/canonian.sqlite`, tabel pengguna, dan data contoh dibuat otomatis saat aplikasi pertama kali dijalankan. Skema baru juga menambahkan kolom pemilik ke database Sprint 3 yang sudah ada; data transaksi anonim lama tidak dapat diakses melalui akun.

## Akun dan sesi lokal

- Daftar dengan nama, email valid, dan kata sandi minimal 8 karakter. Email dinormalisasi dan unik; kata sandi disimpan sebagai hash scrypt melalui Werkzeug.
- Katalog dan seluruh API toko memerlukan sesi masuk. Keranjang, pesanan, dan notifikasi dibatasi per akun, sehingga akun berbeda tidak dapat mengakses data satu sama lain.
- Sesi menggunakan cookie bertanda tangan yang `HttpOnly`, `SameSite=Lax`, dan berlaku maksimal 12 jam. Login/registrasi membuat token sesi per browser yang disimpan dalam bentuk hash di SQLite; logout mencabut token sehingga cookie sesi lama yang diputar ulang tetap ditolak. Permintaan perubahan data API juga memerlukan token CSRF.
- Untuk demo, aplikasi membuat secret sesi acak saat mulai. Atur `FLASK_SECRET_KEY` di environment untuk mempertahankan sesi setelah server dimulai ulang; jangan simpan secret di repository. Jika dipasang di HTTPS, atur `FLASK_SESSION_COOKIE_SECURE=1`.

## Menjalankan tes

```powershell
python -m unittest discover -s tests -v
```

Tes memakai SQLite sementara dan tidak menyentuh basis data demo. Untuk menjalankan beberapa server demo bersamaan, atur `CANONIAN_DATABASE` ke path database yang berbeda; untuk sesi browser yang stabil antar-restart, atur `FLASK_SECRET_KEY` melalui environment.

## Cakupan sprint

- **Termasuk:** katalog/filter, detail, digital twin ilustratif interaktif, simulasi pengaturan kamera, cart, checkout, order, pembayaran simulasi berhasil/gagal, dan notifikasi.
- **Termasuk:** autentikasi pembeli lokal (daftar, masuk, keluar), proteksi endpoint toko, dan isolasi data transaksi per akun.
- **Belum termasuk:** role/admin, dashboard, perbandingan, ulasan, riwayat akun, integrasi pembayaran/ongkir/email nyata. Fitur di luar Sprint 3 tidak diimplementasikan.

> Proyek tugas perkuliahan; Canonian Camera tidak berafiliasi dengan Canon dan tidak menggunakan merek dagang atau aset resmi Canon.
