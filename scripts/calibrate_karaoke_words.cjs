/**
 * calibrate_karaoke_words.cjs — v3.0 Acoustic Envelope Word-Timing & Eye-Comfort Palette Calibrator
 *
 * Extracts 50ms (0.05s) 300Hz–3400Hz vocal formant RMS envelopes from every local MP3 in public/assets/audio/,
 * distributes word durations (words: [{ t, d, w, h? }]) inside each subtitle line using integrated vocal energy
 * so breath pauses and trailing instrumental tails never rush word highlights, and applies the v3.0
 * Eye-Comfort Cinema palette across config/tracks.json and config/timeline.json.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TRACKS_PATH = path.join(ROOT, 'config', 'tracks.json');
const TIMELINE_PATH = path.join(ROOT, 'config', 'timeline.json');
const AUDIO_DIR = path.join(ROOT, 'public', 'assets', 'audio');
const LYRICS_DIR = path.join(ROOT, 'public', 'assets', 'lyrics');

const SAMPLE_RATE = 16000;
const BIN_SEC = 0.05; // 50ms temporal resolution
const SAMPLES_PER_BIN = Math.round(SAMPLE_RATE * BIN_SEC); // 800 samples
const VOCAL_SUSTAIN_SILENCE_DB = -42.0; // Threshold below which vocal sustain has naturally faded

// Adaptive mid-screen wave dynamics per song character ("calm" | "groovy" | "intense")
const TRACK_VISUAL_ENERGY = {
  penyangkalan: 'intense',
  sadrah: 'intense',
  tarot: 'intense',
  duka: 'intense',
  cincin: 'groovy',
  'everything-u-are': 'groovy',
  bersamamu: 'groovy',
  'bunga-maaf': 'groovy',
  lantas: 'groovy',
  l: 'calm',
  'terima-kasih': 'calm',
  'tuk-singgah': 'calm',
  'resah-jadi-luka': 'calm',
  starla: 'calm',
};

// v3.0 Eye-Comfort Cinema Palette (~15-20% desaturated jewel/pastel tones on #0B0C10 Deep Charcoal Velvet)
const EYE_COMFORT_PALETTES = {
  penyangkalan:     { accentPrimary: '#D65A70', accentSecondary: '#D98A5C', accentCold: '#68B2D6', bgColor: '#0B0C10' },
  sadrah:           { accentPrimary: '#8E97DC', accentSecondary: '#B68ED9', accentCold: '#68B2D6', bgColor: '#0B0C10' },
  tarot:            { accentPrimary: '#D99F4C', accentSecondary: '#CF6D68', accentCold: '#7B8A9E', bgColor: '#0B0C10' },
  'everything-u-are': { accentPrimary: '#52ADBE', accentSecondary: '#6794D4', accentCold: '#8E97DC', bgColor: '#0B0C10' },
  cincin:           { accentPrimary: '#D46E9D', accentSecondary: '#A378CC', accentCold: '#68B2D6', bgColor: '#0B0C10' },
  'tuk-singgah':    { accentPrimary: '#D88855', accentSecondary: '#CCB054', accentCold: '#92B85C', bgColor: '#0B0C10' },
  'resah-jadi-luka': { accentPrimary: '#55AB8A', accentSecondary: '#52ADBE', accentCold: '#7B8A9E', bgColor: '#0B0C10' },
  starla:           { accentPrimary: '#68B2D6', accentSecondary: '#8E97DC', accentCold: '#52ADBE', bgColor: '#0B0C10' },
  duka:             { accentPrimary: '#CF6D68', accentSecondary: '#D88855', accentCold: '#7B8A9E', bgColor: '#0B0C10' },
  l:                { accentPrimary: '#7B8A9E', accentSecondary: '#9CA8B8', accentCold: '#68B2D6', bgColor: '#0B0C10' },
  'terima-kasih':   { accentPrimary: '#C48547', accentSecondary: '#ABA6A2', accentCold: '#D99F4C', bgColor: '#0B0C10' },
  bersamamu:        { accentPrimary: '#D86C7E', accentSecondary: '#DD8595', accentCold: '#B68ED9', bgColor: '#0B0C10' },
  lantas:           { accentPrimary: '#5AA4CC', accentSecondary: '#7D87D4', accentCold: '#68B2D6', bgColor: '#0B0C10' },
  'bunga-maaf':     { accentPrimary: '#CCB054', accentSecondary: '#92B85C', accentCold: '#D98A5C', bgColor: '#0B0C10' },
};

const ACT_GLOW_MAP = {
  '#64748b': '#7B8A9E',
  '#6366f1': '#8E97DC',
  '#e11d48': '#D65A70',
  '#38bdf8': '#68B2D6',
  '#818cf8': '#8E97DC',
  '#c084fc': '#B68ED9',
  '#f59e0b': '#D99F4C',
  '#ef4444': '#CF6D68',
  '#06b6d4': '#52ADBE',
  '#3b82f6': '#6794D4',
  '#ec4899': '#D46E9D',
  '#a855f7': '#A378CC',
  '#f97316': '#D88855',
  '#eab308': '#CCB054',
  '#10b981': '#55AB8A',
  '#d97706': '#C48547',
  '#a8a29e': '#ABA6A2',
  '#f43f5e': '#D86C7E',
  '#fb7185': '#DD8595',
  '#0ea5e9': '#5AA4CC',
  '#84cc16': '#92B85C',
};

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

/**
 * Mirrors tokenizeSubtitleHtml() in js/scrolly.js so word indices align 1:1 with DOM .k-word tokens.
 */
