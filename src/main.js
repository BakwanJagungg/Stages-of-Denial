/**
 * main.js - Modular Application Entry Point & State Orchestrator
 * Stages of Denial (v7.0 Modular Architecture & Universal Playlist Edition)
 */

import initialTracksData from '../config/tracks.json';
import {
  initAudio,
  switchTrack,
  resetCrossfadeFilter,
  getAudioTime,
  cycleAudioProfile,
  getCurrentAudioProfile,
  getAcousticState,
  isAudioPlaying,
  togglePlayPause,
  setVolume,
  getVolume,
  getFrequencyLevels,
  getVocalEnergy,
  setPlaybackSpeed,
  getPlaybackSpeed,
  setSleepTimer,
  getSleepTimerState,
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  setAudioFallbackHandler,
  setActiveAudioTrackMeta,
  isAmbientFallbackActive,
} from './audio/audioEngine.js';
import {
  initVisualizer,
  startVisualizer,
  setSceneIntensity,
  getSceneIntensity,
  getVisualPhysicsMode,
  getVisualContextMode,
  getLiveAudioDynamics,
  generateDynamicTrackPalette,
  get3DVisualState,
  getTelemetryFps,
  getPeak2DState,
  setScene2DArchetype,
  getScene2DArchetype,
  resolve2DSceneArchetype,
  setVisualizerTrack,
  SCENE_ARCHETYPES,
  setExtraReactiveEffects,
  getExtraReactiveEffects,
} from './visuals/canvasVisualizer.js';
import {
  loadTrackLyrics,
  autoResolveMissingLyrics,
  getLyricSignalStatus,
  getLyricsCacheStats,
  setTrackSubtitles,
  parseLrcText,
  getActiveLyricSnapshot,
  setLyricOffsetTrack,
  getLyricSyncOffset,
  setLyricSyncOffset,
  setTranslationEnabled,
  isTranslationEnabled,
} from './lyrics/karaokeEngine.js';
import {
  lenis,
  activateSection,
  setActiveTrack,
  seekPlayback,
  toggleLyricDrawer,
  setLoopPointA,
  setLoopPointB,
  clearABLoop,
  getABLoopState,
  startSyncLoop,
  setHomePlaybackSyncCallback,
} from './scroll/scrollyDirector.js';
import { initStudioHud, showToast, formatLoopSec } from './ui/studioHud.js';
import { initJukeboxModal, createInitialCoverDataUrl } from './ui/jukeboxModal.js';
import { HAS_LOCAL_API } from './env.js';
import { initHomeView } from './ui/homeView.js';
import { initTapSyncStudio } from './lyrics/tapSyncStudio.js';
import { initLyricSearchModal } from './lyrics/lyricSearchModal.js';
import { scanLocalAudioFiles } from './audio/localMediaScanner.js';

let tracksData = [...initialTracksData];
// Shown while the library is empty; never listed as a track.
const IDLE_TRACK = {
  id: 'idle',
  title: 'Belum ada lagu',
  artist: 'Unggah MP3 atau folder musik',
  genre: '',
  subtitles: [],
  lyricMode: 'instrumental',
  accentPrimary: '#D65A70',
  accentSecondary: '#D98A5C',
  coverSrc: createInitialCoverDataUrl('Stages Denial'),
};
let currentActiveTrack = tracksData[0] || IDLE_TRACK;
let currentActiveTrackId = currentActiveTrack.id;
let activeGenreFilter = 'all';
let upNextQueue = [];

let jukeboxCtrl = null;
let homeCtrl = null;
let hudCtrl = null;
let tapSyncCtrl = null;
let lyricSearchCtrl = null;

function getUpNextQueue() {
  return [...upNextQueue];
}

function enqueueTrackNext(track, { silent = false } = {}) {
  if (!track) return;
  upNextQueue.push(track);
  if (!silent) {
    showToast(`➕ Ditambahkan ke Antrean (#${upNextQueue.length}): ${track.title}`);
  }
}

function consumeNextQueuedTrack() {
  if (!upNextQueue.length) return null;
  const next = upNextQueue.shift() || null;
  jukeboxCtrl?.refreshQueueUi();
  return next;
}

function clearUpNextQueue(silent = false) {
  if (!upNextQueue.length) return;
  upNextQueue = [];
  jukeboxCtrl?.refreshQueueUi();
  if (!silent) showToast('🗑 Antrean putar berikutnya dikosongkan');
}

