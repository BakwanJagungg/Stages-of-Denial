# Stages of Denial

Demo web pemutar musik lokal dengan panggung visual Canvas 2D dan lirik karaoke per kata.

**Versi `2.4.0` adalah rilis final demo web publik.** Versi ini tidak menyertakan audio, lirik, atau sampul album milik pihak ketiga. Anda memakai file sendiri.

## Cara pakai

1. Buka aplikasinya. Koleksi masih kosong.
2. Pilih **Unggah File MP3** (bisa sekaligus dengan file `.lrc` bernama sama) atau **Unggah Folder Musik**. Drag & drop juga bisa.

File audio dan lirik dibaca serta diputar sepenuhnya di browser dan tidak diunggah ke server. Jika sebuah lagu tidak punya sampul tertanam, judul dan artisnya dikirim ke iTunes Search API untuk mencari sampul.

## Fitur

- Unggah MP3/LRC dan folder musik (membaca tag ID3v2 dan sampul APIC)
- Ambient Preview saat belum ada audio
- Studio DSP: profil akustik, kecepatan 0.85x sampai 1.15x, A-B loop, sleep timer
- 18 panggung visual 2D
- Tap-to-Sync untuk membuat lirik sendiri, ekspor `.LRC`
- Quote Card PNG
- Bisa di-install sebagai PWA (Chrome/Edge di desktop dan Android). Belum ada mode offline.

## Menjalankan di lokal

Butuh Node.js 20+.

```bash
git clone https://github.com/BakwanJagungg/Stages-of-Denial.git
cd Stages-of-Denial
npm ci
npm run dev
```

Buka `http://127.0.0.1:5173`. Dev server hanya menerima koneksi dari komputer sendiri.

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
config/     daftar lagu (kosong) dan babak default
css/        gaya
public/     ikon dan manifest PWA
src/        audio, lirik, scroll, UI, visual
```

## Lisensi

Kode dirilis di bawah [Lisensi MIT](LICENSE).
