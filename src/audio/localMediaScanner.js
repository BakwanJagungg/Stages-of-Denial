/**
 * localMediaScanner.js - Local Music Folder Scanner, ID3v2 Tag/APIC Reader & Online Cover Hydration
 */

import { HAS_LOCAL_API } from '../env.js';
import { generateDynamicTrackPalette } from '../visuals/canvasVisualizer.js';
import { createInitialCoverDataUrl } from '../ui/jukeboxModal.js';
import { parseLrcText } from '../lyrics/karaokeEngine.js';

export function isAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(file.name || '');
}

export function isLrcFile(file) {
  if (!file) return false;
  return /\.lrc$/i.test(file.name || '') || file.type === 'text/plain';
}

export function parseArtistTitleFromFilename(filename) {
  const stem = String(filename || 'Audio Lokal')
    .replace(/\.[^.]+$/, '')
    .replace(/^\d{1,3}\s*[-.)_]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

  const sepMatch = stem.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (sepMatch && sepMatch[1].trim() && sepMatch[2].trim()) {
    return {
      artist: sepMatch[1].trim(),
      title: sepMatch[2].trim(),
    };
  }
  return {
    artist: 'Local File',
    title: stem || 'Audio Lokal',
  };
}

function readSynchsafeInt(bytes, offset) {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  );
}

function decodeId3Text(bytes, encodingByte) {
  if (!bytes || bytes.length === 0) return '';
  let encoding = 'utf-8';
  if (encodingByte === 0) encoding = 'latin1';
  else if (encodingByte === 1) {
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      encoding = 'utf-16be';
      bytes = bytes.subarray(2);
    } else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      encoding = 'utf-16le';
      bytes = bytes.subarray(2);
    } else {
      encoding = 'utf-16le';
    }
  } else if (encodingByte === 2) {
    encoding = 'utf-16be';
  }
  try {
    return new TextDecoder(encoding).decode(bytes).replace(/\u0000+/g, '').trim();
  } catch {
    return new TextDecoder('latin1').decode(bytes).replace(/\u0000+/g, '').trim();
  }
}

function parseApicFrame(payload) {
  if (!payload || payload.length < 16) return '';
  const enc = payload[0];
  let idx = 1;
  while (idx < payload.length && payload[idx] !== 0) idx += 1;
  let mime = new TextDecoder('latin1').decode(payload.subarray(1, idx)).trim().toLowerCase();
  idx += 1; // skip null terminator after MIME
  if (idx >= payload.length) return '';
  idx += 1; // skip picture type byte

  if (enc === 1 || enc === 2) {
    while (idx + 1 < payload.length && !(payload[idx] === 0 && payload[idx + 1] === 0)) {
      idx += 2;
    }
    idx += 2;
  } else {
    while (idx < payload.length && payload[idx] !== 0) idx += 1;
    idx += 1;
  }

  if (idx >= payload.length) return '';
  const imageBytes = payload.subarray(idx);
  if (imageBytes.length < 128) return '';

  if (!mime || mime === 'jpg') mime = 'image/jpeg';
  else if (mime === 'png') mime = 'image/png';
  else if (!mime.startsWith('image/')) {
    mime = imageBytes[0] === 0x89 && imageBytes[1] === 0x50 ? 'image/png' : 'image/jpeg';
  }

  const blob = new Blob([imageBytes], { type: mime });
  return URL.createObjectURL(blob);
}

/**
 * Safely parse ID3v2.3 / ID3v2.4 metadata (`TIT2`, `TPE1`, `TCON`, `APIC`) from local audio files.
 */
export async function parseId3v2Metadata(file) {
  const result = { title: '', artist: '', genre: '', coverUrl: '' };
  if (!file || typeof file.slice !== 'function') return result;

  try {
    const headBuf = await file.slice(0, 524288).arrayBuffer();
    const bytes = new Uint8Array(headBuf);
    if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return result;
    }

    const majorVer = bytes[3];
    if (majorVer < 3 || majorVer > 4) return result;

    const flags = bytes[5];
    const totalTagSize = readSynchsafeInt(bytes, 6);
    let offset = 10;

    // Skip extended header if present
    if (flags & 0x40 && offset + 4 <= bytes.length) {
      const extSize = majorVer === 4 ? readSynchsafeInt(bytes, offset) : readUint32BE(bytes, offset) + 4;
      offset += Math.max(4, extSize);
    }

    const maxEnd = Math.min(bytes.length, 10 + totalTagSize);
    while (offset + 10 <= maxEnd) {
      if (bytes[offset] === 0) break;
      const frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize =
        majorVer === 4 ? readSynchsafeInt(bytes, offset + 4) : readUint32BE(bytes, offset + 4);
      if (frameSize <= 0 || offset + 10 + frameSize > maxEnd) break;

      const payload = bytes.subarray(offset + 10, offset + 10 + frameSize);
      if (frameId === 'TIT2' && !result.title) {
        result.title = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === 'TPE1' && !result.artist) {
        result.artist = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === 'TCON' && !result.genre) {
        result.genre = decodeId3Text(payload.subarray(1), payload[0]).replace(/^\(\d+\)\s*/, '').trim();
      } else if (frameId === 'APIC' && !result.coverUrl) {
        result.coverUrl = parseApicFrame(payload);
      }

      offset += 10 + frameSize;
    }
  } catch {
    return result;
  }

  return result;
}