function removeQueueTrackById(trackId) {
  upNextQueue = upNextQueue.filter((t) => t.id !== trackId);
  jukeboxCtrl?.refreshQueueUi();
}

function getGenreFilteredTracks() {
  if (activeGenreFilter === 'all') return tracksData;
  const matched = tracksData.filter((t) => String(t.genre || '').trim() === activeGenreFilter);
  if (matched.length === 0) {
    activeGenreFilter = 'all';
    return tracksData;
  }
  return matched;
}

function setGenreFilter(nextGenre = 'all') {
  activeGenreFilter = nextGenre || 'all';
  if (activeGenreFilter === 'all') {
    showToast('🎵 Radio Genre: Semua Lagu');
    return;
  }
  const filtered = getGenreFilteredTracks();
  if (filtered.length > 0 && String(currentActiveTrack?.genre || '').trim() !== activeGenreFilter) {
    selectTrack(filtered[0]);
    showToast(`🎧 Genre "${activeGenreFilter}" (${filtered.length} lagu) — memutar ${filtered[0].title}`);
  } else {
    showToast(`🎧 Auto-Next disaring ke genre "${activeGenreFilter}" (${filtered.length} lagu)`);
  }
}

/**
 * Select a track from library, URL, deep-link, or custom file, lazy-load its decoupled lyrics,
 * start audio/visuals, and jump to `initialTime` when provided.
 */
async function selectTrack(track, customFile = null, initialTime = 0, autoStartPlayback = true) {
  const effectiveFile = customFile || track?._localFile || null;
  resetCrossfadeFilter(0.15);
  currentActiveTrackId = track.id;
  currentActiveTrack = track;
  setActiveAudioTrackMeta(track);

  setLyricOffsetTrack(track.id);
  setActiveTrack(track);
  if (effectiveFile) {
    homeCtrl?.markTrackAudioStatus(track.id, true);
  }
  homeCtrl?.syncTrackUi(track);

  const outroTitleEl = document.getElementById('outroTrackTitle');
  if (outroTitleEl) outroTitleEl.textContent = `${track.title} · Selesai`;
  const outroArtistEl = document.getElementById('outroTrackArtist');
  if (outroArtistEl) outroArtistEl.textContent = track.artist || 'Artis';
  const outroBadgeEl = document.getElementById('outroTrackBadge');
  if (outroBadgeEl) outroBadgeEl.textContent = track.genre || 'Music';
  const outroCoverEl = document.getElementById('outroCoverImg');
  if (outroCoverEl) outroCoverEl.src = track.coverSrc || createInitialCoverDataUrl(track.title);

  document.querySelectorAll('.track-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.trackId === track.id);
  });

  if (autoStartPlayback) {
    startVisualizer();
    if (effectiveFile || homeCtrl?.getCurrentView() === 'home') {
      homeCtrl?.enterStageView();
    }
  }
  jukeboxCtrl?.setModalOpenState(false);

  const [resolvedSubs] = await Promise.all([
    Array.isArray(track.subtitles) ? Promise.resolve(track.subtitles) : loadTrackLyrics(track),
    switchTrack(track, effectiveFile, initialTime, autoStartPlayback),
  ]);

  if (currentActiveTrackId === track.id && !Array.isArray(track.subtitles)) {
    currentActiveTrack = { ...track, subtitles: resolvedSubs };
    const hasVocal = resolvedSubs.some((s) => s && !s.isInstrumental);
    if (!hasVocal && !effectiveFile && HAS_LOCAL_API) {
      setTrackSubtitles(resolvedSubs, 'auto-searching');
      autoResolveMissingLyrics(track).then((resolved) => {
        if (resolved?.found && currentActiveTrackId === track.id) {
          if (Array.isArray(resolved.tracks)) tracksData = resolved.tracks;
          currentActiveTrack = {
            ...(resolved.track || track),
            subtitles: resolved.subtitles,
            lyricMode: resolved.lyricMode || 'synced',
            hasLyrics: true,
          };
          jukeboxCtrl?.renderTracksGrid();
          showToast(`✨ Lirik ditemukan otomatis (${resolved.subtitles.length} baris)`);
        }
      });
    } else {
      const mode = track.lyricMode === 'instrumental' || !hasVocal ? 'instrumental' : track.lyricMode || 'synced';
      setTrackSubtitles(resolvedSubs, mode);
    }
  }

  if (initialTime > 0) {
    seekPlayback(initialTime);
  }
}

