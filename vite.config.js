import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const IMPORTER_PATH = path.join(ROOT, 'scripts', 'import_ytm_playlist.cjs');

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function ytmPlaylistImporterPlugin() {
  return {
    name: 'ytm-playlist-importer-api',
    configureServer(server) {
      // GET /api/tracks & DELETE /api/tracks/:id
      server.middlewares.use('/api/tracks', (req, res, next) => {
        const subPath = (req.url || '/').split('?')[0].replace(/^\/+/, '');
        if (req.method === 'GET' && !subPath) {
          try {
            const tracksPath = path.join(ROOT, 'config', 'tracks.json');
            const data = JSON.parse(fs.readFileSync(tracksPath, 'utf8'));
            return sendJson(res, 200, data);
          } catch (err) {
            return sendJson(res, 500, { ok: false, error: err.message });
          }
        }

        if (req.method === 'DELETE' && subPath) {
          try {
            const trackId = decodeURIComponent(subPath);
            const { deleteInstalledTrack } = require(IMPORTER_PATH);
            const result = deleteInstalledTrack(trackId);
            return sendJson(res, 200, result);
          } catch (err) {
            const status = err.statusCode || 500;
            return sendJson(res, status, { ok: false, error: err.message });
          }
        }

        return next();
      });

      // GET /api/media-status — Report which local MP3 files exist on disk
      server.middlewares.use('/api/media-status', (req, res, next) => {
        if (req.method !== 'GET') return next();
        try {
          const tracksPath = path.join(ROOT, 'config', 'tracks.json');
          const tracks = JSON.parse(fs.readFileSync(tracksPath, 'utf8'));
          const audioDir = path.join(ROOT, 'public', 'assets', 'audio');
          const availableAudioIds = [];
          let curatedTotal = 0;
          let curatedReady = 0;

          for (const t of tracks) {
            if (t.isOriginal) curatedTotal += 1;
            const mp3Path = path.join(audioDir, `${t.id}.mp3`);
            const ready = fs.existsSync(mp3Path) && fs.statSync(mp3Path).size >= 16384;
            if (ready) {
              availableAudioIds.push(t.id);
              if (t.isOriginal) curatedReady += 1;
            }
          }

          return sendJson(res, 200, {
            ok: true,
            localServer: true,
            availableAudioIds,
            curatedTotal,
            curatedReady,
          });
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: err.message });
        }
      });

      // GET /api/playlist-catalog
      server.middlewares.use('/api/playlist-catalog', (req, res, next) => {
        if (req.method !== 'GET') return next();
        try {
          const catalogPath = path.join(ROOT, 'config', 'playlist_catalog.json');
          if (!fs.existsSync(catalogPath)) return sendJson(res, 404, { items: [] });
          const data = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
          return sendJson(res, 200, data);
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: err.message });
        }
      });

      // POST /api/load-playlist & /api/preview-ytm-playlist — Load any public YouTube / YTM playlist
      const handleLoadPlaylist = async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const { DEFAULT_PLAYLIST_URL, loadPlaylistCatalog } = require(IMPORTER_PATH);
          const rawInput = body?.playlistUrl !== undefined ? body.playlistUrl : body?.url;
          const targetUrl = String(rawInput || '').trim() || DEFAULT_PLAYLIST_URL;
          const catalog = await loadPlaylistCatalog(targetUrl);
          return sendJson(res, 200, { ok: true, ...catalog });
        } catch (err) {
          const status = err.message?.includes('tidak valid') ? 400 : 500;
          return sendJson(res, status, { ok: false, error: err.message });
        }
      };
      server.middlewares.use('/api/load-playlist', handleLoadPlaylist);
      server.middlewares.use('/api/preview-ytm-playlist', handleLoadPlaylist);

      // POST /api/import-selected-tracks (Supports NDJSON progress streaming + standard JSON)
      server.middlewares.use('/api/import-selected-tracks', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const videoIds = Array.isArray(body?.videoIds) ? body.videoIds : [];
          if (!videoIds.length) {
            return sendJson(res, 400, { ok: false, error: 'videoIds must be a non-empty array' });
          }

          const wantsStream =
            String(req.headers.accept || '').includes('application/x-ndjson') ||
            String(req.url || '').includes('stream=1');

          const { importSelectedTracks } = require(IMPORTER_PATH);

          if (!wantsStream) {
            const result = await importSelectedTracks({
              videoIds,
              audioOnly: Boolean(body?.audioOnly),
            });
            return sendJson(res, 200, {
              ok: true,
              importedTracks: result.importedTracks,
              skipped: result.skipped,
              tracks: result.tracks,
              catalog: result.catalog,
            });
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');

          const writeNdjson = (eventObj) => {
            if (!res.writableEnded) {
              res.write(`${JSON.stringify(eventObj)}\n`);
            }
          };

          const result = await importSelectedTracks({
            videoIds,
            audioOnly: Boolean(body?.audioOnly),
            onProgress: writeNdjson,
          });

          writeNdjson({
            type: 'done',
            ok: true,
            importedTracks: result.importedTracks,
            skipped: result.skipped,
            tracks: result.tracks,
            catalog: result.catalog,
          });
          res.end();
        } catch (err) {
          if (!res.headersSent) {
            return sendJson(res, 500, { ok: false, error: err.message });
          }
          res.end(`${JSON.stringify({ type: 'error', ok: false, error: err.message })}\n`);
        }
      });

      // POST /api/fetch-lyrics & /api/auto-fetch-lyrics — Search LRCLIB candidates, auto-resolve, or apply
      const handleFetchLyrics = async (req, res, next, forceAuto = false) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const {
            searchLyricCandidates,
            applyFetchedLyricsToTrack,
            autoFetchAndApplyLyrics,
          } = require(IMPORTER_PATH);
          if (forceAuto || body?.autoApply) {
            const result = await autoFetchAndApplyLyrics({
              trackId: String(body?.trackId || '').trim(),
              title: String(body?.title || ''),
              artist: String(body?.artist || ''),
              genre: String(body?.genre || ''),
              duration: Number(body?.duration) || 210,
            });
            return sendJson(res, 200, result);
          }
          if (body?.action === 'apply') {
            const result = await applyFetchedLyricsToTrack(
              String(body?.trackId || '').trim(),
              body?.candidate,
              Number(body?.duration) || 0
            );
            return sendJson(res, 200, result);
          }
          const candidates = await searchLyricCandidates(
            String(body?.query || ''),
            String(body?.artist || ''),
            String(body?.title || ''),
            Number(body?.duration) || 210,
            String(body?.genre || '')
          );
          return sendJson(res, 200, { ok: true, candidates });
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
        }
      };
      server.middlewares.use('/api/fetch-lyrics', (req, res, next) => handleFetchLyrics(req, res, next, false));
      server.middlewares.use('/api/auto-fetch-lyrics', (req, res, next) => handleFetchLyrics(req, res, next, true));

      // POST /api/setup-curated-media — Download missing MP3 audio for 14 curated tracks (NDJSON or JSON)
      server.middlewares.use('/api/setup-curated-media', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const wantsStream =
            String(req.headers.accept || '').includes('application/x-ndjson') ||
            String(req.url || '').includes('stream=1');
          const { setupCuratedMedia } = require(IMPORTER_PATH);

          if (!wantsStream) {
            const result = await setupCuratedMedia();
            return sendJson(res, 200, result);
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');

          const writeNdjson = (evt) => {
            if (!res.writableEnded) res.write(`${JSON.stringify(evt)}\n`);
          };

          const result = await setupCuratedMedia({ onProgress: writeNdjson });
          writeNdjson({ type: 'done', ...result });
          res.end();
        } catch (err) {
          if (!res.headersSent) {
            return sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
          }
          res.end(`${JSON.stringify({ type: 'error', ok: false, error: err.message })}\n`);
        }
      });

      // POST /api/translate-lyrics — Detect foreign or Indonesian regional lyrics & translate to ID
      server.middlewares.use('/api/translate-lyrics', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const { translateTrackLyricsById } = require(IMPORTER_PATH);
          const result = await translateTrackLyricsById(
            String(body?.trackId || '').trim(),
            Array.isArray(body?.subtitles) ? body.subtitles : null,
            body?.trackMeta || {}
          );
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
        }
      });

      // POST /api/fetch-track-cover — Resolve official square album artwork URL for local tracks
      server.middlewares.use('/api/fetch-track-cover', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const artist = String(body?.artist || '').trim();
          const title = String(body?.title || '').trim();
          if (!title && !artist) {
            return sendJson(res, 400, { ok: false, error: 'title or artist is required' });
          }
          const { fetchOfficialAlbumCover } = require(IMPORTER_PATH);
          const result = await fetchOfficialAlbumCover(artist, title, '');
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: err.message });
        }
      });

      // POST /api/replace-track-audio — Re-fetch Official Full Audio MP3 for an existing track
      server.middlewares.use('/api/replace-track-audio', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const { replaceTrackAudio } = require(IMPORTER_PATH);
          const result = await replaceTrackAudio(
            String(body?.trackId || '').trim(),
            String(body?.query || '')
          );
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
        }
      });
    },
  };
}