function tokenizeSubtitleHtml(html) {
  if (!html) return [];
  const tokens = [];
  const tagRe = /(<\/?[^>]+>)/g;
  const parts = String(html).split(tagRe);
  let highlightDepth = 0;

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('<')) {
      const lower = part.toLowerCase();
      if (lower.startsWith('</')) {
        if (highlightDepth > 0 && /^<\/(span|em|strong|b)\b/.test(lower)) {
          highlightDepth--;
        }
      } else if (
        lower.includes('kinetic-highlight') ||
        /^<(em|strong|b)\b/.test(lower) ||
        highlightDepth > 0
      ) {
        if (/^<(span|em|strong|b)\b/.test(lower) && !lower.endsWith('/>')) {
          highlightDepth++;
        }
      }
      continue;
    }

    const decoded = decodeHtmlEntities(part).trim();
    if (!decoded) continue;
    const words = decoded.split(/\s+/).filter(Boolean);
    for (const w of words) {
      tokens.push({ w, h: highlightDepth > 0 });
    }
  }
  return tokens;
}

function countSyllables(word) {
  const cleaned = word.toLowerCase().replace(/[^a-z\u00C0-\u024F]/g, '');
  if (!cleaned) return 1;
  const groups = cleaned.match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

/**
 * Extract 50ms 300Hz–3400Hz RMS dB array via ffmpeg mono float32 pipe
 */
function extract50msVocalEnvelopeDb(mp3Path) {
  const buf = execFileSync(
    'ffmpeg',
    [
      '-v', 'error',
      '-i', mp3Path,
      '-vn',
      '-ac', '1',
      '-ar', String(SAMPLE_RATE),
      '-af', 'highpass=f=300,lowpass=f=3400',
      '-f', 'f32le',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024 }
  );

  const floatCount = Math.floor(buf.byteLength / 4);
  const samples = new Float32Array(buf.buffer, buf.byteOffset, floatCount);
  const binCount = Math.ceil(floatCount / SAMPLES_PER_BIN);
  const dbBins = new Float32Array(binCount);

  for (let b = 0; b < binCount; b++) {
    const startIdx = b * SAMPLES_PER_BIN;
    const endIdx = Math.min(floatCount, startIdx + SAMPLES_PER_BIN);
    let sumSq = 0;
    const n = endIdx - startIdx;
    for (let i = startIdx; i < endIdx; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = n > 0 ? Math.sqrt(sumSq / n) : 1e-6;
    dbBins[b] = 20 * Math.log10(Math.max(1e-6, rms));
  }

  return dbBins;
}

function percentile(sortedArr, p) {
  if (!sortedArr.length) return -60;
  const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.floor((sortedArr.length - 1) * p)));
  return sortedArr[idx];
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Distribute words over [sub.start, sub.end] proportionally to 50ms vocal energy integral.
 * Extends phrase tail naturally up to the breath pause where vocal formant RMS drops below -42dB.
 */
function calibrateLineWords(sub, nextSubStart, dbBins) {
  const tokens = tokenizeSubtitleHtml(sub.text);
  if (!tokens.length) return null;

  const start = Number(sub.start);
  let end = Number(sub.end);

  // Follow sustained ending notes past nominal sub.end while 300-3400Hz RMS remains >= -42dB
  const maxSafeEnd = Number.isFinite(nextSubStart)
    ? Math.min(end + 1.25, nextSubStart - 0.12)
    : end + 1.25;
  if (maxSafeEnd > end + BIN_SEC) {
    let probeBin = Math.floor(end / BIN_SEC);
    const maxBin = Math.min(dbBins.length - 1, Math.floor(maxSafeEnd / BIN_SEC));
    let extendedEnd = end;
    while (probeBin <= maxBin && dbBins[probeBin] >= VOCAL_SUSTAIN_SILENCE_DB) {
      extendedEnd = Math.min(maxSafeEnd, (probeBin + 1) * BIN_SEC);
      probeBin++;
    }
    if (extendedEnd > end + 0.04) {
      end = round2(extendedEnd);
      sub.end = end;
    }
  }

  const totalDur = Math.max(0.25, end - start);

  // Intrinsic linguistic weight per word
  const linguisticWeights = tokens.map((tok, idx) => {
    let w = 0.72 + countSyllables(tok.w) * 0.44;
    if (/[,;:.!?…]$/.test(tok.w)) w += 0.24;
    if (tok.h) w += 0.28;
    if (idx === tokens.length - 1) w += 0.70; // expanded sustain allowance for phrase-end vocal hold
    return w;
  });
  const totalLing = linguisticWeights.reduce((a, b) => a + b, 0) || tokens.length;

  // Sample 50ms RMS bins inside [start, end]
  const startBin = Math.max(0, Math.floor(start / BIN_SEC));
  const endBin = Math.min(dbBins.length - 1, Math.max(startBin, Math.floor((end - 0.001) / BIN_SEC)));

  const segDb = [];
  for (let b = startBin; b <= endBin; b++) segDb.push(dbBins[b]);
  const sortedDb = [...segDb].sort((a, b) => a - b);
  const floorDb = percentile(sortedDb, 0.15);
  const peakDb = Math.max(floorDb + 8, percentile(sortedDb, 0.90));
  const spanDb = Math.max(8, peakDb - floorDb);

  // Build sub-bin time-vs-energy cumulative curve strictly over [start, end]
  const samplesT = [start];
  const cumEnergy = [0];
  let runningE = 0;

  for (let b = startBin; b <= endBin; b++) {
    const bStart = Math.max(start, b * BIN_SEC);
    const bEnd = Math.min(end, (b + 1) * BIN_SEC);
    const dt = bEnd - bStart;
    if (dt <= 0) continue;

    const db = dbBins[b];
    const act = Math.min(1, Math.max(0, (db - floorDb) / spanDb));
    // Breath pause / trailing tail (<0.14 normalized): hold smoothly (low trickle 0.08)
    // Active vocal (>0.14): full perceptual weight so singing flows naturally
    const rate = act < 0.14 ? 0.08 : 0.25 + 1.15 * Math.pow(act, 0.85);
    runningE += rate * dt;
    samplesT.push(bEnd);
    cumEnergy.push(runningE);
  }

  // Fallback if line falls outside audio duration
  if (runningE <= 1e-4) {
    let cursor = start;
    return tokens.map((tok, i) => {
      const share = (linguisticWeights[i] / totalLing) * totalDur;
      const t = round2(cursor);
      const isLast = i === tokens.length - 1;
      const wEnd = isLast ? end : round2(Math.min(end, cursor + share));
      cursor = wEnd;
      const entry = { t, d: round2(Math.max(0.08, wEnd - t)), w: tok.w };
      if (tok.h) entry.h = true;
      return entry;
    });
  }

  // Map cumulative linguistic shares against cumulative vocal energy integral
  const boundaries = [start];
  let lingAccum = 0;
  let k = 0;

  for (let i = 0; i < tokens.length - 1; i++) {
    lingAccum += linguisticWeights[i];
    const targetE = (lingAccum / totalLing) * runningE;

    while (k < cumEnergy.length - 2 && cumEnergy[k + 1] < targetE) {
      k++;
    }
    const e0 = cumEnergy[k];
    const e1 = cumEnergy[k + 1];
    const t0 = samplesT[k];
    const t1 = samplesT[k + 1];
    const frac = e1 > e0 ? (targetE - e0) / (e1 - e0) : 0;
    let tCross = t0 + frac * (t1 - t0);

    // Enforce minimum 0.08s per word & leave >= 0.08s per remaining word
    const minNext = boundaries[boundaries.length - 1] + 0.08;
    const maxNext = end - (tokens.length - 1 - i) * 0.08;
    tCross = Math.max(minNext, Math.min(maxNext, tCross));
    boundaries.push(round2(tCross));
  }
  boundaries.push(round2(end));

  const words = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = boundaries[i];
    const d = round2(Math.max(0.08, boundaries[i + 1] - t));
    const entry = { t, d, w: tokens[i].w };
    if (tokens[i].h) entry.h = true;
    words.push(entry);
  }
  return words;
}

