<div align="center">

# Stages of Denial (Penyangkalan)

Pemutar musik lokal di browser dengan panggung visual sinematik dan lirik karaoke per kata.

**[Buka demo](https://bakwanjagungg.github.io/Stages-of-Denial/)**

`v2.4.0`, rilis final demo web

</div>

![Panggung sinema dengan lirik karaoke](docs/screenshots/03-panggung-lirik.png)

## Tentang proyek

Stages of Denial adalah eksperimen audiovisual bertema tahap penyangkalan. Setiap lagu dibagi menjadi empat babak (Verse, Rising, Climax, Outro) yang mengatur suasana visual di sepanjang pemutaran.

Dibangun dengan Vite, JavaScript tanpa framework, Web Audio API, Canvas 2D, GSAP, Lenis, dan audiomotion-analyzer.

Repositori ini **tidak menyertakan audio, lirik, atau sampul album milik pihak ketiga**. Anda memakai file sendiri. Lagu, sampul, dan lirik pada screenshot adalah data contoh buatan untuk dokumentasi.

## Cara pakai

1. Buka demo. Koleksi masih kosong.
2. Pilih **Unggah File MP3** atau **Unggah Folder Musik**, atau tarik file ke jendela browser.
3. Untuk lirik, sertakan file `.lrc` bernama sama dengan lagunya (`Artis - Judul.mp3` dan `Artis - Judul.lrc`).
4. Klik lagu untuk masuk ke Panggung Sinema.

Nama file berpola `Artis - Judul` dipakai jika file tidak punya tag ID3. Format yang dikenali: MP3, WAV, OGG, M4A, FLAC, AAC, OPUS (dukungan putar tergantung browser).

## Tampilan

| Beranda kosong | Koleksi lokal |
| :---: | :---: |
| ![Beranda kosong](docs/screenshots/01-beranda-kosong.png) | ![Koleksi lokal](docs/screenshots/02-beranda-koleksi.png) |

| Panggung Ember Storm | Studio Director |
| :---: | :---: |
| ![Ember Storm](docs/screenshots/04-panggung-ember-storm.png) | ![Studio Director](docs/screenshots/05-studio-visual.png) |

<p align="center"><img src="docs/screenshots/06-ponsel.png" alt="Tampilan ponsel" width="280"></p>

## Fitur

**Pustaka**
- Unggah banyak file atau satu folder sekaligus, dengan antrean putar
- Membaca tag ID3v2 (judul, artis, genre, sampul tertanam)
- Pencarian serta filter suasana dan genre

**Lirik**
- Karaoke per kata dari file `.lrc`
- Tap-to-Sync Studio untuk membuat lirik sendiri
- Panel timeline lirik, geser sinkronisasi ±0.05 detik, ekspor `.LRC`

**Audio**
- Mode DSP: Auto-Adaptif, Studio Master, Midnight Lo-Fi, 8D Spatial, Cathedral Hall, Warm Vinyl
- Kecepatan 0.85x, 1.0x, 1.15x, A-B loop, sleep timer
- Ambient Preview saat belum ada audio

**Visual**
- 18 panggung Canvas 2D: Editorial Silk, Kinetic Prism, Rain Mist, Ember Storm, Celestial Drift, Analog Wave, Sakura Petals, Aurora Curtain, Monolith Bars, Liquid Horizon, Cyber Grid, Firefly Meadow, Vinyl Turntable, Eclipse Corona, Snowfall Quiet, Kaleidoscope, Radar Sonar, Golden Rays
- Mode layar penuh dan Quote Card PNG (9:16 atau 1:1)

## Privasi dan batasan

- File audio dan lirik diproses di browser dan **tidak diunggah** ke server.
- Jika lagu tidak punya sampul tertanam, artis dan judulnya dikirim ke iTunes Search API untuk mencari sampul. Font dimuat dari Google Fonts.
- Koleksi lagu **tidak disimpan**: setelah halaman dimuat ulang, unggah lagi. Yang tersimpan di browser hanya pengaturan.
- Bisa di-install sebagai PWA dari Chrome atau Edge, tetapi belum bisa dipakai offline.

## Menjalankan di lokal

Butuh Node.js 20+.

```bash
git clone https://github.com/BakwanJagungg/Stages-of-Denial.git
cd Stages-of-Denial
npm ci
npm run dev
```

Buka `http://127.0.0.1:5173`. Dev server hanya untuk komputer sendiri; jangan dibuka ke jaringan (`--host`).

## Pintasan keyboard

| Tombol | Fungsi |
| :--- | :--- |
| `H` | Beranda / Panggung Sinema |
| `Space` | Putar / jeda |
| `←` `→` | Mundur / maju 5 detik |
| `↑` `↓` | Volume |
| `M` | Mute |
| `L` | Koleksi |
| `T` | Panel lirik |
| `D` | Studio |
| `[` `]` `\` | Titik A / titik B / hapus loop |
| `Q` | Quote Card |
| `F` | Layar penuh |
| `Esc` | Tutup panel |

## Struktur

```text
config/             daftar lagu (kosong) dan babak default
css/                gaya
docs/screenshots/   gambar README
public/             ikon dan manifest PWA
src/audio/          engine Web Audio dan pemindai file lokal
src/lyrics/         karaoke dan Tap-to-Sync
src/scroll/         alur empat babak
src/ui/             beranda, koleksi, studio
src/visuals/        canvas dan 18 panggung
```

## Lisensi

Kode dirilis di bawah [Lisensi MIT](LICENSE). Pustaka pihak ketiga mengikuti lisensinya masing-masing.
