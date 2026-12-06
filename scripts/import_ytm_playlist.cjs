/**
 * import_ytm_playlist.cjs — YouTube Music Playlist Importer with Safe Copyright Skip,
 * Cover Art Extraction, LRCLIB Synced Lyrics, RMS Mood Classification & 50ms Vocal Calibration.
 *
 * Usage:
 *   node import_ytm_playlist.cjs [options]
 *     --playlist=<url>      YouTube / YouTube Music playlist URL
 *     --limit=<n>           Max NEW tracks to import in this run (default: all)
 *     --video-limit=<n>     Max tracks to download background MP4 video for (default: all)
 *     --audio-only          Skip MP4 video downloads; use Pure Silk Aurora fallback canvas
 *     --skip-calibrate      Skip running calibrate_karaoke_words.cjs at the end
 *     --dry-run             Inspect playlist and duplicate filter without downloading
 */

const fs = require('fs');
const path = require('path');
const { execFileSync, spawn, spawnSync } = require('child_process');
const { calibrateTrackSubtitles } = require('./calibrate_karaoke_words.cjs');

const ROOT = path.resolve(__dirname, '..');
const TRACKS_PATH = path.join(ROOT, 'config', 'tracks.json');
const CATALOG_PATH = path.join(ROOT, 'config', 'playlist_catalog.json');
const PUBLIC_CATALOG_PATH = path.join(ROOT, 'public', 'assets', 'playlist_catalog.json');
const LYRICS_DIR = path.join(ROOT, 'public', 'assets', 'lyrics');
const AUDIO_DIR = path.join(ROOT, 'public', 'assets', 'audio');
const VIDEO_DIR = path.join(ROOT, 'public', 'assets', 'video');
const COVER_DIR = path.join(ROOT, 'public', 'assets', 'covers');
const REPORT_PATH = path.join(ROOT, 'scripts', 'import_ytm_report.json');

const DEFAULT_PLAYLIST_URL =
  'https://music.youtube.com/playlist?list=PLikLBwc5hEVRn4SiB3nECvDlprMLa4FnD';

const EYE_COMFORT_POOL = {
  calm: [
    { accentPrimary: '#68B2D6', accentSecondary: '#8E97DC', accentCold: '#52ADBE', theme: 'cerulean-mist', particleStyle: 'soft-snow' },
    { accentPrimary: '#55AB8A', accentSecondary: '#52ADBE', accentCold: '#7B8A9E', theme: 'sage-nocturne', particleStyle: 'drifting-dust' },
    { accentPrimary: '#7B8A9E', accentSecondary: '#9CA8B8', accentCold: '#68B2D6', theme: 'slate-velvet', particleStyle: 'drifting-dust' },
    { accentPrimary: '#C48547', accentSecondary: '#ABA6A2', accentCold: '#D99F4C', theme: 'amber-haze', particleStyle: 'golden-sparks' },
  ],
  groovy: [
    { accentPrimary: '#D46E9D', accentSecondary: '#A378CC', accentCold: '#68B2D6', theme: 'rose-velvet', particleStyle: 'golden-sparks' },
    { accentPrimary: '#52ADBE', accentSecondary: '#6794D4', accentCold: '#8E97DC', theme: 'aurora-teal', particleStyle: 'neon-embers' },
    { accentPrimary: '#CCB054', accentSecondary: '#92B85C', accentCold: '#D98A5C', theme: 'olive-gold', particleStyle: 'golden-sparks' },
    { accentPrimary: '#5AA4CC', accentSecondary: '#7D87D4', accentCold: '#68B2D6', theme: 'indigo-sky', particleStyle: 'drifting-dust' },
  ],
  intense: [
    { accentPrimary: '#D65A70', accentSecondary: '#D98A5C', accentCold: '#68B2D6', theme: 'crimson-ash', particleStyle: 'falling-ash' },
    { accentPrimary: '#8E97DC', accentSecondary: '#B68ED9', accentCold: '#68B2D6', theme: 'violet-storm', particleStyle: 'falling-ash' },
    { accentPrimary: '#D99F4C', accentSecondary: '#CF6D68', accentCold: '#7B8A9E', theme: 'tarot-ochre', particleStyle: 'neon-embers' },
    { accentPrimary: '#CF6D68', accentSecondary: '#D88855', accentCold: '#7B8A9E', theme: 'coral-ember', particleStyle: 'falling-ash' },
  ],
};