function readAllDirectoryEntries(dirReader) {
  return new Promise((resolve) => {
    const entries = [];
    const step = () => {
      dirReader.readEntries(
        (batch) => {
          if (!batch || batch.length === 0) {
            resolve(entries);
            return;
          }
          entries.push(...batch);
          step();
        },
        () => resolve(entries)
      );
    };
    step();
  });
}

async function collectFilesFromEntry(entry) {
  if (!entry) return [];
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file(
        (file) => resolve([file]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const childEntries = await readAllDirectoryEntries(entry.createReader());
    const nested = await Promise.all(childEntries.map(collectFilesFromEntry));
    return nested.flat();
  }
  return [];
}

/**
 * Recursively extract files (including folders) from a DragEvent `dataTransfer`.
 */
export async function extractFilesFromDataTransfer(dataTransfer) {
  const items = Array.from(dataTransfer?.items || []);
  const entries = items
    .map((it) => (typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null))
    .filter(Boolean);

  if (entries.length > 0 && entries.some((e) => e.isDirectory)) {
    const collected = await Promise.all(entries.map(collectFilesFromEntry));
    return collected.flat();
  }

  return Array.from(dataTransfer?.files || []);
}

/**
 * Non-blocking official 600x600 square cover lookup for local tracks without embedded APIC cover.
 */
export async function fetchOnlineCoverForLocalTrack(artist, title) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = !artist || /^(local file|custom studio|unknown)$/i.test(artist) ? '' : String(artist).trim();
  const term = `${cleanArtist} ${cleanTitle}`.replace(/\s+/g, ' ').trim();
  if (term.length < 2) return null;

  if (HAS_LOCAL_API) {
    try {
      const res = await fetch('/api/fetch-track-cover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artist: cleanArtist, title: cleanTitle }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.artworkUrl) return data;
      }
    } catch {}
  }

  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=3&country=id`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data?.results) ? data.results[0] : null;
    if (!first?.artworkUrl100) return null;
    return {
      artworkUrl: String(first.artworkUrl100).replace(/\/\d+x\d+bb\.(jpg|png)/i, '/600x600bb.$1'),
      genre: first.primaryGenreName || null,
      artist: first.artistName || null,
      title: first.trackName || null,
    };
  } catch {
    return null;
  }
}

/**
 * Scan selected or dropped files/folders into structured track items + attach matching `.lrc` lyrics.
 */
export async function scanLocalAudioFiles(
  fileList,
  { defaultArtist = 'Local File', onTrackCoverHydrated = null } = {}
) {
  const allFiles = Array.from(fileList || []);
  const audioFiles = allFiles
    .filter(isAudioFile)
    .sort((a, b) =>
      String(a.webkitRelativePath || a.name).localeCompare(String(b.webkitRelativePath || b.name), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  const lrcFiles = allFiles.filter(isLrcFile);
  const lrcByStem = new Map();

  for (const lrc of lrcFiles) {
    const stem = lrc.name.replace(/\.[^.]+$/, '').trim().toLowerCase();
    if (stem && !lrcByStem.has(stem)) lrcByStem.set(stem, lrc);
  }

  const parsedLrcOnly = [];
  if (audioFiles.length === 0 && lrcFiles.length > 0) {
    const rawLrc = await lrcFiles[0].text();
    parsedLrcOnly.push(parseLrcText(rawLrc, lrcFiles[0].name.replace(/\.[^.]+$/, '')));
    return { items: [], standaloneLrc: parsedLrcOnly[0] };
  }

  const items = [];
  const needOnlineCover = [];
  const nowBase = Date.now();

  for (let i = 0; i < audioFiles.length; i++) {
    const file = audioFiles[i];
    const id3 = await parseId3v2Metadata(file);
    const fromName = parseArtistTitleFromFilename(file.name);
    const title = id3.title || fromName.title;
    const artist = id3.artist || (fromName.artist !== 'Local File' ? fromName.artist : defaultArtist);
    const dyn = generateDynamicTrackPalette(title);

    const stem = file.name.replace(/\.[^.]+$/, '').trim().toLowerCase();
    const matchedLrcFile = lrcByStem.get(stem) || (audioFiles.length === 1 ? lrcFiles[0] : null);
    let parsedLrc = null;
    if (matchedLrcFile) {
      const rawLrc = await matchedLrcFile.text();
      parsedLrc = parseLrcText(rawLrc, title);
    }

    const fallbackCover = createInitialCoverDataUrl(title, dyn.accentPrimary, dyn.accentSecondary);
    const track = {
      id: `local-${nowBase}-${i}`,
      title,
      artist,
      year: 'Lokal',
      genre: id3.genre || (parsedLrc ? 'MP3 + LRC' : 'User Audio'),
      coverSrc: id3.coverUrl || fallbackCover,
      ...dyn,
      bgColor: '#0B0C10',
      videoSrc: '',
      ...(parsedLrc ? { subtitles: parsedLrc.subtitles, acts: parsedLrc.acts, hasLyrics: true } : {}),
      lyricMode: parsedLrc ? 'synced' : 'instrumental',
      description: `Berkas audio lokal: ${file.name}`,
      _localFile: file,
    };

    items.push({ track, file });
    if (!id3.coverUrl) needOnlineCover.push(track);
  }

  if (typeof onTrackCoverHydrated === 'function' && needOnlineCover.length > 0) {
    Promise.allSettled(
      needOnlineCover.slice(0, 20).map(async (track) => {
        const meta = await fetchOnlineCoverForLocalTrack(track.artist, track.title);
        if (meta?.artworkUrl) {
          onTrackCoverHydrated(track.id, meta);
        }
      })
    );
  }

  return { items, standaloneLrc: null };
}