// Initialize Modular UI Controllers
setLyricOffsetTrack(currentActiveTrackId);

hudCtrl = initStudioHud({
  getActiveTrack: () => currentActiveTrack,
  getTracks: () => tracksData,
  getQueueTracks: getGenreFilteredTracks,
  getUpNextQueue,
  consumeNextQueuedTrack,
  getActiveGenre: () => activeGenreFilter,
  setGenreFilter,
  selectTrack,
  setCustomTrack: (t) => {
    currentActiveTrack = t;
  },
  onOpenTapSync: () => tapSyncCtrl?.open(),
  onLocalFilesDropped: (files) => handleLocalFilesImport(files, 'Drag & Drop'),
});

jukeboxCtrl = initJukeboxModal({
  getTracks: () => tracksData,
  setTracks: (next) => {
    tracksData = Array.isArray(next) ? next : tracksData;
    hudCtrl?.refreshGenreOptions();
    homeCtrl?.refresh();
    homeCtrl?.syncMediaStatus();
  },
  getActiveTrackId: () => currentActiveTrackId,
  selectTrack,
  onTracksUpdated: () => {
    hudCtrl?.refreshGenreOptions();
    homeCtrl?.refresh();
  },
  getUpNextQueue,
  onEnqueueNext: enqueueTrackNext,
  onClearQueue: clearUpNextQueue,
  onTrackDeleted: removeQueueTrackById,
});

setActiveAudioTrackMeta(currentActiveTrack);

homeCtrl = initHomeView({
  getTracks: () => tracksData,
  getActiveTrack: () => currentActiveTrack,
  selectTrack,
  onOpenStage: () => startVisualizer(),
  onOpenLibrary: () => {
    jukeboxCtrl?.setActiveJukeboxTab('installed');
    jukeboxCtrl?.setModalOpenState(true);
  },
  onOpenPlaylistImport: () => {
    jukeboxCtrl?.setActiveJukeboxTab('playlist');
    jukeboxCtrl?.setModalOpenState(true);
  },
  onOpenTapSync: () => tapSyncCtrl?.open(),
  onToggleLyrics: () => {
    toggleLyricDrawer();
  },
  onOpenStudioTab: (tabKey) => hudCtrl?.openStudioTab(tabKey),
  onPlayNext: () => hudCtrl?.playNextTrack(),
  onPlayPrev: () => hudCtrl?.playPreviousTrack(),
  onToggleShuffle: () => hudCtrl?.toggleShuffle(),
  onCycleRepeat: () => hudCtrl?.cycleRepeatMode(),
  onSeek: (sec) => seekPlayback(sec),
  onEnqueueNext: enqueueTrackNext,
});

setHomePlaybackSyncCallback((payload) => homeCtrl?.syncPlaybackProgress(payload));

setAudioFallbackHandler((track) => {
  if (track?.id) homeCtrl?.markTrackAudioStatus(track.id, false);
  homeCtrl?.syncTrackUi(currentActiveTrack);
  showToast(
    'Audio MP3 belum tersedia secara lokal — sedang memutar Ambient Preview.',
    6500,
    {
      label: 'Pilih MP3',
      onClick: () => document.getElementById('audioFileInput')?.click(),
    }
  );
});

tapSyncCtrl = initTapSyncStudio({
  getActiveTrack: () => currentActiveTrack,
  onApplySubtitles: (subs) => {
    currentActiveTrack = {
      ...currentActiveTrack,
      subtitles: subs,
      lyricMode: 'synced',
      hasLyrics: true,
    };
  },
  showToast,
});

document.getElementById('btnOpenTapSyncJukebox')?.addEventListener('click', () => {
  jukeboxCtrl?.setModalOpenState(false);
  tapSyncCtrl?.open();
});

document.getElementById('btnOpenTapSyncDrawer')?.addEventListener('click', () => {
  toggleLyricDrawer(false);
  tapSyncCtrl?.open();
});