function calibrateTrackSubtitles(track, mp3Path, subsInput = null) {
  track.visualEnergy = TRACK_VISUAL_ENERGY[track.id] || track.visualEnergy || 'calm';
  const palette = EYE_COMFORT_PALETTES[track.id];
  if (palette) {
    track.accentPrimary = palette.accentPrimary;
    track.accentSecondary = palette.accentSecondary;
    track.accentCold = palette.accentCold;
    track.bgColor = palette.bgColor;
  }
  if (Array.isArray(track.acts)) {
    for (const act of track.acts) {
      if (act.glowColor && ACT_GLOW_MAP[act.glowColor.toLowerCase()]) {
        act.glowColor = ACT_GLOW_MAP[act.glowColor.toLowerCase()];
      }
    }
  }

  const dbBins = extract50msVocalEnvelopeDb(mp3Path);
  let trackLines = 0;
  let trackWords = 0;

  let subs = subsInput || track.subtitles;
  if (!Array.isArray(subs) || subs.length === 0) {
    const lyricPath = path.join(LYRICS_DIR, `${track.id}.json`);
    if (fs.existsSync(lyricPath)) {
      const parsed = JSON.parse(fs.readFileSync(lyricPath, 'utf8'));
      subs = Array.isArray(parsed) ? parsed : (parsed?.subtitles || []);
    }
  }
  subs = Array.isArray(subs) ? subs : [];

  for (let sIdx = 0; sIdx < subs.length; sIdx++) {
    const sub = subs[sIdx];
    if (sub.isInstrumental) {
      delete sub.words;
      continue;
    }
    const nextSub = sIdx < subs.length - 1 ? subs[sIdx + 1] : null;
    const nextStart = nextSub ? Number(nextSub.start) : Infinity;
    const words = calibrateLineWords(sub, nextStart, dbBins);
    if (words && words.length > 0) {
      sub.words = words;
      trackLines++;
      trackWords += words.length;
    }
  }

  return { subs, dbBins, trackLines, trackWords };
}