function parseCliArgs(argv) {
  const opts = {
    playlistUrl: DEFAULT_PLAYLIST_URL,
    limit: Infinity,
    videoLimit: Infinity,
    audioOnly: false,
    skipCalibrate: false,
    dryRun: false,
    enrichInstalled: false,
    repairCovers: false,
    translateLyrics: false,
    setupMedia: false,
    trackIds: [],
  };
  for (const arg of argv) {
    if (arg.startsWith('--playlist=')) opts.playlistUrl = arg.slice('--playlist='.length);
    else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) opts.limit = Math.floor(n);
    } else if (arg.startsWith('--video-limit=')) {
      const n = Number(arg.slice('--video-limit='.length));
      if (Number.isFinite(n) && n >= 0) opts.videoLimit = Math.floor(n);
    } else if (arg === '--audio-only') opts.audioOnly = true;
    else if (arg === '--skip-calibrate') opts.skipCalibrate = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--enrich-installed') opts.enrichInstalled = true;
    else if (arg === '--repair-covers') opts.repairCovers = true;
    else if (arg === '--translate-lyrics') opts.translateLyrics = true;
    else if (arg === '--setup-media') opts.setupMedia = true;
    else if (arg.startsWith('--track=')) {
      opts.trackIds = arg
        .slice('--track='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return opts;
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'track';
}

function cleanVideoTitleAndArtist(rawTitle, rawUploader) {
  let artist = String(rawUploader || 'Unknown Artist')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\b(Official|Music|Channel|VEVO|music)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  let title = String(rawTitle || 'Untitled')
    .replace(/[\(\[]\s*(Official\s*(Music\s*|Lyric\s*|Audio\s*)?Video|Lyric\s*Video|Lyrics|Audio|4K\s*Remaster|HD|HQ|Lirik|Video\s*Lirik\s*Official|MV|Special\s*Edit)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Split "Artist - Title" patterns frequently used on YouTube
  const dashIdx = title.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < title.length - 3) {
    const left = title.slice(0, dashIdx).trim();
    const right = title.slice(dashIdx + 3).trim();
    if (left.length <= 42) {
      artist = left;
      title = right;
    }
  }

  title = title.replace(/\s*\(feat\.[^)]+\)/gi, '').trim() || rawTitle;
  return { title, artist: artist || 'Various Artists' };
}

function normalizeMatchKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\(\[\)\]\'".,!?\-–—:]/g, ' ')
    .replace(/\b(feat|ft|official|lyric|lyrics|video|music|audio|version|remaster)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isDuplicateTrack(title, artist, existingTracks) {
  const nTitle = normalizeMatchKey(title);
  const nArtist = normalizeMatchKey(artist);
  if (!nTitle) return false;

  for (const t of existingTracks) {
    const eTitle = normalizeMatchKey(t.title);
    const eArtist = normalizeMatchKey(t.artist);
    if (eTitle === nTitle && (eArtist.includes(nArtist) || nArtist.includes(eArtist) || nTitle.length > 5)) {
      return t.id;
    }
    if ((eTitle.includes(nTitle) || nTitle.includes(eTitle)) && Math.min(eTitle.length, nTitle.length) >= 6 &&
        (eArtist.includes(nArtist) || nArtist.includes(eArtist))) {
      return t.id;
    }
  }
  return false;
}

function ensureDirs() {
  for (const dir of [AUDIO_DIR, VIDEO_DIR, COVER_DIR, LYRICS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function extractPlaylistId(urlOrId) {
  const raw = String(urlOrId || '').trim();
  if (!raw) return null;
  if (/^[A-Za-z0-9_-]{12,64}$/.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    const hostOk = /(^|\.)(youtube\.com|music\.youtube\.com|youtu\.be)$/i.test(parsed.hostname);
    if (!hostOk) return null;
    const listParam = parsed.searchParams.get('list');
    if (listParam && /^[A-Za-z0-9_-]{10,64}$/.test(listParam)) {
      return listParam;
    }
  } catch {}
  return null;
}

function normalizePlaylistUrl(urlOrId) {
  const listId = extractPlaylistId(urlOrId);
  if (!listId) return null;
  return `https://music.youtube.com/playlist?list=${listId}`;
}

function extractSpotifyPlaylistId(urlOrId) {
  const raw = String(urlOrId || '').trim();
  if (!raw) return null;
  const uriMatch = raw.match(/^spotify:playlist:([A-Za-z0-9]{10,36})$/i);
  if (uriMatch) return uriMatch[1];
  try {
    const parsed = new URL(raw);
    if (!/(^|\.)open\.spotify\.com$/i.test(parsed.hostname)) return null;
    const m = parsed.pathname.match(/\/playlist\/([A-Za-z0-9]{10,36})/i);
    if (m) return m[1];
  } catch {}
  return null;
}

async function inspectSpotifyPlaylist(playlistId) {
  const embedUrl = `https://open.spotify.com/embed/playlist/${playlistId}`;
  console.log(`[1/4] Inspecting Spotify playlist embed: ${embedUrl}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(embedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`Gagal memuat playlist Spotify (HTTP ${res.status}). Pastikan playlist bersifat publik.`);
    }
    const html = await res.text();
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match) {
      throw new Error('Metadata playlist Spotify tidak ditemukan pada halaman embed.');
    }
    const nextData = JSON.parse(match[1]);
    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity || !Array.isArray(entity.trackList)) {
      throw new Error('Daftar lagu playlist Spotify kosong atau bersifat privat.');
    }
    const playlistThumb = entity.coverArt?.sources?.[0]?.url || '';
    const entries = entity.trackList
      .map((t, idx) => {
        const uriParts = String(t?.uri || '').split(':');
        const spId = uriParts[uriParts.length - 1] || `spidx${idx}`;
        const rawTitle = String(t?.title || `Track ${idx + 1}`).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        const rawArtist = String(t?.subtitle || 'Spotify Artist').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        return {
          id: `sp_${spId}`,
          title: rawTitle,
          artist: rawArtist,
          duration: Math.max(0, Math.round((Number(t?.duration) || 0) / 1000)),
          thumbnail: t?.coverArt?.sources?.[0]?.url || playlistThumb || '',
          source: 'spotify',
        };
      })
      .filter((e) => e.title);

    return {
      playlistTitle: String(entity.name || 'Spotify Playlist').replace(/\s+/g, ' ').trim(),
      playlistUrl: `https://open.spotify.com/playlist/${playlistId}`,
      entries,
    };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

function inspectPlaylist(playlistUrl) {
  console.log(`[1/4] Inspecting playlist: ${playlistUrl}`);
  const raw = execFileSync(
    'yt-dlp',
    ['--flat-playlist', '--no-warnings', '-J', playlistUrl],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  const parsed = JSON.parse(raw);
  return {
    playlistTitle: parsed.title || 'YouTube Music Playlist',
    entries: parsed.entries || [],
  };
}

/**
 * Load any public YouTube / YouTube Music / Spotify playlist URL and persist dynamic catalog index.
 */
async function loadPlaylistCatalog(playlistUrlInput = DEFAULT_PLAYLIST_URL) {
  ensureDirs();
  const tracks = fs.existsSync(TRACKS_PATH) ? JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8')) : [];
  const spotifyId = extractSpotifyPlaylistId(playlistUrlInput);

  if (spotifyId) {
    const { playlistTitle, playlistUrl, entries } = await inspectSpotifyPlaylist(spotifyId);
    const items = entries.map((e) => {
      const matchedId = isDuplicateTrack(e.title, e.artist, tracks) ||
        (tracks.find((t) => t.videoId === e.id)?.id || null);
      return {
        videoId: e.id,
        title: e.title,
        artist: e.artist,
        slug: matchedId || slugify(e.title),
        duration: e.duration,
        thumbnail: e.thumbnail,
        source: 'spotify',
        installed: Boolean(matchedId),
        matchedTrackId: matchedId || null,
      };
    });

    const payload = {
      playlistTitle: playlistTitle || 'Spotify Playlist',
      playlistUrl,
      source: 'spotify',
      isDefaultPlaylist: false,
      updatedAt: new Date().toISOString(),
      total: items.length,
      items,
    };

    const rawJson = JSON.stringify(payload, null, 2) + '\n';
    fs.writeFileSync(CATALOG_PATH, rawJson, 'utf8');
    fs.writeFileSync(PUBLIC_CATALOG_PATH, rawJson, 'utf8');
    return payload;
  }

  const canonicalUrl = normalizePlaylistUrl(playlistUrlInput || DEFAULT_PLAYLIST_URL);
  if (!canonicalUrl) {
    throw new Error('URL atau ID playlist YouTube / YTM / Spotify tidak valid (gunakan URL ?list=... atau open.spotify.com/playlist/...)');
  }

  const { playlistTitle, entries } = inspectPlaylist(canonicalUrl);

  const items = entries
    .filter((e) => e && e.id && !/^\[(Deleted|Private)\s+video\]$/i.test(e.title || ''))
    .map((e, idx) => {
      const { title, artist } = cleanVideoTitleAndArtist(e.title || `Track ${idx + 1}`, e.uploader || e.channel || '');
      const matchedId = isDuplicateTrack(title, artist, tracks) ||
        (tracks.find((t) => t.videoId === e.id)?.id || null);
      const thumbs = Array.isArray(e.thumbnails) ? e.thumbnails : [];
      const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`;
      return {
        videoId: e.id,
        title,
        artist,
        slug: matchedId || slugify(title),
        duration: Number(e.duration) || 0,
        thumbnail: bestThumb,
        source: 'ytm',
        installed: Boolean(matchedId),
        matchedTrackId: matchedId || null,
      };
    });

  const payload = {
    playlistTitle: playlistTitle || 'YouTube Music Playlist',
    playlistUrl: canonicalUrl,
    source: 'ytm',
    isDefaultPlaylist: canonicalUrl === DEFAULT_PLAYLIST_URL,
    updatedAt: new Date().toISOString(),
    total: items.length,
    items,
  };

  const rawJson = JSON.stringify(payload, null, 2) + '\n';
  fs.writeFileSync(CATALOG_PATH, rawJson, 'utf8');
  fs.writeFileSync(PUBLIC_CATALOG_PATH, rawJson, 'utf8');
  return payload;
}

function finalizeDownloadedCover(slug) {
  for (const ext of ['.jpg', '.jpeg', '.webp']) {
    const thumbInAudio = path.join(AUDIO_DIR, `${slug}${ext}`);
    if (fs.existsSync(thumbInAudio)) {
      const targetCover = path.join(COVER_DIR, `${slug}.jpg`);
      if (ext === '.jpg') {
        fs.renameSync(thumbInAudio, targetCover);
      } else {
        spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', thumbInAudio, targetCover], { timeout: 30000 });
        try { fs.unlinkSync(thumbInAudio); } catch {}
      }
      break;
    }
  }
}

function probeImageDimensions(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=s=x:p=0', filePath],
    { encoding: 'utf8', timeout: 8000 }
  );
  if (res.status !== 0) return null;
  const m = String(res.stdout || '').trim().match(/^(\d+)x(\d+)/);
  if (!m) return null;
  return { width: Number(m[1]), height: Number(m[2]) };
}

async function downloadCoverFromUrl(imageUrl, slug) {
  if (!imageUrl) return false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(imageUrl, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 4096) return false;
    const targetPath = path.join(COVER_DIR, `${slug}.jpg`);
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    if (isJpeg) {
      fs.writeFileSync(targetPath, buf);
    } else {
      const tmpPath = path.join(COVER_DIR, `${slug}.tmp`);
      fs.writeFileSync(tmpPath, buf);
      const conv = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', tmpPath, targetPath], { timeout: 20000 });
      try { fs.unlinkSync(tmpPath); } catch {}
      if (conv.status !== 0 || !fs.existsSync(targetPath)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function cleanMetadataQueryPart(str, stripCjkQuotes = true) {
  let s = String(str || '')
    .replace(/[\(\（\[][^)\）\]]*(?:Official|Special\s*Edit|Music\s*Video|Lyric|MV|Audio|主題歌|feat\.|ft\.|仮面ライダー)[^)\）\]]*[\)\）\]]/gi, ' ')
    .replace(/\bMusic\s*Video\s*\/\s*.*$/i, ' ')
    .replace(/〜[^」]*」/g, ' ')
    .replace(/(?:feat|ft)\.?\s+[^(\[/-]+/gi, ' ');
  if (stripCjkQuotes) {
    s = s.replace(/[「」『』【】〜・]/g, ' ');
  }
  return s.replace(/\s+/g, ' ').trim();
}

function inferEnergyFromGenre(genreName, rmsFallback = 'groovy') {
  const g = String(genreName || '').toLowerCase();
  if (/rock|metal|punk|hardcore|alternative|grunge|ska|j-rock|hip-hop|rap/.test(g)) return 'intense';
  if (/acoustic|folk|singer\/songwriter|ballad|classical|ambient|soundtrack|instrumental|jazz|indie/.test(g)) return 'calm';
  if (/pop|r&b|soul|dance|electronic|disco|funk|k-pop|j-pop|indonesian/.test(g)) return 'groovy';
  return rmsFallback || 'groovy';
}

async function queryItunesMetadata(term, country = '') {
  const qs = `term=${encodeURIComponent(term)}&entity=song&limit=4${country ? `&country=${country}` : ''}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`https://itunes.apple.com/search?${qs}`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    if (!list.length) return null;

    // Pick best matching result
    const normTerm = normalizeMatchKey(term);
    let best = list[0];
    let bestScore = -1;
    for (const item of list) {
      const hay = normalizeMatchKey(`${item.artistName || ''} ${item.trackName || ''}`);
      const tokens = normTerm.split(' ').filter((w) => w.length > 1);
      const hits = tokens.filter((w) => hay.includes(w)).length;
      let score = tokens.length ? hits / tokens.length : 0;
      if (/\b(karaoke|tribute|instrumental|music\s*box|8-bit|ringtone|lullaby|cover\s+version)\b/i.test(`${item.artistName || ''} ${item.trackName || ''} ${item.collectionName || ''}`)) {
        score -= 0.45;
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (bestScore < 0.34 && list.length > 0) return null;
    const genre = String(best.primaryGenreName || '').trim();
    const artwork = best.artworkUrl100
      ? String(best.artworkUrl100).replace(/\/\d+x\d+bb\.(jpg|png)/i, '/600x600bb.$1')
      : '';
    return {
      source: 'itunes',
      genre: genre || null,
      artist: best.artistName ? String(best.artistName).trim() : null,
      title: best.trackName ? String(best.trackName).trim() : null,
      year: best.releaseDate ? String(best.releaseDate).slice(0, 4) : null,
      artworkUrl: artwork,
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function queryDeezerMetadata(term) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=3`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data?.data) ? data.data[0] : null;
    if (!first) return null;

    let genre = null;
    let year = null;
    if (first.album?.id) {
      try {
        const albRes = await fetch(`https://api.deezer.com/album/${first.album.id}`);
        if (albRes.ok) {
          const alb = await albRes.json();
          genre = alb?.genres?.data?.[0]?.name || null;
          if (alb?.release_date) year = String(alb.release_date).slice(0, 4);
        }
      } catch {}
    }

    return {
      source: 'deezer',
      genre: genre || null,
      artist: first.artist?.name ? String(first.artist.name).trim() : null,
      title: first.title_short || first.title || null,
      year,
      artworkUrl: first.album?.cover_xl || first.album?.cover_big || '',
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

/**
 * Resolve official square album artwork URL (min 600x600 target) via iTunes Search API -> Deezer -> fallback.
 */
async function fetchOfficialAlbumCover(rawArtist, rawTitle, fallbackThumbUrl = '') {
  const cArtist = cleanMetadataQueryPart(rawArtist);
  const cTitle = cleanMetadataQueryPart(rawTitle);
  const altTitle = cleanMetadataQueryPart(rawTitle, false);
  const queries = Array.from(
    new Set(
      [
        `${cArtist} ${cTitle}`.trim(),
        `${altTitle} ${cArtist}`.trim(),
        cTitle,
        altTitle,
      ].filter((q) => q && q.length >= 2)
    )
  );

  for (const q of queries) {
    for (const country of ['id', 'jp', '']) {
      const itRes = await queryItunesMetadata(q, country);
      if (itRes?.artworkUrl) {
        return {
          artworkUrl: itRes.artworkUrl,
          source: `itunes${country ? `-${country}` : ''}`,
          genre: itRes.genre || null,
          artist: itRes.artist || null,
          title: itRes.title || null,
          year: itRes.year || null,
        };
      }
    }
  }

  for (const q of queries) {
    const dzRes = await queryDeezerMetadata(q);
    if (dzRes?.artworkUrl) {
      return {
        artworkUrl: dzRes.artworkUrl,
        source: 'deezer',
        genre: dzRes.genre || null,
        artist: dzRes.artist || null,
        title: dzRes.title || null,
        year: dzRes.year || null,
      };
    }
  }

  return {
    artworkUrl: fallbackThumbUrl || '',
    source: fallbackThumbUrl ? 'fallback' : 'none',
    genre: null,
    artist: null,
    title: null,
    year: null,
  };
}

/**
 * Resolve real music genre, clean artist/title, release year, and 600x600 square cover art
 * via iTunes Search API with Deezer Search API fallback.
 */
async function lookupTrackMetadataApi(rawArtist, rawTitle) {
  const cArtist = cleanMetadataQueryPart(rawArtist);
  const cTitle = cleanMetadataQueryPart(rawTitle);
  const queries = Array.from(
    new Set(
      [
        `${cArtist} ${cTitle}`.trim(),
        `${cleanMetadataQueryPart(rawTitle, false)} ${cArtist}`.trim(),
        cTitle,
      ].filter((q) => q && q.length >= 2)
    )
  );

  for (const q of queries) {
    const itRes = (await queryItunesMetadata(q, 'id')) || (await queryItunesMetadata(q, ''));
    if (itRes && itRes.genre) return itRes;
  }
  for (const q of queries) {
    const dzRes = await queryDeezerMetadata(q);
    if (dzRes && (dzRes.genre || dzRes.artworkUrl)) return dzRes;
  }
  return null;
}

function downloadAudioAndCover(videoId, slug, onPercent = null) {
  const outTemplate = path.join(AUDIO_DIR, `${slug}.%(ext)s`);
  const mp3Path = path.join(AUDIO_DIR, `${slug}.mp3`);
  const url = `https://www.youtube.com/watch?v=${videoId}`;

  if (typeof onPercent !== 'function') {
    const res = spawnSync(
      'yt-dlp',
      [
        '--ignore-errors',
        '--no-abort-on-error',
        '--no-playlist',
        '--no-warnings',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '192K',
        '--write-thumbnail',
        '--convert-thumbnails', 'jpg',
        '-o', outTemplate,
        url,
      ],
      { encoding: 'utf8', timeout: 180000 }
    );
    finalizeDownloadedCover(slug);
    if (res.status !== 0 || !fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 16384) {
      try { if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path); } catch {}
      const reason = (res.stderr || res.stdout || 'Unknown download error').trim().split('\n').slice(-2).join(' ');
      return Promise.resolve({ ok: false, reason });
    }
    return Promise.resolve({
      ok: true,
      mp3Path,
      hasCover: fs.existsSync(path.join(COVER_DIR, `${slug}.jpg`)),
    });
  }

  return new Promise((resolve) => {
    const child = spawn(
      'yt-dlp',
      [
        '--ignore-errors',
        '--no-abort-on-error',
        '--no-playlist',
        '--no-warnings',
        '--newline',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '192K',
        '--write-thumbnail',
        '--convert-thumbnails', 'jpg',
        '-o', outTemplate,
        url,
      ],
      { encoding: 'utf8' }
    );
    let tailLog = '';
    const handleChunk = (chunk) => {
      const str = String(chunk);
      tailLog = (tailLog + str).slice(-1200);
      const pctMatch = str.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
      if (pctMatch) {
        onPercent(Math.min(100, Math.round(Number(pctMatch[1]))));
      }
    };
    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);
    const killTimer = setTimeout(() => {
      try { child.kill(); } catch {}
    }, 180000);

    child.on('close', (code) => {
      clearTimeout(killTimer);
      finalizeDownloadedCover(slug);
      if (code !== 0 || !fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 16384) {
        try { if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path); } catch {}
        const reason = tailLog.trim().split('\n').slice(-2).join(' ') || 'Unknown download error';
        resolve({ ok: false, reason });
        return;
      }
      resolve({
        ok: true,
        mp3Path,
        hasCover: fs.existsSync(path.join(COVER_DIR, `${slug}.jpg`)),
      });
    });
  });
}

function downloadCleanMutedVideo(videoId, slug) {
  const tmpRaw = path.join(VIDEO_DIR, `${slug}.raw.%(ext)s`);
  const finalMp4 = path.join(VIDEO_DIR, `${slug}.mp4`);
  const url = `https://www.youtube.com/watch?v=${videoId}`;

  const dl = spawnSync(
    'yt-dlp',
    [
      '--ignore-errors',
      '--no-abort-on-error',
      '--no-playlist',
      '--no-warnings',
      '-f', 'bestvideo[height<=720][vcodec^=avc1][ext=mp4]/bestvideo[height<=720][ext=mp4]/best[height<=720][ext=mp4]',
      '-o', tmpRaw,
      url,
    ],
    { encoding: 'utf8', timeout: 240000 }
  );

  const candidates = fs.readdirSync(VIDEO_DIR).filter((f) => f.startsWith(`${slug}.raw.`));
  if (dl.status !== 0 || candidates.length === 0) {
    candidates.forEach((f) => { try { fs.unlinkSync(path.join(VIDEO_DIR, f)); } catch {} });
    return { ok: false };
  }

  const rawFile = path.join(VIDEO_DIR, candidates[0]);
  const ff = spawnSync(
    'ffmpeg',
    [
      '-y', '-v', 'error',
      '-i', rawFile,
      '-an',
      '-vf', "scale='min(1280,iw)':-2",
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '26',
      '-movflags', '+faststart',
      finalMp4,
    ],
    { encoding: 'utf8', timeout: 240000 }
  );
  try { fs.unlinkSync(rawFile); } catch {}

  if (ff.status !== 0 || !fs.existsSync(finalMp4) || fs.statSync(finalMp4).size < 16384) {
    try { if (fs.existsSync(finalMp4)) fs.unlinkSync(finalMp4); } catch {}
    return { ok: false };
  }

  return { ok: true, videoSrc: `/assets/video/${slug}.mp4` };
}

function analyzeAudioMetrics(mp3Path, fallbackDurationSec = 210) {
  let durationSec = fallbackDurationSec;
  try {
    const probe = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp3Path],
      { encoding: 'utf8', timeout: 30000 }
    );
    const d = Number(probe.trim());
    if (Number.isFinite(d) && d > 10) durationSec = Math.round(d * 100) / 100;
  } catch {}

  let meanVolumeDb = -16.5;
  try {
    const res = spawnSync(
      'ffmpeg',
      ['-v', 'info', '-i', mp3Path, '-af', 'volumedetect', '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null'],
      { encoding: 'utf8', timeout: 45000 }
    );
    const m = (res.stderr || '').match(/mean_volume:\s*([-\d.]+)\s*dB/i);
    if (m) meanVolumeDb = Number(m[1]);
  } catch {}

  let visualEnergy = 'groovy';
  if (meanVolumeDb >= -14.2) visualEnergy = 'intense';
  else if (meanVolumeDb <= -18.2) visualEnergy = 'calm';

  return { durationSec, meanVolumeDb, visualEnergy };
}

function parseSyncedLrcToSubtitles(syncedLrc, durationSec) {
  if (!syncedLrc) return [];
  const rawEntries = [];
  const lines = String(syncedLrc).split(/\r?\n/);
  const timeRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const line of lines) {
    if (/^\s*\[(?:ar|ti|al|au|by|length|offset|re|ve):[^\]]*\]\s*$/i.test(line)) continue;
    const matches = [...line.matchAll(timeRe)];
    if (!matches.length) continue;
    const text = line.replace(timeRe, '').trim();
    if (!text || /^\[(?:ar|ti|al|au|by|length|offset|re|ve):/i.test(text)) continue;
    for (const m of matches) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const msRaw = (m[3] || '0').padEnd(3, '0').slice(0, 3);
      const t = Math.round((mins * 60 + secs + Number(msRaw) / 1000) * 100) / 100;
      rawEntries.push({ start: t, text });
    }
  }

  rawEntries.sort((a, b) => a.start - b.start);
  if (!rawEntries.length) return [];

  const zones = ['center-dramatic', 'mid-left', 'mid-right', 'top-left', 'bottom-center'];
  const vectors = ['zoom-impact', 'throw-from-left', 'throw-from-right', 'ascend-rise', 'elastic-pop'];
  const subtitles = [];

  if (rawEntries[0].start > 4.0) {
    subtitles.push({
      start: 0.5,
      end: Math.round((rawEntries[0].start - 0.15) * 100) / 100,
      text: '♪ [Alunan Musik Pembuka] ♪',
      zone: 'bottom-center',
      vector: 'zoom-impact',
      isInstrumental: true,
    });
  }

  for (let i = 0; i < rawEntries.length; i++) {
    const cur = rawEntries[i];
    const next = rawEntries[i + 1];
    const nextStart = next ? next.start : Math.min(durationSec - 0.5, cur.start + 6);
    const maxEnd = Math.max(cur.start + 0.9, Math.min(nextStart - 0.08, cur.start + 6.5));
    const end = Math.round(maxEnd * 100) / 100;

    // Emphasize final word lightly for kinetic spotlight contrast
    const words = cur.text.split(/\s+/).filter(Boolean);
    const formattedText =
      words.length >= 2
        ? `${words.slice(0, -1).join(' ')} <span class="kinetic-highlight">${words[words.length - 1]}</span>`
        : cur.text;

    subtitles.push({
      start: cur.start,
      end,
      text: formattedText,
      zone: zones[i % zones.length],
      vector: vectors[i % vectors.length],
    });

    if (next && next.start - end > 7.5) {
      subtitles.push({
        start: Math.round((end + 0.4) * 100) / 100,
        end: Math.round((next.start - 0.25) * 100) / 100,
        text: '♪ [Jeda Instrumental] ♪',
        zone: 'bottom-center',
        vector: 'zoom-impact',
        isInstrumental: true,
      });
    }
  }

  return subtitles;
}

function sanitizeLyricSearchTerm(text) {
  return String(text || '')
    .replace(/[~～][^~～]{1,40}[~～]/g, ' ')
    .replace(/[\(\[（【]\s*(?:theme\s*song|soundtrack|ost|insert\s*song|from|movie|film|anime|drama|official|music|lyric|lyrics|audio|video|hd|hq|mv|live|cover|remaster(?:ed)?|lirik|terjemahan|tv\s*size|short\s*ver\.?|cm)[^\)\]）】]*[\)\]）】]/gi, '')
    .replace(/[\(\[（【][^\)\]）】]*(?:movie|film|anime|soundtrack|theme|sound\s*track|主題歌|テーマ|エンディング|オープニング|挿入歌)[^\)\]）】]*[\)\]）】]/gi, '')
    .replace(/[「」『』【】《》]/g, ' ')
    .replace(/\b(?:feat|ft|with|prod)\.?\s+[^\-|–|—\(\)\[\]]+/gi, '')
    .replace(/["""'']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePlainLyricsToSubtitles(plainLyrics, durationSec, title = '') {
  const lines = String(plainLyrics || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^\[.*\]$/.test(l));
  if (!lines.length) return [];

  const zones = ['center-dramatic', 'mid-left', 'mid-right', 'top-left', 'bottom-center'];
  const vectors = ['zoom-impact', 'throw-from-left', 'throw-from-right', 'ascend-rise', 'elastic-pop'];
  const introEnd = Math.min(18, Math.max(4, durationSec * 0.08));
  const outroStart = Math.max(introEnd + 10, durationSec * 0.92);
  const span = Math.max(8, outroStart - introEnd);
  const step = span / lines.length;

  const subtitles = [
    {
      start: 0.5,
      end: Math.round((introEnd - 0.15) * 100) / 100,
      text: `♪ [Pembuka — ${title || 'Musik'}] ♪`,
      zone: 'bottom-center',
      vector: 'zoom-impact',
      isInstrumental: true,
    },
  ];

  for (let i = 0; i < lines.length; i++) {
    const start = Math.round((introEnd + i * step) * 100) / 100;
    const end = Math.round(Math.min(outroStart, start + Math.max(1.2, step - 0.1)) * 100) / 100;
    const words = lines[i].split(/\s+/).filter(Boolean);
    const formatted =
      words.length >= 2
        ? `${words.slice(0, -1).join(' ')} <span class="kinetic-highlight">${words[words.length - 1]}</span>`
        : lines[i];

    subtitles.push({
      start,
      end,
      text: formatted,
      zone: zones[i % zones.length],
      vector: vectors[i % vectors.length],
    });
  }
  return subtitles;
}

/**
 * Multi-tier lyric lookup:
 * Tier 1: Exact synced LRC -> Tier 2: Sanitized title synced LRC ->
 * Tier 3: Plain lyrics auto-timing -> Tier 4: Instrumental Aurora fallback.
 */
async function fetchSyncedLyrics(artist, title, durationSec, cleanMeta = null) {
  const cleanTitle = sanitizeLyricSearchTerm(title);
  const cleanArtist = sanitizeLyricSearchTerm(String(artist || '').split(/[,&]/)[0]);
  const metaTitle = cleanMeta?.title ? sanitizeLyricSearchTerm(cleanMeta.title) : '';
  const metaArtist = cleanMeta?.artist ? sanitizeLyricSearchTerm(String(cleanMeta.artist).split(/[,&]/)[0]) : '';
  const queries = Array.from(
    new Set([
      `${artist} ${title}`.trim(),
      `${cleanArtist} ${cleanTitle}`.trim(),
      metaArtist && metaTitle ? `${metaArtist} ${metaTitle}`.trim() : '',
      metaTitle,
      cleanTitle,
      title,
    ].filter((q) => q.length >= 2))
  );

  let bestPlain = null;

  for (const q of queries) {
    try {
      const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'StagesOfDenialStudio/7.0' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const items = await res.json();
      if (!Array.isArray(items) || !items.length) continue;

      const byDuration = [...items].sort(
        (a, b) => Math.abs((a.duration || durationSec) - durationSec) - Math.abs((b.duration || durationSec) - durationSec)
      );

      const isDurationAcceptable = (it) => {
        const cDur = Number(it?.duration) || 0;
        if (durationSec >= 150 && cDur > 0 && cDur < 130) return false;
        return Math.abs((cDur || durationSec) - durationSec) <= 18;
      };

      const withSynced = byDuration.find(
        (it) =>
          it &&
          typeof it.syncedLyrics === 'string' &&
          it.syncedLyrics.trim().length > 20 &&
          isDurationAcceptable(it)
      );
      if (withSynced) {
        return {
          subtitles: parseSyncedLrcToSubtitles(withSynced.syncedLyrics, durationSec),
          lyricMode: 'synced',
          hasLyrics: true,
        };
      }

      if (!bestPlain) {
        const plainItem = byDuration.find(
          (it) =>
            it &&
            typeof it.plainLyrics === 'string' &&
            it.plainLyrics.trim().length > 25 &&
            isDurationAcceptable(it)
        );
        if (plainItem) bestPlain = plainItem.plainLyrics;
      }
    } catch {}
  }

  if (bestPlain) {
    return {
      subtitles: parsePlainLyricsToSubtitles(bestPlain, durationSec, cleanTitle || title),
      lyricMode: 'auto-plain',
      hasLyrics: true,
    };
  }

  // Tier 4: Pure Instrumental mode (explicit non-error cinematic status)
  return {
    subtitles: [
      {
        start: 1.0,
        end: Math.max(8, Math.round((durationSec - 1.5) * 100) / 100),
        text: '♪ [Mode Instrumental] ♪',
        zone: 'center-cinematic',
        vector: 'zoom-impact',
        isInstrumental: true,
      },
    ],
    lyricMode: 'instrumental',
    hasLyrics: false,
  };
}

function buildTrackActs(title, artist, durationSec, palette) {
  const q1 = Math.round(durationSec * 0.22 * 100) / 100;
  const q2 = Math.round(durationSec * 0.50 * 100) / 100;
  const q3 = Math.round(durationSec * 0.78 * 100) / 100;
  const end = Math.round(durationSec * 100) / 100;

  return [
    {
      id: 'act1',
      roman: 'I',
      chapterBadge: 'BABAK I • PEMBUKA',
      heading: title,
      lead: `Ruang awal menuju atmosfer ${title} oleh ${artist}.`,
      startTime: 0,
      endTime: q1,
      theme: 'slate',
      visualMode: 'intro',
      glowColor: palette.accentCold,
      videoFilter: 'contrast(106%) brightness(0.75)',
      videoOpacity: 0.7,
    },
    {
      id: 'act2',
      roman: 'II',
      chapterBadge: 'BABAK II • ALUR NADA',
      heading: `${artist} · Atmosfer`,
      lead: 'Lapisan melodi dan harmoni vokal mulai membangun intensitas emosi.',
      startTime: q1,
      endTime: q2,
      theme: 'indigo',
      visualMode: 'verse',
      glowColor: palette.accentSecondary,
      videoFilter: 'contrast(112%) brightness(0.84) saturate(1.08)',
      videoOpacity: 0.8,
    },
    {
      id: 'act3',
      roman: 'III',
      chapterBadge: 'BABAK III • KLIMAKS',
      heading: title.toUpperCase(),
      lead: 'Puncak dinamika frekuensi rendah dan resonansi vokal utama.',
      startTime: q2,
      endTime: q3,
      theme: 'crimson',
      visualMode: 'climax',
      glowColor: palette.accentPrimary,
      videoFilter: 'contrast(120%) brightness(0.90) saturate(1.16)',
      videoOpacity: 0.9,
    },
    {
      id: 'act4',
      roman: 'IV',
      chapterBadge: 'BABAK IV • PENUTUP',
      heading: 'Resonansi Akhir',
      lead: 'Gema akhir mereda perlahan menyisakan ruang tenang bagi bab berikutnya.',
      startTime: q3,
      endTime: end,
      theme: 'amber',
      visualMode: 'outro',
      glowColor: palette.accentCold,
      videoFilter: 'grayscale(35%) contrast(105%) brightness(0.72)',
      videoOpacity: 0.62,
    },
  ];
}

function isPromoOrShortClip(title, durationSec) {
  const dur = Number(durationSec) || 0;
  if (dur > 0 && dur < 120) return true;
  return /\b(CM|Teaser|Trailer|Preview|TV\s*Size|Short\s*Ver\.?|Promo)\b|特別編集|ショート/i.test(String(title || ''));
}

function findOfficialFullAudioVideoId(artist, title) {
  const cleanArtist = sanitizeLyricSearchTerm(String(artist || '').split(/[,&]/)[0]);
  const cleanTitle = sanitizeLyricSearchTerm(title);
  const query = `${cleanArtist} - ${cleanTitle} Official Audio`.replace(/\s+/g, ' ').trim();
  if (query.length < 4) return null;

  try {
    const res = spawnSync(
      'yt-dlp',
      ['--dump-single-json', '--flat-playlist', '--no-warnings', `ytsearch1:${query}`],
      { encoding: 'utf8', timeout: 30000 }
    );
    if (res.status !== 0 || !res.stdout) return null;
    const parsed = JSON.parse(res.stdout);
    const entry = Array.isArray(parsed?.entries) ? parsed.entries[0] : parsed;
    if (entry?.id && /^[a-zA-Z0-9_-]{6,20}$/.test(entry.id)) {
      return {
        videoId: entry.id,
        title: entry.title || cleanTitle,
        duration: Number(entry.duration) || 0,
      };
    }
  } catch {}
  return null;
}

async function importSinglePlaylistTrack({
  videoId,
  title,
  artist,
  fallbackDuration,
  slugSeed,
  existingIds,
  tracks,
  downloadVideo = true,
  colorIndex = 0,
  source = 'ytm',
  fallbackThumb = '',
  onStepProgress = null,
}) {
  let effectiveVideoId = videoId;
  const isSpotifySource = source === 'spotify' || String(videoId).startsWith('sp_');
  let slug = slugSeed || slugify(title);
  if (existingIds.has(slug)) slug = `${slug}-${slugify(artist)}`.slice(0, 56);
  if (existingIds.has(slug)) slug = `${slug}-${effectiveVideoId.slice(0, 5).toLowerCase()}`;

  if (isSpotifySource) {
    if (onStepProgress) {
      onStepProgress({ stage: 'resolving', trackPct: 4, detail: `Mencocokkan Official Full Audio untuk Spotify: ${title}...` });
    }
    const matched = findOfficialFullAudioVideoId(artist, title);
    if (!matched?.videoId) {
      return { ok: false, reason: `Official Full Audio untuk "${title}" tidak ditemukan` };
    }
    effectiveVideoId = matched.videoId;
  }

  // Reuse pre-downloaded non-empty MP3 on disk if present, otherwise download cleanly with live progress
  let mp3Path = path.join(AUDIO_DIR, `${slug}.mp3`);
  let hasCover = fs.existsSync(path.join(COVER_DIR, `${slug}.jpg`));

  if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 16384) {
    if (onStepProgress) onStepProgress({ stage: 'downloading', trackPct: 8, detail: `Mengunduh audio: ${title}...` });
    let audioRes = await downloadAudioAndCover(effectiveVideoId, slug, (dlPct) => {
      if (onStepProgress) {
        const mapped = Math.round(8 + dlPct * 0.48);
        onStepProgress({ stage: 'downloading', trackPct: mapped, detail: `Mengunduh audio: ${title}... (${dlPct}%)` });
      }
    });

    // Fallback: ONLY IF original playlist videoId fails to download, attempt to search official audio
    if (!audioRes.ok) {
      if (onStepProgress) {
        onStepProgress({
          stage: 'upgrading',
          trackPct: 6,
          detail: `Video playlist gagal diunduh — mencari Official Full Audio alternatif: ${title}...`,
        });
      }
      const upgraded = findOfficialFullAudioVideoId(artist, title);
      if (upgraded && upgraded.videoId && upgraded.videoId !== effectiveVideoId) {
        effectiveVideoId = upgraded.videoId;
        audioRes = await downloadAudioAndCover(effectiveVideoId, slug);
      }
    }

    if (!audioRes.ok) {
      return { ok: false, reason: audioRes.reason };
    }
    mp3Path = audioRes.mp3Path;
    hasCover = audioRes.hasCover;
  }

  let videoSrc = '';
  const cachedMp4 = path.join(VIDEO_DIR, `${slug}.mp4`);
  if (fs.existsSync(cachedMp4) && fs.statSync(cachedMp4).size >= 16384) {
    videoSrc = `/assets/video/${slug}.mp4`;
  } else if (downloadVideo) {
    if (onStepProgress) onStepProgress({ stage: 'video', trackPct: 62, detail: `Menyiapkan visual latar: ${title}...` });
    const vidRes = downloadCleanMutedVideo(effectiveVideoId, slug);
    if (vidRes.ok) videoSrc = vidRes.videoSrc;
  }

  if (onStepProgress) onStepProgress({ stage: 'lyrics', trackPct: 72, detail: `Mendeteksi genre asli & sampul album: ${title}...` });
  const { durationSec, meanVolumeDb, visualEnergy: rmsEnergy } = analyzeAudioMetrics(mp3Path, fallbackDuration || 210);
  const apiMeta = await lookupTrackMetadataApi(artist, title);
  const finalTitle = apiMeta?.title || title;
  const finalArtist = apiMeta?.artist || artist;
  const finalYear = apiMeta?.year || String(new Date().getFullYear());
  const coverLookup = apiMeta?.artworkUrl
    ? { artworkUrl: apiMeta.artworkUrl }
    : await fetchOfficialAlbumCover(finalArtist, finalTitle, fallbackThumb);
  if (coverLookup?.artworkUrl) {
    const downloadedHiRes = await downloadCoverFromUrl(coverLookup.artworkUrl, slug);
    if (downloadedHiRes) hasCover = true;
  }

  if (onStepProgress) onStepProgress({ stage: 'lyrics', trackPct: 80, detail: `Mencari & mengkalibrasi lirik 50ms: ${finalTitle}...` });
  const { subtitles: rawSubs, lyricMode, hasLyrics } = await fetchSyncedLyrics(finalArtist, finalTitle, durationSec, apiMeta);
  const resolvedGenre = apiMeta?.genre || (lyricMode === 'instrumental' ? 'Instrumental Aurora' : 'Pop');
  const visualEnergy = inferEnergyFromGenre(resolvedGenre, rmsEnergy);
  const palettePool = EYE_COMFORT_POOL[visualEnergy] || EYE_COMFORT_POOL.groovy;
  const palette = palettePool[colorIndex % palettePool.length];

  const slimTrack = {
    id: slug,
    title: finalTitle,
    artist: finalArtist,
    year: finalYear,
    genre: resolvedGenre,
    duration: durationSec,
    audioSrc: `/assets/audio/${slug}.mp3`,
    videoSrc,
    ...(hasCover ? { coverSrc: `/assets/covers/${slug}.jpg` } : {}),
    lyricsSrc: `/assets/lyrics/${slug}.json`,
    isOriginal: false,
    hasLyrics,
    lyricMode,
    videoId,
    accentPrimary: palette.accentPrimary,
    accentSecondary: palette.accentSecondary,
    accentCold: palette.accentCold,
    bgColor: '#0B0C10',
    theme: palette.theme,
    particleStyle: palette.particleStyle,
    visualEnergy,
    description:
      lyricMode === 'instrumental'
        ? `${finalTitle} oleh ${finalArtist} — Mode Instrumental Aurora.`
        : `${finalTitle} oleh ${finalArtist} (${resolvedGenre}) — Diimpor dari ${isSpotifySource ? 'Spotify' : 'YouTube / YTM'} Playlist.`,
    acts: buildTrackActs(finalTitle, finalArtist, durationSec, palette),
  };

  // Run 50ms vocal calibration & save decoupled lyric file
  const { subs } = calibrateTrackSubtitles(slimTrack, mp3Path, rawSubs);
  await autoTranslateSubtitles(subs);
  fs.writeFileSync(
    path.join(LYRICS_DIR, `${slug}.json`),
    JSON.stringify({ id: slug, lyricMode, hasLyrics, subtitles: subs }, null, 2) + '\n',
    'utf8'
  );

  if (onStepProgress) onStepProgress({ stage: 'saved', trackPct: 100, detail: `Tersimpan: ${title} (${lyricMode === 'instrumental' ? 'Mode Instrumental Aurora' : `${subs.length} baris lirik`})` });
  tracks.push(slimTrack);
  existingIds.add(slug);

  return {
    ok: true,
    track: slimTrack,
    summary: {
      id: slug,
      title: finalTitle,
      artist: finalArtist,
      genre: resolvedGenre,
      videoId,
      durationSec,
      meanVolumeDb,
      visualEnergy,
      hasVideo: Boolean(videoSrc),
      hasCover,
      hasLyrics,
      lyricMode,
      lyricLines: subs.length,
    },
  };
}

/**
 * Programmatic API used by Vite Dev Server POST /api/import-selected-tracks (with live progress streaming)
 */
async function importSelectedTracks({ videoIds = [], audioOnly = false, onProgress = null } = {}) {
  ensureDirs();
  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const existingIds = new Set(tracks.map((t) => t.id));
  const catalog = fs.existsSync(CATALOG_PATH)
    ? JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'))
    : { items: [] };
  const catalogByVideoId = new Map((catalog.items || []).map((item) => [item.videoId, item]));

  const importedTracks = [];
  const skipped = [];
  const total = videoIds.length;

  for (let i = 0; i < total; i++) {
    const rawId = videoIds[i];
    const videoId = String(rawId || '').trim();
    const index = i + 1;

    if (!/^(sp_[a-zA-Z0-9_-]{4,40}|[a-zA-Z0-9_-]{6,20})$/.test(videoId)) {
      skipped.push({ videoId, reason: 'Invalid videoId' });
      continue;
    }

    const catEntry = catalogByVideoId.get(videoId);
    const title = catEntry?.title || `Track ${videoId}`;
    const artist = catEntry?.artist || (catEntry?.source === 'spotify' ? 'Spotify Artist' : 'YouTube Music');

    const emit = (trackPct, stage, message) => {
      if (typeof onProgress !== 'function') return;
      const overallPct = Math.min(99, Math.round(((i + trackPct / 100) / Math.max(1, total)) * 100));
      onProgress({ type: 'progress', index, total, percent: overallPct, stage, message, videoId, title });
    };

    const dupId = isDuplicateTrack(title, artist, tracks);
    if (dupId) {
      skipped.push({ videoId, title, reason: `Sudah terpasang (${dupId})` });
      emit(100, 'skipped', `[${index}/${total}] Dilewati (sudah ada): ${title}`);
      continue;
    }

    emit(5, 'starting', `[${index}/${total}] Memulai: ${title}...`);

    const res = await importSinglePlaylistTrack({
      videoId,
      title,
      artist,
      fallbackDuration: catEntry?.duration || 210,
      slugSeed: catEntry?.slug || slugify(title),
      existingIds,
      tracks,
      downloadVideo: !audioOnly,
      colorIndex: tracks.length,
      source: catEntry?.source || 'ytm',
      fallbackThumb: catEntry?.thumbnail || '',
      onStepProgress: ({ stage, trackPct, detail }) => {
        emit(trackPct, stage, `[${index}/${total}] ${detail}`);
      },
    });

    if (!res.ok) {
      skipped.push({ videoId, title, reason: res.reason });
      emit(100, 'skipped', `[${index}/${total}] Dilewati (${title}): ${res.reason}`);
      continue;
    }

    if (catEntry) {
      catEntry.installed = true;
      catEntry.matchedTrackId = res.track.id;
    }
    importedTracks.push(res.track);
    fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');
  }

  // Sync updated catalog status to config + public
  if (fs.existsSync(CATALOG_PATH)) {
    catalog.updatedAt = new Date().toISOString();
    const rawCat = JSON.stringify(catalog, null, 2) + '\n';
    fs.writeFileSync(CATALOG_PATH, rawCat, 'utf8');
    fs.writeFileSync(PUBLIC_CATALOG_PATH, rawCat, 'utf8');
  }

  if (typeof onProgress === 'function') {
    onProgress({
      type: 'progress',
      index: total,
      total,
      percent: 100,
      stage: 'complete',
      message: `Selesai! ${importedTracks.length} lagu ditambahkan${skipped.length ? ` (${skipped.length} dilewati)` : ''}.`,
    });
  }

  return { importedTracks, skipped, tracks, catalog };
}

/**
 * Safely remove a user-imported track (Original curated 14 tracks are protected).
 */
function deleteInstalledTrack(trackId) {
  const safeId = String(trackId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(safeId)) {
    const err = new Error('ID lagu tidak valid');
    err.statusCode = 400;
    throw err;
  }

  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const targetIdx = tracks.findIndex((t) => t.id === safeId);
  if (targetIdx === -1) {
    const err = new Error('Lagu tidak ditemukan di koleksi');
    err.statusCode = 404;
    throw err;
  }

  const target = tracks[targetIdx];
  if (target.isOriginal === true) {
    const err = new Error('14 lagu Kurasi Utama dilindungi dan tidak dapat dihapus');
    err.statusCode = 403;
    throw err;
  }

  tracks.splice(targetIdx, 1);
  fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');

  // Remove decoupled lyric JSON & track-specific downloaded media safely inside public/assets
  const safePublicDir = path.resolve(ROOT, 'public', 'assets');
  const candidateRelPaths = [
    path.join('lyrics', `${safeId}.json`),
    path.join('audio', `${safeId}.mp3`),
    path.join('video', `${safeId}.mp4`),
    path.join('covers', `${safeId}.jpg`),
  ];
  for (const rel of candidateRelPaths) {
    const resolved = path.resolve(safePublicDir, rel);
    if (resolved.startsWith(safePublicDir + path.sep) && fs.existsSync(resolved)) {
      try { fs.unlinkSync(resolved); } catch {}
    }
  }

  let catalog = { items: [] };
  if (fs.existsSync(CATALOG_PATH)) {
    catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
    if (Array.isArray(catalog.items)) {
      for (const item of catalog.items) {
        if (item.matchedTrackId === safeId || (target.videoId && item.videoId === target.videoId)) {
          item.installed = false;
          item.matchedTrackId = null;
        }
      }
    }
    catalog.updatedAt = new Date().toISOString();
    const rawCat = JSON.stringify(catalog, null, 2) + '\n';
    fs.writeFileSync(CATALOG_PATH, rawCat, 'utf8');
    fs.writeFileSync(PUBLIC_CATALOG_PATH, rawCat, 'utf8');
  }

  return { ok: true, removedId: safeId, tracks, catalog };
}

/**
 * Enrich existing imported tracks (non-original or generic "Playlist" genre) with
 * real iTunes/Deezer primaryGenreName, clean title/artist/year, 600x600 square cover art,
 * and mapped visualEnergy + Eye-Comfort color palette.
 */
async function enrichInstalledTracks() {
  ensureDirs();
  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const updated = [];

  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const isGenericGenre = /^playlist/i.test(String(t.genre || ''));
    if (t.isOriginal && !isGenericGenre) continue;

    const cleanSeed = cleanVideoTitleAndArtist(t.title, t.artist);
    const meta =
      (await lookupTrackMetadataApi(cleanSeed.artist, cleanSeed.title)) ||
      (await lookupTrackMetadataApi(t.artist, t.title));

    const prevGenre = t.genre;
    const prevEnergy = t.visualEnergy;
    const genre = meta?.genre || (t.lyricMode === 'instrumental' ? 'Instrumental Aurora' : 'Pop');
    const visualEnergy = inferEnergyFromGenre(genre, t.visualEnergy || 'groovy');
    const pool = EYE_COMFORT_POOL[visualEnergy] || EYE_COMFORT_POOL.groovy;
    const palette = pool[i % pool.length];

    if (meta?.title) t.title = meta.title;
    if (meta?.artist) t.artist = meta.artist;
    if (meta?.year) t.year = meta.year;
    t.genre = genre;
    t.visualEnergy = visualEnergy;
    t.accentPrimary = palette.accentPrimary;
    t.accentSecondary = palette.accentSecondary;
    t.accentCold = palette.accentCold;
    t.theme = palette.theme;
    t.particleStyle = palette.particleStyle;
    t.description = `${t.title} oleh ${t.artist} (${genre}) — Diimpor dari YouTube / YTM Playlist.`;

    if (meta?.artworkUrl) {
      const okCover = await downloadCoverFromUrl(meta.artworkUrl, t.id);
      if (okCover) {
        t.coverSrc = `/assets/covers/${t.id}.jpg`;
        delete t.coverImage;
      }
    }

    if (Array.isArray(t.acts) && t.acts.length > 0) {
      t.acts[0].glowColor = palette.accentCold;
      if (t.acts[1]) t.acts[1].glowColor = palette.accentSecondary;
      if (t.acts[2]) t.acts[2].glowColor = palette.accentPrimary;
      if (t.acts[3]) t.acts[3].glowColor = palette.accentCold;
    }

    updated.push({
      id: t.id,
      title: t.title,
      artist: t.artist,
      prevGenre,
      genre: t.genre,
      prevEnergy,
      visualEnergy: t.visualEnergy,
      year: t.year,
      source: meta?.source || 'fallback',
    });
  }

  fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');
  return updated;
}

/**
 * Repair / upgrade track covers that are missing, placeholder-small, or non-square widescreen frames
 * into official square album covers (600x600+) via iTunes Search API / Deezer API.
 */
async function repairAllTrackCovers() {
  ensureDirs();
  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const results = [];
  let changedJson = false;

  for (const t of tracks) {
    const slug = t.id;
    const targetCoverPath = path.join(COVER_DIR, `${slug}.jpg`);
    const currentRel = String(t.coverSrc || '').replace(/^\/+/, '');
    const currentAbs = currentRel ? path.join(ROOT, 'public', currentRel) : targetCoverPath;
    const probeTarget = fs.existsSync(targetCoverPath) ? targetCoverPath : currentAbs;

    const exists = fs.existsSync(probeTarget);
    const size = exists ? fs.statSync(probeTarget).size : 0;
    const dims = exists ? probeImageDimensions(probeTarget) : null;
    const isSquareHiRes =
      exists &&
      size >= 4096 &&
      dims &&
      dims.width >= 500 &&
      dims.height >= 500 &&
      Math.abs(dims.width - dims.height) <= 20;

    if (isSquareHiRes) {
      if (t.coverSrc !== `/assets/covers/${slug}.jpg` && fs.existsSync(targetCoverPath)) {
        t.coverSrc = `/assets/covers/${slug}.jpg`;
        changedJson = true;
      }
      results.push({
        id: slug,
        title: t.title,
        before: `${dims.width}x${dims.height}`,
        after: `${dims.width}x${dims.height}`,
        source: 'cached-square',
        status: 'kept',
      });
      continue;
    }

    const coverRes = await fetchOfficialAlbumCover(t.artist, t.title, '');
    if (coverRes?.artworkUrl) {
      const ok = await downloadCoverFromUrl(coverRes.artworkUrl, slug);
      const afterDims = ok ? probeImageDimensions(targetCoverPath) : null;
      if (ok && afterDims && afterDims.width >= 400 && Math.abs(afterDims.width - afterDims.height) <= 25) {
        t.coverSrc = `/assets/covers/${slug}.jpg`;
        changedJson = true;
        results.push({
          id: slug,
          title: t.title,
          before: dims ? `${dims.width}x${dims.height}` : 'missing',
          after: `${afterDims.width}x${afterDims.height}`,
          source: coverRes.source,
          status: 'upgraded',
        });
        continue;
      }
    }

    results.push({
      id: slug,
      title: t.title,
      before: dims ? `${dims.width}x${dims.height}` : 'missing',
      after: dims ? `${dims.width}x${dims.height}` : 'missing',
      source: coverRes?.source || 'none',
      status: 'unchanged',
    });
  }

  if (changedJson) {
    fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');
  }
  return results;
}

function stripHtmlTags(text) {
  return String(text || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function translateBatchToIndonesian(lines, sourceLang = 'auto') {
  if (!lines.length) return { detectedLang: 'id', translated: [] };
  const query = lines.join('\n');
  const sl = encodeURIComponent(sourceLang || 'auto');
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=id&dt=t&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { detectedLang: '', translated: [] };
    const data = await res.json();
    const detectedLang = String(data?.[2] || sourceLang || '').toLowerCase();
    const fullText = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || '').join('') : '';
    return { detectedLang, translated: fullText.split('\n').map((s) => s.trim()) };
  } catch {
    return { detectedLang: '', translated: [] };
  }
}

function detectRegionalOrForeignSourceLang(allText, trackMeta = {}) {
  const sample = `${allText} ${trackMeta?.genre || ''}`;
  if (/[\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af\u0400-\u04ff]/.test(allText)) return { sourceLang: 'auto', force: true };
  if (/\b(tresno|kowe|sliramu|ati|nangis|ora|ojo|ra|iso|sampeyan|panjenengan|mendem|ambyar|ngenteni|lungo|mergo|gusti|wong|aku sing|jawa|campursari|koplo)\b/i.test(sample)) {
    return { sourceLang: 'jw', force: true };
  }
  if (/\b(abdi|anjeun|nyaah|bogoh|hate|teuing|moal|urang|maneh|kuring|deudeuh|pisan|henteu|kumaha|sunda)\b/i.test(sample)) {
    return { sourceLang: 'su', force: true };
  }
  if (/\b(sengko|ba'na|neser|kerrong|dhika|denai|adiak|tiang|tresna|holong|ito|madura|minang|bali|batak)\b/i.test(sample)) {
    return { sourceLang: 'auto', force: true };
  }
  return { sourceLang: 'auto', force: false };
}

async function detectAndTranslateSubtitles(subtitles, trackMeta = {}) {
  if (!Array.isArray(subtitles) || !subtitles.length) return 0;
  const candidates = [];
  for (let i = 0; i < subtitles.length; i++) {
    const s = subtitles[i];
    if (!s || s.isInstrumental || s.translation) continue;
    const plain = stripHtmlTags(s.text);
    if (!plain || plain.includes('♪') || /^\[.*\]$/.test(plain)) continue;
    candidates.push({ idx: i, plain });
  }
  if (!candidates.length) return 0;

  const { sourceLang, force } = detectRegionalOrForeignSourceLang(
    candidates.map((c) => c.plain).join(' '),
    trackMeta
  );

  let added = 0;
  const BATCH_SIZE = 14;
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const chunk = candidates.slice(i, i + BATCH_SIZE);
    const { detectedLang, translated } = await translateBatchToIndonesian(
      chunk.map((c) => c.plain),
      sourceLang
    );
    if (!force && (detectedLang === 'id' || detectedLang === 'ms')) continue;
    for (let j = 0; j < chunk.length; j++) {
      const tr = translated[j];
      const orig = chunk[j].plain;
      if (tr && tr.toLowerCase() !== orig.toLowerCase()) {
        subtitles[chunk[j].idx].translation = tr;
        added += 1;
      }
    }
  }
  return added;
}

async function autoTranslateSubtitles(subtitles, trackMeta = {}) {
  return detectAndTranslateSubtitles(subtitles, trackMeta);
}

async function enrichTrackLyricsTranslations(targetIds = []) {
  const filterSet = new Set(targetIds);
  const files = fs.readdirSync(LYRICS_DIR).filter((f) => f.endsWith('.json'));
  const results = [];
  for (const file of files) {
    const id = file.replace(/\.json$/i, '');
    if (filterSet.size > 0 && !filterSet.has(id)) continue;
    const fullPath = path.join(LYRICS_DIR, file);
    const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (!Array.isArray(data?.subtitles)) continue;
    const added = await autoTranslateSubtitles(data.subtitles);
    if (added > 0) {
      fs.writeFileSync(fullPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    }
    results.push({ id, addedTranslations: added });
  }
  return results;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  ensureDirs();

  if (opts.setupMedia) {
    console.log('[SETUP:MEDIA] Menyiapkan audio MP3 untuk 14 lagu kurasi utama...');
    const res = await setupCuratedMedia({
      onProgress: (evt) => {
        if (evt?.message) console.log(`  [${evt.percent ?? 0}%] ${evt.message}`);
      },
    });
    console.log(
      `[SETUP:MEDIA] Selesai: ${res.downloaded.length} diunduh, ${res.alreadyReady.length} sudah ada, ${res.failed.length} gagal.`
    );
    return;
  }

  if (opts.translateLyrics) {
    console.log('[TRANSLATE] Enriching non-Indonesian lyrics with Indonesian translation subtitles...');
    const res = await enrichTrackLyricsTranslations(opts.trackIds);
    console.table(res);
    return;
  }

  if (opts.repairCovers) {
    console.log('[REPAIR:COVERS] Checking & upgrading non-square/missing track covers to official 600x600 artwork...');
    const res = await repairAllTrackCovers();
    console.table(res);
    const upgraded = res.filter((r) => r.status === 'upgraded').length;
    console.log(`[REPAIR:COVERS] Upgraded ${upgraded} of ${res.length} track covers.`);
    return;
  }

  if (opts.enrichInstalled) {
    console.log('[ENRICH] Detecting real genres & hi-res covers for installed imports...');
    const res = await enrichInstalledTracks();
    console.table(res);
    console.log(`[ENRICH] Updated ${res.length} track(s) in config/tracks.json.`);
    return;
  }

  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const existingIds = new Set(tracks.map((t) => t.id));

  const { playlistTitle, entries } = inspectPlaylist(opts.playlistUrl);
  console.log(`Found ${entries.length} entries in "${playlistTitle}". Existing tracks: ${tracks.length}\n`);

  const report = {
    timestamp: new Date().toISOString(),
    playlistTitle,
    totalPlaylistEntries: entries.length,
    existingBefore: tracks.length,
    added: [],
    skippedDuplicates: [],
    skippedCopyrightOrError: [],
    skippedNotAttemptedLimit: 0,
  };

  let videosDownloaded = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const videoId = entry?.id;
    if (!videoId) continue;

    const rawTitle = entry.title || `Track ${i + 1}`;
    const rawUploader = entry.uploader || entry.channel || '';

    if (/^\[(Deleted|Private)\s+video\]$/i.test(rawTitle)) {
      report.skippedCopyrightOrError.push({ videoId, title: rawTitle, reason: 'Deleted or private video' });
      continue;
    }

    const { title, artist } = cleanVideoTitleAndArtist(rawTitle, rawUploader);
    const dupId = isDuplicateTrack(title, artist, tracks);
    if (dupId) {
      report.skippedDuplicates.push({ videoId, title, artist, matchedTrackId: dupId });
      continue;
    }

    if (report.added.length >= opts.limit) {
      report.skippedNotAttemptedLimit++;
      continue;
    }

    if (opts.dryRun) {
      const slug = slugify(title);
      console.log(`[DRY-RUN] Would import: ${artist} — ${title} (slug=${slug}, id=${videoId})`);
      report.added.push({ id: slug, title, artist, videoId, dryRun: true });
      existingIds.add(slug);
      continue;
    }

    console.log(`[${report.added.length + 1}] Importing "${title}" — ${artist} (${videoId})...`);
    const shouldVid = !opts.audioOnly && videosDownloaded < opts.videoLimit;
    const res = await importSinglePlaylistTrack({
      videoId,
      title,
      artist,
      fallbackDuration: Number(entry.duration) || 210,
      slugSeed: slugify(title),
      existingIds,
      tracks,
      downloadVideo: shouldVid,
      colorIndex: report.added.length,
    });

    if (!res.ok) {
      console.warn(`   -> SKIPPED (Audio error / copyright / unavailable): ${res.reason}`);
      report.skippedCopyrightOrError.push({ videoId, title, artist, reason: res.reason });
      continue;
    }

    if (res.summary.hasVideo) videosDownloaded++;
    report.added.push(res.summary);
    fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');
    console.log(
      `   -> OK: duration=${res.summary.durationSec}s | energy=${res.summary.visualEnergy} (${res.summary.meanVolumeDb} dB) | video=${res.summary.hasVideo ? 'MP4' : 'Silk Aurora'} | lyrics=${res.summary.lyricLines} lines`
    );
  }

  report.totalAfter = tracks.length;
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('\n[4/4] IMPORT SUMMARY');
  console.log(`  Added new tracks : ${report.added.length}`);
  console.log(`  Skipped (dup)    : ${report.skippedDuplicates.length}`);
  console.log(`  Skipped (err/CR) : ${report.skippedCopyrightOrError.length}`);
  if (report.skippedNotAttemptedLimit > 0) {
    console.log(`  Remaining in list: ${report.skippedNotAttemptedLimit} (capped by --limit=${opts.limit})`);
  }
  console.log(`  Total tracks now : ${tracks.length}`);
  console.log(`  Report written   : ${REPORT_PATH}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Fatal importer error:', err);
    process.exit(1);
  });
}

async function searchLyricCandidates(query, artist = '', title = '', durationSec = 210, genre = '') {
  const cleanManual = sanitizeLyricSearchTerm(query);
  const cleanArtist = sanitizeLyricSearchTerm(String(artist || '').split(/[,&]/)[0]);
  const cleanTitle = sanitizeLyricSearchTerm(title);
  const mainTitle = cleanTitle.replace(/[\-\–\—\|:\/].*$/, '').trim();
  const queries = Array.from(
    new Set([
      String(query || '').trim(),
      cleanManual,
      `${cleanArtist} ${cleanTitle}`.trim(),
      `${cleanArtist} ${mainTitle}`.trim(),
      genre ? `${mainTitle} ${cleanArtist} ${genre}`.trim() : '',
      cleanTitle,
      mainTitle,
    ].filter((q) => q.length >= 2))
  );

  const seenIds = new Set();
  const candidates = [];

  for (const q of queries) {
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
        headers: { 'User-Agent': 'StagesOfDenialStudio/9.5' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const items = await res.json();
      if (!Array.isArray(items)) continue;
      for (const it of items) {
        if (!it || seenIds.has(it.id)) continue;
        const hasSynced = typeof it.syncedLyrics === 'string' && it.syncedLyrics.trim().length > 20;
        const hasPlain = typeof it.plainLyrics === 'string' && it.plainLyrics.trim().length > 20;
        if (!hasSynced && !hasPlain) continue;
        seenIds.add(it.id);
        candidates.push({
          id: it.id,
          trackName: it.trackName || it.name || title || q,
          artistName: it.artistName || artist || 'Unknown',
          albumName: it.albumName || '',
          duration: Number(it.duration) || durationSec,
          durationDiffSec: Math.round(Math.abs((Number(it.duration) || durationSec) - durationSec)),
          hasSynced,
          hasPlain,
          syncedLyrics: it.syncedLyrics || '',
          plainLyrics: it.plainLyrics || '',
        });
      }
      if (candidates.length >= 8) break;
    } catch {}
  }

  candidates.sort((a, b) => {
    if (a.hasSynced !== b.hasSynced) return a.hasSynced ? -1 : 1;
    return Math.abs((a.duration || durationSec) - durationSec) - Math.abs((b.duration || durationSec) - durationSec);
  });

  return candidates.slice(0, 10);
}

function detectAudioIntroOnsetSec(mp3Path) {
  if (!mp3Path || !fs.existsSync(mp3Path)) return 0;
  try {
    const res = spawnSync(
      'ffmpeg',
      ['-i', mp3Path, '-af', 'silencedetect=noise=-35dB:d=0.4', '-t', '25', '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null'],
      { encoding: 'utf8', timeout: 12000 }
    );
    const stderr = String(res.stderr || '');
    const startMatch = stderr.match(/silence_start:\s*([\d.]+)/);
    const endMatch = stderr.match(/silence_end:\s*([\d.]+)/);
    if (startMatch && endMatch && Number(startMatch[1]) < 0.6) {
      return Number(endMatch[1]) || 0;
    }
  } catch {}
  return 0;
}

function alignSubtitlesVocalOnset(subtitles, mp3Path) {
  if (!Array.isArray(subtitles) || !subtitles.length) return subtitles;
  const silenceEnd = detectAudioIntroOnsetSec(mp3Path);
  const firstVocal = subtitles.find((s) => s && !s.isInstrumental);
  if (!firstVocal || silenceEnd <= 1.0) return subtitles;
  const diff = silenceEnd - firstVocal.start;
  if (Math.abs(diff) <= 1.2 || diff < 0) return subtitles;
  const shift = Math.min(12, Number(diff.toFixed(2)));
  return subtitles.map((s) => ({
    ...s,
    start: Math.max(0.2, Number((s.start + shift).toFixed(2))),
    end: Math.max(0.5, Number((s.end + shift).toFixed(2))),
  }));
}

async function applyFetchedLyricsToTrack(trackId, candidate, durationOverride = 0) {
  ensureDirs();
  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const idx = tracks.findIndex((t) => t.id === trackId);
  if (idx < 0) {
    const err = new Error(`Track "${trackId}" tidak ditemukan`);
    err.statusCode = 404;
    throw err;
  }

  const track = tracks[idx];
  const dur = Number(durationOverride) || Number(track.duration) || Number(candidate?.duration) || 210;
  let rawSubs = [];
  let lyricMode = 'synced';

  if (candidate?.syncedLyrics && candidate.syncedLyrics.trim().length > 20) {
    rawSubs = parseSyncedLrcToSubtitles(candidate.syncedLyrics, dur);
    lyricMode = 'synced';
  } else if (candidate?.plainLyrics && candidate.plainLyrics.trim().length > 20) {
    rawSubs = parsePlainLyricsToSubtitles(candidate.plainLyrics, dur, track.title);
    lyricMode = 'auto-plain';
  } else {
    throw new Error('Kandidat lirik kosong');
  }

  const mp3Path = path.join(AUDIO_DIR, `${track.id}.mp3`);
  rawSubs = alignSubtitlesVocalOnset(rawSubs, mp3Path);
  const { subs } = fs.existsSync(mp3Path)
    ? calibrateTrackSubtitles(track, mp3Path, rawSubs)
    : { subs: rawSubs };
  await autoTranslateSubtitles(subs);

  fs.writeFileSync(
    path.join(LYRICS_DIR, `${track.id}.json`),
    JSON.stringify({ id: track.id, lyricMode, hasLyrics: true, subtitles: subs }, null, 2) + '\n',
    'utf8'
  );

  tracks[idx] = {
    ...track,
    hasLyrics: true,
    lyricMode,
    lyricsSrc: `/assets/lyrics/${track.id}.json`,
  };
  fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');

  return {
    ok: true,
    trackId: track.id,
    lyricMode,
    subtitles: subs,
    track: tracks[idx],
    tracks,
  };
}

async function replaceTrackAudio(trackId, customQuery = '') {
  ensureDirs();
  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const idx = tracks.findIndex((t) => t.id === trackId);
  if (idx < 0) {
    const err = new Error(`Track "${trackId}" tidak ditemukan`);
    err.statusCode = 404;
    throw err;
  }

  const track = tracks[idx];
  const searchBase = String(customQuery || '').trim() || `${track.artist} ${track.title}`;
  const found = findOfficialFullAudioVideoId(customQuery ? '' : track.artist, searchBase);
  if (!found || !found.videoId) {
    throw new Error(`Official Audio tidak ditemukan untuk "${searchBase}"`);
  }

  const dlRes = await downloadAudioAndCover(found.videoId, track.id);
  if (!dlRes.ok) {
    throw new Error(dlRes.reason || 'Gagal mengunduh ulang audio');
  }

  const metrics = analyzeAudioMetrics(dlRes.mp3Path, track.duration || 210);
  tracks[idx] = {
    ...track,
    videoId: found.videoId,
    duration: metrics.durationSec,
    visualEnergy: track.visualEnergy || metrics.visualEnergy,
    audioSrc: `/assets/audio/${track.id}.mp3`,
  };
  fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');

  return {
    ok: true,
    track: tracks[idx],
    tracks,
    upgradedFrom: track.videoId || '',
    newVideoId: found.videoId,
  };
}

async function autoFetchAndApplyLyrics({ trackId, title = '', artist = '', genre = '', duration = 210 } = {}) {
  const candidates = await searchLyricCandidates(
    `${artist} ${title}`.trim(),
    artist,
    title,
    duration,
    genre
  );
  const matched = candidates.filter((c) => {
    if (duration >= 150 && Number(c.duration) > 0 && Number(c.duration) < 130) return false;
    return Number(c.durationDiffSec) <= 35;
  });
  if (!matched.length) {
    return { ok: true, found: false, trackId };
  }
  const applied = await applyFetchedLyricsToTrack(trackId, matched[0], duration);
  return { ...applied, found: true, matchedDuration: matched[0].duration };
}

async function translateTrackLyricsById(trackId, subtitlesOverride = null, trackMeta = {}) {
  ensureDirs();
  if (Array.isArray(subtitlesOverride)) {
    const subs = subtitlesOverride.map((s) => ({ ...s }));
    const added = await detectAndTranslateSubtitles(subs, trackMeta);
    return { ok: true, trackId, addedTranslations: added, subtitles: subs };
  }
  const fullPath = path.join(LYRICS_DIR, `${trackId}.json`);
  if (!fs.existsSync(fullPath)) {
    const err = new Error(`File lirik "${trackId}.json" belum ditemukan`);
    err.statusCode = 404;
    throw err;
  }
  const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const added = await detectAndTranslateSubtitles(data.subtitles || [], trackMeta);
  if (added > 0) {
    fs.writeFileSync(fullPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }
  return { ok: true, trackId, addedTranslations: added, subtitles: data.subtitles || [] };
}

async function setupCuratedMedia({ onProgress = null } = {}) {
  ensureDirs();
  const ytCheck = spawnSync('yt-dlp', ['--version'], { encoding: 'utf8', timeout: 10000 });
  if (ytCheck.status !== 0) {
    const err = new Error('yt-dlp tidak ditemukan di PATH. Pasang yt-dlp & ffmpeg terlebih dahulu untuk mengunduh audio lokal.');
    err.statusCode = 500;
    throw err;
  }

  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  const curated = tracks.filter((t) => t.isOriginal);
  const alreadyReady = [];
  const missing = [];

  for (const t of curated) {
    const mp3Path = path.join(AUDIO_DIR, `${t.id}.mp3`);
    if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size >= 16384) {
      alreadyReady.push(t.id);
    } else {
      missing.push(t);
    }
  }

  const downloaded = [];
  const failed = [];
  const total = missing.length;

  if (total === 0) {
    if (typeof onProgress === 'function') {
      onProgress({
        type: 'progress',
        percent: 100,
        message: `Semua ${alreadyReady.length} lagu kurasi utama sudah memiliki audio lokal.`,
      });
    }
    return { ok: true, downloaded, alreadyReady, failed };
  }

  for (let i = 0; i < total; i++) {
    const track = missing[i];
    const index = i + 1;
    const basePct = Math.round((i / total) * 100);
    if (typeof onProgress === 'function') {
      onProgress({
        type: 'progress',
        index,
        total,
        percent: Math.max(5, basePct),
        trackId: track.id,
        message: `[${index}/${total}] Mencari Official Audio: ${track.artist} - ${track.title}...`,
      });
    }

    const found = findOfficialFullAudioVideoId(track.artist, track.title);
    if (!found || !found.videoId) {
      failed.push({ id: track.id, title: track.title, reason: 'Video sumber tidak ditemukan' });
      continue;
    }

    const mp3Path = path.join(AUDIO_DIR, `${track.id}.mp3`);
    const outTemplate = path.join(AUDIO_DIR, `${track.id}.%(ext)s`);
    const dlRes = spawnSync(
      'yt-dlp',
      [
        '--ignore-errors',
        '--no-abort-on-error',
        '--no-playlist',
        '--no-warnings',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '192K',
        '-o', outTemplate,
        `https://www.youtube.com/watch?v=${found.videoId}`,
      ],
      { encoding: 'utf8', timeout: 180000 }
    );

    if (dlRes.status === 0 && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size >= 16384) {
      downloaded.push({ id: track.id, title: track.title, videoId: found.videoId });
      if (typeof onProgress === 'function') {
        onProgress({
          type: 'progress',
          index,
          total,
          percent: Math.min(99, Math.round((index / total) * 100)),
          trackId: track.id,
          message: `[${index}/${total}] Selesai: ${track.title}`,
        });
      }
    } else {
      try { if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path); } catch {}
      failed.push({ id: track.id, title: track.title, reason: 'Unduhan gagal atau diblokir' });
    }
  }

  if (typeof onProgress === 'function') {
    onProgress({
      type: 'progress',
      index: total,
      total,
      percent: 100,
      message: `Selesai! ${downloaded.length} audio kurasi diunduh${failed.length ? ` (${failed.length} gagal)` : ''}.`,
    });
  }

  return { ok: true, downloaded, alreadyReady, failed };
}

module.exports = {
  DEFAULT_PLAYLIST_URL,
  cleanVideoTitleAndArtist,
  sanitizeLyricSearchTerm,
  parsePlainLyricsToSubtitles,
  isDuplicateTrack,
  slugify,
  extractPlaylistId,
  extractSpotifyPlaylistId,
  inspectSpotifyPlaylist,
  normalizePlaylistUrl,
  loadPlaylistCatalog,
  importSelectedTracks,
  deleteInstalledTrack,
  lookupTrackMetadataApi,
  fetchOfficialAlbumCover,
  repairAllTrackCovers,
  enrichInstalledTracks,
  enrichTrackLyricsTranslations,
  detectAndTranslateSubtitles,
  translateTrackLyricsById,
  searchLyricCandidates,
  applyFetchedLyricsToTrack,
  autoFetchAndApplyLyrics,
  replaceTrackAudio,
  setupCuratedMedia,
};
