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
Tampilan awal saat aplikasi dibuka. Dilengkapi sidebar navigasi dan filter cepat (suasana dan genre), bilah status audio kurasi yang ringkas saat lagu lokal sudah siap, rak Pilihan Cepat, rak album suasana dengan tombol geser kiri/kanan, pemutar bawah 84px, serta navigasi cepat 4 ikon di layar ponsel.

![Beranda Spotify YTM](docs/screenshots/01-home-spotify-ytm.png)

### 2. Panggung Sinema Default: Editorial Silk
Begitu lagu diputar, tampilan beralih ke panggung penuh dengan pita sutra aurora lembut, cincin orbital tipis, kartu sampul album kaca mengambang di kiri bawah (*Floating Album Card*) dengan pendaran warna adaptif, serta lirik karaoke kata per kata. Kontrol atas otomatis meredup setelah kursor diam 3,5 detik dan kembali saat digerakkan.

![Default Editorial Silk](docs/screenshots/01-default-editorial-silk.png)

### 3. Variasi Panggung 2D & Studio HUD
Tersedia 18 pilihan panggung visual 2D opsional yang bisa diganti kapan saja lewat tab **Visual 2D** di Studio HUD atau tombol acak panggung.

| Ember Storm (Babak Klimaks) | Celestial Drift (Rasi Bintang) |
| :---: | :---: |
| ![Scene Ember Storm](docs/screenshots/02-scene-ember-storm.png) | ![Scene Celestial Drift](docs/screenshots/03-scene-celestial-drift.png) |

| Cyber Grid (Outrun Retro) | Studio HUD (3 Tab & 18 Visual) |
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

- **Beranda Hybrid & Panggung Sinema:** Jelajahi koleksi lewat sidebar, pencarian, filter mood, tombol geser rak album, navigasi cepat mobile, dan masuk ke panggung layar penuh lewat tombol `Panggung Sinema` atau `H`.
- **Floating Glass Album Card & Auto-Fade HUD:** Kartu sampul kompak di pojok kiri bawah menampilkan sampul lagu, judul, artis, dan babak aktif dengan pendaran warna sampul (otomatis meredup pada mode Pure Viz). Kontrol HUD atas otomatis meredup saat kursor diam 3,5 detik agar visual dan lirik bebas gangguan.
- **Audio Engine Web Audio API:** 5 mode DSP ruang akustik (Auto-Adaptif, Studio Master, Midnight Lo-Fi, 8D Spatial HRTF, Cathedral Hall 2.4s, Warm Vinyl), kontrol kecepatan 0.85x sampai 1.15x, A-B Loop, dan Sleep Timer.
- **Karaoke 50ms & Tap-to-Sync Studio:** Lirik kata per kata dengan terjemahan opsional, penggeser offset langsung (`±0.05s`), pencarian lirik LRCLIB, dan editor Tap-to-Sync di browser untuk membuat file `.lrc` atau `.json`.
- **Live Disk Streaming:** Saat berjalan di `npm run dev`, server lokal melayani file media baru langsung dari disk dengan dukungan HTTP Range (206) untuk seeking instan.
- **Ekspor Quote Card PNG:** Simpan atau salin kutipan lirik yang sedang aktif ke format 9:16 (Story) atau 1:1 (Feed).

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