const MIME_MAP = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.lrc': 'text/plain; charset=utf-8',
};

function liveAssetDiskStreamingPlugin() {
  return {
    name: 'live-asset-disk-streaming',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url || '';
        const pathname = rawUrl.split('?')[0];

        // Intercept /assets/audio, /assets/covers, /assets/video, /assets/lyrics
        if (!/^\/assets\/(audio|covers|video|lyrics)\//i.test(pathname)) {
          return next();
        }

        const decodedPath = decodeURIComponent(pathname.replace(/^\/+/, ''));
        // Try public/assets/... then assets/...
        const candidatePaths = [
          path.join(ROOT, 'public', decodedPath),
          path.join(ROOT, decodedPath),
        ];

        let targetFile = null;
        for (const p of candidatePaths) {
          if (fs.existsSync(p)) {
            try {
              const st = fs.statSync(p);
              if (st.isFile()) {
                targetFile = { path: p, stat: st };
                break;
              }
            } catch {}
          }
        }

        if (!targetFile) {
          return next();
        }

        const ext = path.extname(targetFile.path).toLowerCase();
        const mimeType = MIME_MAP[ext] || 'application/octet-stream';
        const total = targetFile.stat.size;
        const range = req.headers.range;

        // Support HTTP Range (206 Partial Content) for immediate audio/video seeking
        if (range && (/audio|video/i.test(mimeType) || ext === '.mp3' || ext === '.mp4')) {
          const parts = range.replace(/bytes=/, '').split('-');
          const start = parseInt(parts[0], 10) || 0;
          const end = parts[1] ? parseInt(parts[1], 10) : total - 1;

          if (start >= total || end >= total) {
            res.writeHead(416, { 'Content-Range': `bytes */${total}` });
            return res.end();
          }

          const chunksize = end - start + 1;
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunksize,
            'Content-Type': mimeType,
            'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
            Pragma: 'no-cache',
            Expires: '0',
          });

          const stream = fs.createReadStream(targetFile.path, { start, end });
          stream.pipe(res);
          return;
        }

        // Full content response (200 OK) with live disk stream & no-cache headers
        res.writeHead(200, {
          'Content-Length': total,
          'Content-Type': mimeType,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          Pragma: 'no-cache',
          Expires: '0',
        });

        const stream = fs.createReadStream(targetFile.path);
        stream.pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: './',
  root: './',
  plugins: [ytmPlaylistImporterPlugin(), liveAssetDiskStreamingPlugin()],
  esbuild: {
    legalComments: 'none',
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: true,
  },
  server: {
    port: 5173,
    open: true,
    cors: true,
    watch: {
      ignored: ['**/config/**', '**/public/assets/**'],
    },
  },
});