lyricSearchCtrl = initLyricSearchModal({
  getActiveTrack: () => currentActiveTrack,
  onTrackLyricsApplied: (payload) => {
    if (Array.isArray(payload?.tracks)) tracksData = payload.tracks;
    if (payload?.track && currentActiveTrack?.id === payload.track.id) {
      currentActiveTrack = { ...payload.track, subtitles: payload.subtitles };
    }
    jukeboxCtrl?.renderTracksGrid();
  },
  showToast,
});

// Controls that need the local /api/* backend
if (!HAS_LOCAL_API) {
  [
    'navImportYtm',
    'btnOnboardingImportYtm',
    'btnSetupCuratedMedia',
    'tabPlaylistBtn',
    'panelPlaylistCatalog',
    'btnOpenLyricSearchJukebox',
    'btnOpenLyricSearchDrawer',
  ].forEach((id) => document.getElementById(id)?.remove());
}

document.getElementById('btnOpenLyricSearchJukebox')?.addEventListener('click', () => {
  jukeboxCtrl?.setModalOpenState(false);
  lyricSearchCtrl?.open(currentActiveTrack, true);
});

document.getElementById('btnOpenLyricSearchDrawer')?.addEventListener('click', () => {
  toggleLyricDrawer(false);
  lyricSearchCtrl?.open(currentActiveTrack, true);
});

document.getElementById('signalStatusPill')?.addEventListener('click', () => {
  if (HAS_LOCAL_API && getLyricSignalStatus() === 'instrumental') {
    lyricSearchCtrl?.open(currentActiveTrack, true);
  }
});

async function handleLocalFilesImport(fileList, sourceLabel = 'Lokal') {
  const { items, standaloneLrc } = await scanLocalAudioFiles(fileList, {
    defaultArtist: sourceLabel === 'Folder' ? 'Folder Lokal' : 'Local File',
    onTrackCoverHydrated: (trackId, meta) => {
      if (!meta?.artworkUrl) return;
      tracksData = tracksData.map((t) =>
        t.id === trackId
          ? {
              ...t,
              coverSrc: meta.artworkUrl,
              ...(meta.genre && t.genre === 'User Audio' ? { genre: meta.genre } : {}),
            }
          : t
      );
      if (currentActiveTrackId === trackId) {
        currentActiveTrack = {
          ...currentActiveTrack,
          coverSrc: meta.artworkUrl,
          ...(meta.genre && currentActiveTrack.genre === 'User Audio' ? { genre: meta.genre } : {}),
        };
        setActiveTrack(currentActiveTrack);
        homeCtrl?.syncTrackUi(currentActiveTrack);
        const outroCoverEl = document.getElementById('outroCoverImg');
        if (outroCoverEl) outroCoverEl.src = meta.artworkUrl;
      }
      jukeboxCtrl?.renderTracksGrid();
      homeCtrl?.refresh();
    },
  });

  if (items.length === 0) {
    if (standaloneLrc && standaloneLrc.subtitles.length > 0) {
      const merged = {
        ...currentActiveTrack,
        subtitles: standaloneLrc.subtitles,
        lyricMode: 'synced',
        acts: standaloneLrc.acts,
      };
      currentActiveTrack = merged;
      setActiveTrack(merged);
      showToast(`📝 Lirik LRC disinkronkan (${standaloneLrc.subtitles.length} baris)`);
    } else {
      showToast('⚠ Tidak ada berkas audio yang ditemukan.');
    }
    return;
  }

  const importedTracks = items.map((it) => it.track);
  tracksData = [...importedTracks, ...tracksData];
  importedTracks.forEach((t) => homeCtrl?.markTrackAudioStatus(t.id, true));

  for (let i = 1; i < items.length; i++) {
    enqueueTrackNext(items[i].track, { silent: true });
  }

  hudCtrl?.refreshGenreOptions();
  jukeboxCtrl?.refreshQueueUi();
  jukeboxCtrl?.renderTracksGrid();
  homeCtrl?.refresh();

  await selectTrack(items[0].track, items[0].file);
  if (items.length > 1) {
    showToast(`📁 Memuat ${items.length} lagu dari ${sourceLabel} ke antrean`);
  } else {
    showToast(`🎧 Memuat: ${items[0].track.artist} · ${items[0].track.title}`);
  }
}

