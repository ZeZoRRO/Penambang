# Lentera Tambang — Ekstensi Penambangan TTRPG untuk Owlbear Rodeo

Mini-game penambangan bawah tanah berbasis giliran (top-down pixel-art 32×32 px pada HTML5 Canvas 2D) yang berjalan sebagai ekstensi Owlbear Rodeo (1 GM + 2–6 pemain), lengkap dengan `MockAdapter` berbasis `localStorage` untuk pengujian langsung di browser tanpa Owlbear Rodeo.

## Cara Menjalankan Secara Lokal

1. Pasang dependensi:
   ```bash
   npm install
   ```
2. Jalankan server pengembangan (port 3000):
   ```bash
   npm run dev
   ```
3. Jalankan unit test logika permainan:
   ```bash
   npx --yes tsx --test src/game/engine.test.ts
   ```
4. Build produksi:
   ```bash
   npm run build
   ```

Saat dibuka di browser biasa (`OBR.isAvailable === false`), aplikasi otomatis memakai `MockAdapter` dan menampilkan **Panel Simulasi (Dev)** di bagian atas untuk berpindah peran (`GM` / `Pemain`), berpindah di antara 3 pemain simulasi (`Sari`, `Raka`, `Laras`), menjalankan **Drop Rate Item** (juga tersedia di dalam **Panel GM → Peluang Drop** saat berjalan di Owlbear Rodeo), dan mereset save `localStorage`.

---

## Nilai Default yang Dipilih (`src/config.ts`)

| Pengaturan | Nilai Default | Keterangan |
| :--- | :--- | :--- |
| Room Code | Kode 6 karakter (dibuat GM) | GM membuat & membuka Room Code di lobi; pemain memasukkan kode yang sama untuk bergabung. |
| Ukuran Peta | `20 × 14` petak (`32×32 px`) | Peta gua organik; Lantai 1 spawn di mulut gua bawah, Lantai 2+ dekat tangga turun. |
| Kepadatan Batu | `35%` petak interior | Sekitar `60%` batu **berisi**, sisanya **bongkahan biasa**. |
| HP Batu | Acak `10–15` (termasuk seed) | Batu `10–12` = Lunak, `13–15` = Keras. Tersembunyi bagi pemain. |
| Gerak per Giliran | `10` petak | 4 arah (WASD / Panah); batu dan dinding menghalangi jalan. |
| Aksi per Giliran | `2` aksi | Pilih **Investigasi** (`[1]`) atau **Tambang** (`[2]`), boleh sama. |
| DC Investigasi | `12` | Dapat diubah GM. Sukses memberi bonus `+2` cek STR pada batu tsb. |
| Bahan Bakar Awal | `20` | Berkurang `1` di akhir giliran; `0` bahan bakar = gelap total & ronde berakhir. |
| Radius Cahaya Dasar | `3` petak (`15 ft`, min `2` petak / `10 ft`) | Turun `1` setiap 5 lantai. Faktor bahan bakar: `1.0` (>2/3), `0.7` (>1/3), `0.45` (≤1/3). |
| Checkpoint | Setiap `5` lantai | Lantai 5, 10, 15, dst. tersimpan otomatis sebagai titik lanjut sesi. |
| Level Tambang | `+1` per `10` batu pecah | Tiap level menambah `+1` bahan bakar awal maksimal. |
| Peningkatan Beliung | Lv.1–3 (`+1` s/d `+3` STR) | Biaya: Lv.1 (`3 Iron, 2 Tumble`), Lv.2 (`6 Iron, 5 Tumble`), Lv.3 (`10 Iron, 8 Tumble`). |
| Peningkatan Lentera | Radius `+1/+2`, Fuel `+5/+10` | Biaya radius (`2/4`, `5/8`) & tangki (`3/3`, `6/6`) Iron/Tumblestone. |
| Tabel Drop Normal | 45% Tumble, 35% Iron (1–2), 4% tiap Shard (4 warna), 4% Kosong | Berlaku untuk batu berisi HP 10–12. |
| Tabel Drop Keras | 32% Tumble, 32% Iron (1–2), 8% tiap Shard (4 warna), 4% Kosong | Berlaku untuk batu berisi HP 13–15. |
| Modifier Karakter | Awal `+1` STR / `+1` INV | Rentang `-5` hingga `+10`, dapat diubah manual oleh pemain/GM. |

---

## Cara Deploy sebagai Ekstensi Owlbear Rodeo

1. Jalankan `npm run build`. Folder `dist/` akan berisi `index.html`, bundle JS/CSS, `manifest.json`, dan `icon.svg`.
2. Pastikan `public/manifest.json` memiliki struktur berikut:
   ```json
   {
     "name": "Lentera Tambang",
     "version": "1.0.0",
     "manifest_version": 1,
     "description": "Mini-game penambangan bawah tanah berbasis giliran untuk TTRPG di Owlbear Rodeo.",
     "action": {
       "title": "Lentera Tambang",
       "icon": "/icon.svg",
       "popover": "/index.html",
       "height": 760,
       "width": 1200
     }
   }
   ```
3. **Persyaratan Hosting Owlbear Rodeo (`verify`)**:
   - Ekstensi harus di-host di layanan web statis publik melalui **HTTPS** (misalnya Vercel, Netlify, Cloudflare Pages, atau GitHub Pages) dengan header **CORS** yang mengizinkan origin Owlbear Rodeo (`https://www.owlbear.rodeo`) untuk mengakses `manifest.json` (`Access-Control-Allow-Origin: *` atau origin Owlbear Rodeo) — `verify` pada dokumentasi resmi Owlbear Rodeo Extensions.
   - Di dalam Owlbear Rodeo, buka menu *Extensions* → *Add Extension*, lalu tempel URL lengkap menuju `https://<domain-anda>/manifest.json`.
