import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const IMPORTER_PATH = path.join(ROOT, 'scripts', 'import_ytm_playlist.cjs');

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

// Only local pages may call /api/*. Requests without Origin (curl, CLI) are allowed.
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function apiOriginGuardPlugin() {
  return {
    name: 'api-origin-guard',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        const { origin } = req.headers;
        if (!origin || LOCAL_ORIGIN.test(origin)) return next();
        return sendJson(res, 403, { error: 'Forbidden origin' });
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

        // Block encoded "../" from escaping the asset folders
        const assetRoots = [path.join(ROOT, 'public', 'assets'), path.join(ROOT, 'assets')];

        let targetFile = null;
        for (const p of candidatePaths) {
          if (assetRoots.some((r) => p.startsWith(r + path.sep)) && fs.existsSync(p)) {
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
  define: {
    __HAS_IMPORTER__: JSON.stringify(fs.existsSync(IMPORTER_PATH)),
  },
  plugins: [apiOriginGuardPlugin(), liveAssetDiskStreamingPlugin()],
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
    host: '127.0.0.1',
    open: true,
    watch: {
      ignored: ['**/config/**', '**/public/assets/**'],
    },
  },
});