function main() {
  const tracks = JSON.parse(fs.readFileSync(TRACKS_PATH, 'utf8'));
  let totalLines = 0;
  let totalWords = 0;

  for (const track of tracks) {
    const audioFile = path.basename(track.audioSrc || `${track.id}.mp3`);
    const mp3Path = path.join(AUDIO_DIR, audioFile);
    if (!fs.existsSync(mp3Path)) {
      throw new Error(`Missing audio file for ${track.id}: ${mp3Path}`);
    }

    const { subs, dbBins, trackLines, trackWords } = calibrateTrackSubtitles(track, mp3Path);

    // Write back to split lyric JSON if already decoupled, otherwise keep inline
    const lyricPath = path.join(LYRICS_DIR, `${track.id}.json`);
    if (track.lyricsSrc || fs.existsSync(lyricPath)) {
      fs.mkdirSync(LYRICS_DIR, { recursive: true });
      fs.writeFileSync(lyricPath, JSON.stringify({ id: track.id, subtitles: subs }, null, 2) + '\n', 'utf8');
      delete track.subtitles;
    } else {
      track.subtitles = subs;
    }

    totalLines += trackLines;
    totalWords += trackWords;
    console.log(
      `[OK] ${track.id.padEnd(18)} | energy=${track.visualEnergy.padEnd(7)} | bins=${String(dbBins.length).padStart(4)} (${(dbBins.length * BIN_SEC).toFixed(1)}s) | lines=${String(trackLines).padStart(3)} | words=${String(trackWords).padStart(4)} | primary=${track.accentPrimary}`
    );
  }

  fs.writeFileSync(TRACKS_PATH, JSON.stringify(tracks, null, 2) + '\n', 'utf8');

  if (fs.existsSync(TIMELINE_PATH)) {
    const timeline = JSON.parse(fs.readFileSync(TIMELINE_PATH, 'utf8'));
    if (timeline.meta) timeline.meta.version = '3.0.0';
    fs.writeFileSync(TIMELINE_PATH, JSON.stringify(timeline, null, 2) + '\n', 'utf8');
  }

  console.log(`\nCompleted 50ms vocal calibration: ${tracks.length} tracks, ${totalLines} vocal lines, ${totalWords} calibrated words.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  calibrateTrackSubtitles,
  extract50msVocalEnvelopeDb,
  calibrateLineWords,
};