document.getElementById('audioFileInput')?.addEventListener('change', async (e) => {
  const files = e.target.files;
  if (files && files.length > 0) {
    await handleLocalFilesImport(files, 'File Lokal');
  }
  e.target.value = '';
});

document.getElementById('folderUploadInput')?.addEventListener('change', async (e) => {
  const files = e.target.files;
  if (files && files.length > 0) {
    await handleLocalFilesImport(files, 'Folder');
  }
  e.target.value = '';
});

if (HAS_LOCAL_API) {
  fetch('/api/tracks')
    .then((r) => (r.ok ? r.json() : null))
    .then((fresh) => {
      if (Array.isArray(fresh) && fresh.length > 0) {
        tracksData = fresh;
        hudCtrl?.refreshGenreOptions();
        jukeboxCtrl?.renderTracksGrid();
        homeCtrl?.refresh();
        homeCtrl?.syncMediaStatus();
      }
    })
    .catch(() => {});
}

const topPlayBtn = document.getElementById('btnPlayPause');
if (topPlayBtn) topPlayBtn.onclick = () => togglePlayPause();

registerMediaSessionHandlers({
  onNext: () => hudCtrl?.playNextTrack(),
  onPrevious: () => hudCtrl?.playPreviousTrack(),
  onSeek: (sec) => seekPlayback(sec),
});
updateMediaSessionMetadata(currentActiveTrack);

// Start 60 FPS Choreography Loop & Peak 2D Cinematic Visual Engine
startSyncLoop();
initVisualizer();

// Startup Deep-Link Hydration (?track=<id>&t=<seconds>)
(function hydrateDeepLink() {
  const params = new URLSearchParams(window.location.search);
  const trackParam = params.get('track');
  if (!trackParam) return;
  const matched = tracksData.find((t) => t.id === trackParam);
  if (!matched) return;
  const rawT = Number(params.get('t'));
  homeCtrl?.enterStageView();
  selectTrack(matched, null, Number.isFinite(rawT) && rawT > 0 ? rawT : 0, false);
})();

// Global Pro Audiophile Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (tapSyncCtrl?.isOpen()) {
    return;
  }
  const active = document.activeElement;
  if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) {
    if (e.code === 'Escape' && jukeboxCtrl?.isModalOpen()) {
      jukeboxCtrl.setModalOpenState(false);
    }
    return;
  }

  switch (e.code) {
    case 'Space':
      e.preventDefault();
      togglePlayPause();
      break;
    case 'KeyF':
      e.preventDefault();
      hudCtrl?.toggleCinemaMode();
      break;
    case 'KeyH':
      e.preventDefault();
      if (homeCtrl?.getCurrentView() === 'home') homeCtrl.enterStageView();
      else homeCtrl?.enterHomeView();
      break;
    case 'KeyL':
      e.preventDefault();
      jukeboxCtrl?.setModalOpenState(!jukeboxCtrl.isModalOpen());
      break;
    case 'KeyD':
      e.preventDefault();
      hudCtrl?.toggleDirectorHud();
      break;
    case 'KeyQ':
      e.preventDefault();
      hudCtrl?.handleExportQuoteCard();
      break;
    case 'KeyT':
      e.preventDefault();
      toggleLyricDrawer();
      break;
    case 'BracketLeft':
      e.preventDefault();
      showToast(`🔁 Titik A dikunci (${formatLoopSec(setLoopPointA().a)})`);
      break;
    case 'BracketRight': {
      e.preventDefault();
      const st = setLoopPointB();
      showToast(`🔁 Loop A–B Aktif (${formatLoopSec(st.a)} → ${formatLoopSec(st.b)})`);
      break;
    }
    case 'Backslash':
      e.preventDefault();
      clearABLoop();
      showToast('✕ Loop A–B dibatalkan');
      break;
    case 'KeyM': {
      e.preventDefault();
      const newVol = getVolume() > 0 ? 0 : 0.85;
      setVolume(newVol);
      const volSlider = document.getElementById('volumeSlider');
      if (volSlider) volSlider.value = String(newVol);
      showToast(newVol === 0 ? '🔇 Mute' : '🔊 Unmute');
      break;
    }
    case 'ArrowUp': {
      e.preventDefault();
      const nextVol = Math.min(1, Math.round((getVolume() + 0.1) * 100) / 100);
      setVolume(nextVol);
      const volSlider = document.getElementById('volumeSlider');
      if (volSlider) volSlider.value = String(nextVol);
      showToast(`🔊 Volume ${Math.round(nextVol * 100)}%`);
      break;
    }
    case 'ArrowDown': {
      e.preventDefault();
      const nextVol = Math.max(0, Math.round((getVolume() - 0.1) * 100) / 100);
      setVolume(nextVol);
      const volSlider = document.getElementById('volumeSlider');
      if (volSlider) volSlider.value = String(nextVol);
      showToast(`🔉 Volume ${Math.round(nextVol * 100)}%`);
      break;
    }
    case 'ArrowLeft':
      e.preventDefault();
      seekPlayback(Math.max(0, getAudioTime().currentTime - 5));
      showToast('⏪ -5s');
      break;
    case 'ArrowRight': {
      e.preventDefault();
      const { currentTime, duration } = getAudioTime();
      seekPlayback(Math.min(duration, currentTime + 5));
      showToast('⏩ +5s');
      break;
    }
    case 'Escape':
      if (hudCtrl?.isCinemaActive()) hudCtrl.exitCinemaMode();
      else if (hudCtrl?.isStudioPopoverOpen()) hudCtrl.closeStudioPopover();
      else if (jukeboxCtrl?.isModalOpen()) jukeboxCtrl.setModalOpenState(false);
      else if (document.getElementById('lyricDrawer') && !document.getElementById('lyricDrawer').hidden) {
        toggleLyricDrawer(false);
      }
      break;
  }
});

