<div align="center">

# Stages of Denial (Penyangkalan)

Pemutar musik web dengan beranda bergaya Spotify / YouTube Music dan mode panggung sinema 60 FPS berbasis Web Audio API, Canvas 2D, dan lirik karaoke presisi 50ms.

[![Vite](https://img.shields.io/badge/Vite-5.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Web Audio API](https://img.shields.io/badge/Web_Audio-DSP_Engine-D65A70?style=flat-square)](#struktur-proyek)
[![Canvas 2D](https://img.shields.io/badge/Canvas_2D-18_Modular_Scenes-68B2D6?style=flat-square)](#panggung-visual-2d-modular)
[![License: MIT](https://img.shields.io/badge/License-MIT-A7A29C?style=flat-square)](LICENSE)

</div>

---

## Preview Tampilan

### 1. Beranda Koleksi (Gaya Spotify / YouTube Music)
Tampilan awal saat aplikasi dibuka. Dilengkapi sidebar navigasi dan filter cepat (suasana dan genre), bilah status audio kurasi 1 baris yang ringkas, rak Pilihan Cepat, rak album suasana dengan tombol geser kiri/kanan, pemutar bawah 84px, serta navigasi cepat 4 ikon di layar ponsel.

![Beranda Spotify YTM](docs/screenshots/01-home-spotify-ytm.png)

### 2. Panggung Sinema Default: Editorial Silk (Hero Album Art)
Saat intro atau jeda instrumental, kartu sampul album tampil di tengah panggung (*Hero Mode*) lengkap dengan pendaran warna dominan sampul dan latar buram adaptif di belakang kanvas. Bilah kontrol atas diringkas menjadi 1 baris melayang yang otomatis meredup setelah kursor diam 3,5 detik.

![Default Editorial Silk](docs/screenshots/01-default-editorial-silk.png)

### 3. Variasi Panggung 2D & Studio HUD
Begitu lirik vokal masuk, kartu sampul otomatis meluncur ke pojok kiri bawah (*Dock Mode*) agar teks karaoke punya ruang penuh. Saat Studio HUD atau drawer lirik dibuka di desktop, area lirik ikut bergeser halus agar tidak pernah terpotong tepi panel.

| Ember Storm (Dock Mode + Klimaks) | Celestial Drift (Rasi Bintang) |
| :---: | :---: |
| ![Scene Ember Storm](docs/screenshots/02-scene-ember-storm.png) | ![Scene Celestial Drift](docs/screenshots/03-scene-celestial-drift.png) |

| Cyber Grid (Outrun Retro) | Studio HUD (18 Visual + Pergeseran Lirik Adaptif) |
| :---: | :---: |
| ![Scene Cyber Grid](docs/screenshots/04-scene-cyber-grid.png) | ![Studio HUD Visuals](docs/screenshots/05-studio-hud-visuals.png) |

---

## Cara Menjalankan di Lokal

Kebutuhan dasar: Node.js 20+ dan npm. Untuk fitur unduh audio otomatis dan impor playlist YouTube Music, pasang juga `yt-dlp` dan `ffmpeg` di PATH sistem Anda.

```bash
# 1. Clone repositori
git clone https://github.com/BakwanJagungg/Stages-of-Denial.git
cd Stages-of-Denial

# 2. Pasang dependensi
npm install

# 3. (Opsional) Unduh audio MP3 untuk 14 lagu kurasi utama
npm run setup:media

# 4. Jalankan server pengembangan
npm run dev
```

Buka `http://localhost:5173` di browser.

> **Catatan soal file MP3:** Repositori Git ini sengaja tidak menyimpan file `.mp3` atau `.mp4` karena ukuran dan hak cipta. Jika Anda membuka demo GitHub Pages atau belum menjalankan `npm run setup:media`, aplikasi tetap berjalan dengan *Ambient Preview* dan menampilkan tombol **Pilih MP3** agar Anda bisa memutar file MP3 langsung dari perangkat sendiri.

---

## Impor Playlist YouTube Music & Lagu Lokal

Anda punya 3 cara untuk mengisi dan memutar musik:

1. **Lengkapi 14 Lagu Kurasi Sekali Klik / Perintah**
   Jalankan `npm run setup:media` di terminal, atau klik tombol **Lengkapi Audio 14 Lagu Kurasi** di banner atas Beranda saat `npm run dev` berjalan.
2. **Impor Playlist YouTube / YouTube Music**
   Klik **Impor Playlist YTM** di sidebar, tempel tautan playlist publik (`https://music.youtube.com/playlist?list=...`), centang lagu yang diinginkan, lalu klik unduh. Audio MP3, sampul, dan lirik sinkron dari LRCLIB akan dipasang otomatis dan langsung bisa diputar tanpa reload halaman.
3. **Unggah atau Drag & Drop MP3 / LRC**
   Tarik file `.mp3` (atau pasangan `.mp3` + `.lrc`) langsung ke jendela browser. Berfungsi di lokal maupun di GitHub Pages statis tanpa perlu backend.

---

## Fitur Utama

- **Hero-to-Dock Album Art & Ambient Cover Backdrop:** Kartu sampul album membesar di tengah panggung saat jeda instrumental (*Hero Mode*) dan meluncur ke kiri bawah (*Dock Mode*) saat lirik berjalan, dipadukan dengan pendaran warna dominan sampul dan latar belakang buram adaptif.
- **Unified 1-Row Cinema HUD & Auto-Fade:** Seluruh kontrol panggung (tombol Beranda, pemilih lagu, indikator babak aktif, pemutar, Lirik, dan Studio) menyatu dalam satu baris bersih yang meredup otomatis saat kursor diam 3,5 detik.
- **Beranda Hybrid & Navigasi Mobile:** Sidebar navigasi, pencarian instan, filter suasana/genre, tombol geser rak album di desktop, bilah navigasi bawah 4 ikon di layar ponsel, serta modal Jukebox berdesain seragam dengan transisi scroll halus.
- **Audio Engine Web Audio API:** 5 mode DSP ruang akustik (Auto-Adaptif, Studio Master, Midnight Lo-Fi, 8D Spatial HRTF, Cathedral Hall 2.4s, Warm Vinyl), kontrol kecepatan 0.85x sampai 1.15x, A-B Loop, dan Sleep Timer.
- **Karaoke 50ms & Tap-to-Sync Studio:** Lirik kata per kata dengan terjemahan opsional, pergeseran area lirik otomatis saat panel Studio/Lirik dibuka, penggeser offset langsung (`±0.05s`), pencari lirik LRCLIB, dan editor Tap-to-Sync di browser.
- **Live Disk Streaming & Quote Card PNG:** Dukungan HTTP Range (206) saat berjalan lokal serta ekspor gambar kutipan lirik 9:16 (Story) atau 1:1 (Feed).

---

## Panggung Visual 2D Modular

Seluruh visual dipisah per modul di `src/visuals/scenes/` agar ringan dan mudah dirawat:

| Panggung | Karakter | Panggung | Karakter |
| :--- | :--- | :--- | :--- |
| **Editorial Silk** | *(Default)* Pita sutra aurora lembut & cincin orbital | **Liquid Horizon** | Ombak horizon dengan pantulan cahaya |
| **Kinetic Prism** | Garis kecepatan diagonal & denyut ritmis | **Cyber Grid** | Lantai perspektif neon & matahari retro |
| **Rain Mist** | Hujan miring berlapis & kabut malam | **Firefly Meadow** | Kunang-kunang di atas kabut tenang |
| **Ember Storm** | Bara api naik & shockwave klimaks | **Vinyl Turntable** | Piringan hitam berputar & kilau refleksi |
| **Celestial Drift** | Jaringan rasi bintang & debu kosmik | **Eclipse Corona** | Cakram gerhana & korona matahari |
| **Analog Wave** | Osiloskop dual-beam bergaya film | **Snowfall Quiet** | Butiran salju halus berlapis kedalaman |
| **Sakura Petals** | Guguran kelopak melayang lembut | **Kaleidoscope** | Simetri kristal 6 arah mengikuti beat |
| **Aurora Curtain** | Tirai aurora vertikal di langit malam | **Radar Sonar** | Lingkaran sonar & sapuan radar 360° |
| **Monolith Bars** | Pilar cahaya arsitektural per frekuensi | **Golden Rays** | Berkas cahaya diagonal & debu emas |

---

## Struktur Proyek

```text
├── config/
│   ├── tracks.json                # 14 lagu kurasi utama & konfigurasi tema
│   ├── timeline.json              # Struktur 4 babak scrollytelling
│   └── playlist_catalog.json      # Katalog playlist bawaan
├── css/
│   └── style.css                  # Gaya Beranda, Panggung Sinema, dan responsif
├── docs/screenshots/              # Tangkapan layar dokumentasi
├── public/assets/
│   ├── audio/                     # File .mp3 lokal (diabaikan oleh Git)
│   ├── covers/                    # Gambar sampul 14 lagu kurasi
│   ├── lyrics/                    # Lirik karaoke tersinkron 50ms (.json)
│   └── video/                     # Video latar lokal opsional (diabaikan Git)
├── scripts/
│   ├── import_ytm_playlist.cjs    # Importer playlist YTM & setup audio kurasi
│   └── calibrate_karaoke_words.cjs # Kalibrasi timing kata 50ms
├── src/
│   ├── audio/                     # Web Audio DSP, clock presisi, fallback ambient
│   ├── lyrics/                    # Mesin karaoke, pencari LRCLIB, Tap-to-Sync
│   ├── scroll/                    # Lenis scrollytelling 4 babak & isolasi scroll
│   ├── ui/                        # homeView.js, studioHud.js, jukeboxModal.js
│   ├── visuals/                   # Canvas 2D utama, quoteCard, & 18 modul scenes/
│   └── main.js                    # Entry point & orkestrasi state
├── index.html
├── package.json
└── vite.config.js                 # Dev API importer, setup media & HTTP 206 stream
```

---

## Pintasan Keyboard

| Tombol | Fungsi |
| :--- | :--- |
| `H` | Beralih antara Beranda dan Panggung Sinema |
| `Space` | Putar / Jeda audio |
| `←` / `→` | Mundur / Maju 5 detik |
| `↑` / `↓` | Volume ±10% |
| `M` | Mute / Unmute |
| `L` | Buka / Tutup pengelola koleksi (Jukebox) |
| `T` | Buka / Tutup panel lirik lengkap |
| `D` | Buka / Tutup panel Studio HUD |
| `[` / `]` / `\` | Set Titik A / Titik B / Hapus A-B Loop |
| `Q` | Unduh Quote Card PNG |
| `F` | Mode Layar Penuh (Fullscreen) |
| `Esc` | Tutup modal atau drawer yang sedang terbuka |

---

## Lisensi

Dirilis di bawah [Lisensi MIT](LICENSE).
