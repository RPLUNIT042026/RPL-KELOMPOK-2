-- Katalog kamera nyata (spesifikasi dari halaman resmi produsen; lihat SPEC_SOURCES.md).
-- Aman dijalankan berulang kali: spesifikasi diperbarui, tetapi harga dan stok
-- hasil edit admin TIDAK ditimpa (kecuali baris tersebut masih produk fiktif lama).
INSERT INTO products
    (id, slug, name, brand, category, description, sensor, resolution_mp, video, feature, kit_lens, price, stock)
VALUES
    (1, 'canon-eos-r50', 'Canon EOS R50', 'Canon', 'Mirrorless',
     'Mirrorless APS-C paling ringkas di keluarga Canon EOS R. Cocok untuk pemula yang ingin naik kelas dari kamera ponsel. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 24.2, '4K 30 fps', 'Dual Pixel CMOS AF II dengan deteksi subjek', 'RF-S18-45mm f/4.5-6.3 IS STM', 11500000, 9),
    (2, 'canon-eos-r8', 'Canon EOS R8', 'Canon', 'Mirrorless',
     'Full frame ringan untuk foto dan video hybrid, dengan autofokus pintar yang mengenali orang, hewan, dan kendaraan. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'Full frame', 24.2, '4K 60 fps', 'Sensor full frame dalam bodi ringan', 'RF24-50mm f/4.5-6.3 IS STM', 25000000, 6),
    (3, 'canon-eos-r6-mark-ii', 'Canon EOS R6 Mark II', 'Canon', 'Mirrorless',
     'Kamera full frame kelas serius untuk olahraga, pernikahan, dan satwa dengan stabilisasi bodi dan burst sangat cepat. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'Full frame', 24.2, '4K 60 fps', 'Stabilisasi bodi 5-axis dan burst elektronik cepat', 'RF24-105mm f/4-7.1 IS STM', 43000000, 4),
    (4, 'canon-eos-90d', 'Canon EOS 90D', 'Canon', 'DSLR',
     'DSLR APS-C beresolusi tinggi dengan jendela bidik optik dan daya tahan baterai yang sangat baik. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 32.5, '4K 30 fps', 'Autofokus 45 titik cross-type dan burst 10 fps', 'EF-S18-135mm f/3.5-5.6 IS USM', 17500000, 5),
    (5, 'canon-eos-2000d', 'Canon EOS 2000D', 'Canon', 'DSLR',
     'DSLR entry-level yang bersahabat untuk belajar eksposur dan komposisi dari nol. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 24.1, 'Full HD 30 fps', 'Mode panduan dan Wi-Fi/NFC untuk pemula', 'EF-S18-55mm f/3.5-5.6 IS II', 6500000, 10),
    (6, 'canon-powershot-g7-x-mark-iii', 'Canon PowerShot G7 X Mark III', 'Canon', 'Pocket',
     'Kamera saku dengan sensor 1 inci dan lensa terang, favorit para vlogger dan pembuat konten perjalanan. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     '1 inci', 20.1, '4K 30 fps', 'Lensa 24-100 mm f/1.8-2.8 dan live streaming', 'Lensa tetap 24-100mm f/1.8-2.8', 11500000, 7),
    (7, 'sony-alpha-a7-iv', 'Sony Alpha A7 IV', 'Sony', 'Mirrorless',
     'Hybrid full frame 33 MP yang seimbang untuk fotografer profesional maupun kreator video. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'Full frame', 33.0, '4K 60 fps', 'Real-time Tracking AF dan stabilisasi bodi', 'FE 28-70mm f/3.5-5.6 OSS', 38000000, 3),
    (8, 'sony-zv-e10', 'Sony ZV-E10', 'Sony', 'Mirrorless',
     'Mirrorless APS-C yang dirancang untuk vlogging, lengkap dengan layar putar dan mode product showcase. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 24.2, '4K 30 fps', 'Layar vari-angle dan mikrofon arah untuk vlog', 'E PZ 16-50mm f/3.5-5.6 OSS', 10000000, 8),
    (9, 'nikon-z6-ii', 'Nikon Z6 II', 'Nikon', 'Mirrorless',
     'Full frame serbaguna yang unggul di cahaya redup dengan dua slot kartu untuk pekerjaan penting. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'Full frame', 24.5, '4K 30 fps', 'Stabilisasi bodi 5-axis dan dua slot kartu', 'NIKKOR Z 24-70mm f/4 S', 25300000, 4),
    (10, 'nikon-d3500', 'Nikon D3500', 'Nikon', 'DSLR',
     'DSLR pemula dengan bodi ringan, grip nyaman, dan mode panduan yang menjelaskan tiap pengaturan. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 24.2, 'Full HD 60 fps', 'Mode Guide dan baterai tahan lama', 'AF-P DX 18-55mm f/3.5-5.6G VR', 6900000, 9),
    (11, 'fujifilm-x-t30-ii', 'Fujifilm X-T30 II', 'Fujifilm', 'Mirrorless',
     'Mirrorless bergaya retro dengan dial fisik dan warna JPEG khas Fujifilm yang siap pakai. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 26.1, '4K 30 fps', 'Film Simulation khas Fujifilm dan kontrol dial', 'XC15-45mm f/3.5-5.6 OIS PZ', 14500000, 5),
    (12, 'fujifilm-x100vi', 'Fujifilm X100VI', 'Fujifilm', 'Pocket',
     'Kamera saku premium berlensa tetap dengan sensor 40 MP, populer untuk fotografi jalanan. Kamera ini nyata; nama merek dan model hanya disebut sebagai referensi, toko ini demo tugas kuliah dan tidak berafiliasi dengan produsen. Harga adalah perkiraan.',
     'APS-C', 40.2, '6,2K 30 fps', 'Lensa tetap 23 mm f/2, stabilisasi bodi, viewfinder hybrid', 'Lensa tetap 23mm f/2', 32000000, 2)
ON CONFLICT(id) DO UPDATE SET
    price = CASE WHEN products.slug = excluded.slug THEN products.price ELSE excluded.price END,
    stock = CASE WHEN products.slug = excluded.slug THEN products.stock ELSE excluded.stock END,
    slug = excluded.slug,
    name = excluded.name,
    brand = excluded.brand,
    category = excluded.category,
    description = excluded.description,
    sensor = excluded.sensor,
    resolution_mp = excluded.resolution_mp,
    video = excluded.video,
    feature = excluded.feature,
    kit_lens = excluded.kit_lens;

INSERT INTO digital_twins
    (product_id, iso_min, iso_max, aperture_min, aperture_max, shutter_speeds)
VALUES
    (1, 100, 32000, 4.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]'),
    (2, 100, 102400, 4.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]'),
    (3, 100, 102400, 4.0, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s", "1/8000s"]'),
    (4, 100, 25600, 3.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s", "1/8000s"]'),
    (5, 100, 6400, 3.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]'),
    (6, 125, 12800, 1.8, 11, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s"]'),
    (7, 100, 51200, 3.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s", "1/8000s"]'),
    (8, 100, 32000, 3.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]'),
    (9, 100, 51200, 4.0, 16, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s", "1/8000s"]'),
    (10, 100, 25600, 3.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]'),
    (11, 160, 12800, 3.5, 22, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]'),
    (12, 125, 12800, 2.0, 16, '["30s", "15s", "8s", "4s", "2s", "1s", "1/2s", "1/4s", "1/8s", "1/15s", "1/30s", "1/60s", "1/125s", "1/250s", "1/500s", "1/1000s", "1/2000s", "1/4000s"]')
ON CONFLICT(product_id) DO UPDATE SET
    iso_min = excluded.iso_min,
    iso_max = excluded.iso_max,
    aperture_min = excluded.aperture_min,
    aperture_max = excluded.aperture_max,
    shutter_speeds = excluded.shutter_speeds;