// Expose runtime diagnostics & automated E2E inspection helpers
if (typeof window !== 'undefined') {
  window.__audioAPI = {
    seekAudio: (seconds) => seekPlayback(seconds),
    getAudioTime,
    getFrequencyLevels,
    getVocalEnergy,
    isAudioPlaying,
    togglePlayPause,
    activateSection,
    lenis,
    switchTrack,
    initAudio,
    get tracksData() {
      return tracksData;
    },
    cycleAudioProfile,
    getCurrentAudioProfile,
    getAcousticState,
    setPlaybackSpeed,
    getPlaybackSpeed,
    setSleepTimer,
    getSleepTimerState,
    setSceneIntensity,
    getSceneIntensity,
    getVisualPhysicsMode,
    getVisualContextMode,
    getLiveAudioDynamics,
    generateDynamicTrackPalette,
    get3DVisualState,
    getTelemetryFps,
    getPeak2DState,
    startVisualizer,
    initVisualizer,
    setScene2DArchetype,
    getScene2DArchetype,
    resolve2DSceneArchetype,
    setVisualizerTrack,
    SCENE_ARCHETYPES,
    setExtraReactiveEffects,
    getExtraReactiveEffects,
  };
  window.__scrolly = {
    seekPlayback,
    setActiveTrack,
    setTrackSubtitles,
    loadTrackLyrics,
    autoResolveMissingLyrics,
    getLyricsCacheStats,
    selectTrack,
    parseLrcText,
    getActiveLyricSnapshot,
    toggleLyricDrawer,
    setLoopPointA,
    setLoopPointB,
    clearABLoop,
    getABLoopState,
    getUpNextQueue,
    enqueueTrackNext,
    clearUpNextQueue,
    getLyricSyncOffset,
    setLyricSyncOffset,
    setTranslationEnabled,
    isTranslationEnabled,
    playNextTrack: () => hudCtrl?.playNextTrack(),
    playPreviousTrack: () => hudCtrl?.playPreviousTrack(),
    openTapSyncStudio: () => tapSyncCtrl?.open(),
    openLyricSearchModal: (t = null, autoRun = true) => lyricSearchCtrl?.open(t, autoRun),
    showImportDonePopup: (added = [], skipped = 0) => jukeboxCtrl?.showImportDonePopup(added, skipped),
    markNewlyImported: (ids = []) => jukeboxCtrl?.markNewlyImported(ids),
    setTracksData: (next) => {
      if (Array.isArray(next)) {
        tracksData = next;
        hudCtrl?.refreshGenreOptions();
        jukeboxCtrl?.renderTracksGrid();
      }
    },
    setAmbientIdleDelayMs: (ms) => hudCtrl?.setAmbientIdleDelayMs?.(ms),
    isAmbientFallbackActive,
  };
  window.__homeView = homeCtrl;
}
