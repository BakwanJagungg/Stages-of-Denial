/**
 * homeView.js - Hybrid Spotify / YouTube Music Home View & Bottom Player Bar Controller
 * Manages seamless switching between Beranda Koleksi (`body.view-home`) and Panggung Sinema (`body.view-stage`).
 */

import { formatLoopSec, showToast } from './studioHud.js';
import { createInitialCoverDataUrl } from './jukeboxModal.js';
import { getAudioTime, isAudioPlaying, togglePlayPause, isAmbientFallbackActive } from '../audio/audioEngine.js';
import { HAS_LOCAL_API } from '../env.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTrackDurationSec(track) {
  if (Number(track?.duration) > 0) return Number(track.duration);
  const acts = track?.acts || [];
  if (acts.length > 0 && Number(acts[acts.length - 1]?.endTime) > 0) {
    return Number(acts[acts.length - 1].endTime);
  }
  return 0;
}

function normalizeDisplayGenre(track) {
  const raw = String(track?.genre || '').trim();
  if (!raw || /^playlist/i.test(raw)) {
    return track?.lyricMode === 'instrumental' ? 'Instrumental Aurora' : 'Pop';
  }
  return raw;
}

const MOOD_SHELVES = [
  {
    id: 'post-rock-climax',
    title: 'Post-Rock & Klimaks',
    subtitle: 'Distorsi dinamis, energi tinggi, dan puncak emosi',
    match: (t) =>
      t.visualEnergy === 'intense' ||
      /post-?rock|post-?hardcore|emo|punk|rock|metal/i.test(String(t.genre || '')),
  },
  {
    id: 'acoustic-dusk',
    title: 'Akustik & Senja',
    subtitle: 'Petikan hangat, folk intim, dan balada malam tenang',
    match: (t) =>
      t.visualEnergy === 'calm' ||
      /acoustic|akustik|folk|ballad|lo-?fi|instrumental/i.test(String(t.genre || '')),
  },
  {
    id: 'jpop-tempo',
    title: 'J-Pop & High-Tempo',
    subtitle: 'Ritme cepat, synth cerah, dan energi panggung modern',
    match: (t) =>
      /j-?pop|asian|electronic|synth/i.test(String(t.genre || '')),
  },
  {
    id: 'indie-nostalgia',
    title: 'Indie & Nostalgia',
    subtitle: 'Pop retro, R&B lembut, dan melodi pengantar pulang',
    match: (t) =>
      /indie|retro|soul|r&b|indo\s*pop|^pop$/i.test(String(t.genre || '')),
  },
];

export function initHomeView({
  getTracks,
  getActiveTrack,
  selectTrack,
  onOpenStage,
  onOpenLibrary,
  onOpenPlaylistImport,
  onOpenTapSync,
  onToggleLyrics,
  onOpenStudioTab,
  onPlayNext,
  onPlayPrev,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onEnqueueNext,
}) {
  const homeShell = document.getElementById('homeShell');
  const homeSidebar = document.getElementById('homeSidebar');
  const homeSidebarBackdrop = document.getElementById('homeSidebarBackdrop');
  const btnSidebarToggle = document.getElementById('btnHomeSidebarToggle');
  const btnSidebarClose = document.getElementById('btnHomeSidebarClose');
  const btnBackToHome = document.getElementById('btnBackToHome');

  const navHome = document.getElementById('navHome');
  const navStage = document.getElementById('navStage');
  const navTapSync = document.getElementById('navTapSync');
  const navImportYtm = document.getElementById('navImportYtm');
  const mobNavHome = document.getElementById('mobNavHome');
  const mobNavStage = document.getElementById('mobNavStage');
  const mobNavStudio = document.getElementById('mobNavStudio');

  const homeSidebarMoods = document.getElementById('homeSidebarMoods');
  const homeSidebarGenres = document.getElementById('homeSidebarGenres');
  const homeSearchInput = document.getElementById('homeSearchInput');
  const homeTrackCount = document.getElementById('homeTrackCount');
  const btnHomeOpenLibrary = document.getElementById('btnHomeOpenLibrary');
  const btnHomeResetFilters = document.getElementById('btnHomeResetFilters');

  const onboardingBanner = document.getElementById('homeOnboardingBanner');
  const onboardingTitle = onboardingBanner?.querySelector('.home-onboarding-title') || null;
  const onboardingDesc = document.getElementById('homeOnboardingDesc');
  const btnDismissOnboarding = document.getElementById('btnDismissOnboarding');
  const btnOnboardingImportYtm = document.getElementById('btnOnboardingImportYtm');
  const btnSetupCuratedMedia = document.getElementById('btnSetupCuratedMedia');
  const setupProgressWrap = document.getElementById('homeSetupProgressWrap');
  const setupProgressText = document.getElementById('homeSetupProgressText');
  const setupProgressPct = document.getElementById('homeSetupProgressPct');
  const setupProgressFill = document.getElementById('homeSetupProgressFill');

  const quickPicksGrid = document.getElementById('homeQuickPicksGrid');
  const quickPicksSub = document.getElementById('homeQuickPicksSub');
  const moodShelvesContainer = document.getElementById('homeMoodShelves');
  const emptyStateEl = document.getElementById('homeEmptyState');

  // Bottom player bar elements
  const playerCover = document.getElementById('homePlayerCover');
  const playerTitle = document.getElementById('homePlayerTitle');
  const playerArtist = document.getElementById('homePlayerArtist');
  const playerAudioStatus = document.getElementById('homePlayerAudioStatus');
  const btnShuffle = document.getElementById('homeBtnShuffle');
  const btnPrev = document.getElementById('homeBtnPrev');
  const btnPlayPause = document.getElementById('homeBtnPlayPause');
  const btnNext = document.getElementById('homeBtnNext');
  const btnRepeat = document.getElementById('homeBtnRepeat');
  const timeCurrentEl = document.getElementById('homeTimeCurrent');
  const timeDurationEl = document.getElementById('homeTimeDuration');
  const seekBar = document.getElementById('homeSeekBar');
  const seekFill = document.getElementById('homeSeekFill');
  const btnLyrics = document.getElementById('homeBtnLyrics');
  const btnStudio = document.getElementById('homeBtnStudio');
  const btnVisual2d = document.getElementById('homeBtnVisual2d');
  const btnOpenStage = document.getElementById('homeBtnOpenStage');

  let currentView = 'home'; // 'home' | 'stage'
  let activeMood = 'all';
  let activeGenre = 'all';
  let searchQuery = '';
  let onboardingDismissed = false;
  let onboardingForced = null; // null | boolean
  let localServerAvailable = false;
  let mediaStatusChecked = false;
  let isSettingUpCurated = false;
  let curatedTotalCount = 0;
  let curatedReadyCount = 0;
  const availableAudioIds = new Set();

  let lastRenderedTimeStr = '';
  let lastRenderedDurStr = '';
  let lastRenderedPctStr = '';

  function setMobileSidebarOpen(open) {
    if (!homeSidebar) return;
    homeSidebar.classList.toggle('is-open', open);
    if (homeSidebarBackdrop) homeSidebarBackdrop.hidden = !open;
  }

  function enterHomeView() {
    currentView = 'home';
    document.body.classList.add('view-home');
    document.body.classList.remove('view-stage');
    if (homeShell) homeShell.setAttribute('aria-hidden', 'false');
    navHome?.classList.add('active');
    navStage?.classList.remove('active');
    mobNavHome?.classList.add('active');
    mobNavHome?.setAttribute('aria-current', 'page');
    mobNavStage?.classList.remove('active');
    mobNavStage?.removeAttribute('aria-current');
    renderHomeFeeds();
    syncTrackUi(getActiveTrack?.());
  }

  function enterStageView() {
    currentView = 'stage';
    setMobileSidebarOpen(false);
    document.body.classList.remove('view-home');
    document.body.classList.add('view-stage');
    if (homeShell) homeShell.setAttribute('aria-hidden', 'true');
    navHome?.classList.remove('active');
    navStage?.classList.add('active');
    mobNavHome?.classList.remove('active');
    mobNavHome?.removeAttribute('aria-current');
    mobNavStage?.classList.add('active');
    mobNavStage?.setAttribute('aria-current', 'page');
    onOpenStage?.();
  }

  function isTrackAudioReady(track) {
    if (!track) return false;
    if (String(track.id || '').startsWith('custom-')) return true;
    return availableAudioIds.has(track.id);
  }

  function updateOnboardingVisibility() {
    if (!onboardingBanner) return;
    // No curated tracks: the banner just points to local upload
    if (curatedTotalCount === 0) {
      const empty = (getTracks?.() || []).length === 0;
      onboardingBanner.hidden = !empty && onboardingDismissed;
      onboardingBanner.classList.toggle('compact-onboarding-bar', !empty);
      if (onboardingTitle) {
        onboardingTitle.textContent = empty ? 'Koleksi masih kosong' : 'Putar musik dari perangkat Anda';
      }
      if (onboardingDesc) {
        onboardingDesc.textContent =
          'Unggah File MP3 / LRC atau Unggah Folder Musik Lokal. Semua diproses di browser, tidak ada file yang dikirim ke server.';
      }
      return;
    }
    const allCuratedReady = curatedReadyCount >= curatedTotalCount;

    if (onboardingForced !== null) {
      onboardingBanner.hidden = !onboardingForced;
      onboardingBanner.classList.toggle('compact-onboarding-bar', Boolean(onboardingForced && allCuratedReady));
    } else {
      onboardingBanner.hidden = onboardingDismissed;
      onboardingBanner.classList.toggle('compact-onboarding-bar', allCuratedReady);
    }

    if (onboardingTitle) {
      onboardingTitle.textContent = allCuratedReady
        ? `Audio Lokal Siap (${curatedReadyCount}/${curatedTotalCount} Lagu Kurasi)`
        : 'Siapkan Audio Lokal untuk Pengalaman Penuh';
    }

    if (onboardingDesc) {
      if (curatedReadyCount === 0) {
        onboardingDesc.textContent = `Audio lokal belum terpasang (0/${curatedTotalCount} lagu kurasi) — klik Lengkapi Audio atau unggah MP3 lokal.`;
      } else if (!allCuratedReady) {
        onboardingDesc.textContent = `${curatedReadyCount} dari ${curatedTotalCount} lagu kurasi sudah siap di lokal. Lengkapi sisanya atau unggah MP3 lokal.`;
      } else {
        onboardingDesc.textContent =
          'Seluruh audio lagu kurasi utama siap diputar. Unggah MP3 tambahan atau impor playlist YTM kapan saja.';
      }
    }
  }

  async function syncMediaStatus() {
    const tracks = getTracks?.() || [];
    const curatedIds = tracks.filter((t) => t.isOriginal).map((t) => t.id);
    curatedTotalCount = curatedIds.length;

    try {
      const res = HAS_LOCAL_API ? await fetch('/api/media-status', { cache: 'no-store' }) : null;
      if (res?.ok) {
        const data = await res.json();
        localServerAvailable = Boolean(data?.localServer);
        availableAudioIds.clear();
        if (Array.isArray(data?.availableAudioIds)) {
          data.availableAudioIds.forEach((id) => availableAudioIds.add(id));
        }
        curatedTotalCount = Number(data?.curatedTotal) || curatedIds.length || 14;
        curatedReadyCount = Number(data?.curatedReady) || 0;
        mediaStatusChecked = true;
        updateOnboardingVisibility();
        renderHomeFeeds();
        syncTrackUi(getActiveTrack?.());
        return;
      }
    } catch {}

    // Static hosting fallback: probe actual audio availability per curated track via HEAD
    localServerAvailable = false;
    availableAudioIds.clear();
    curatedReadyCount = 0;
    const curatedTracks = tracks.filter((t) => t.isOriginal);
    const probeTargets = curatedTracks.length > 0 ? curatedTracks : tracks.slice(0, 14);
    try {
      const checks = await Promise.allSettled(
        probeTargets.map(async (t) => {
          if (!t?.audioSrc) return false;
          const headRes = await fetch(t.audioSrc, { method: 'HEAD', cache: 'no-store' });
          const ct = String(headRes.headers.get('content-type') || '');
          return Boolean(
            headRes.ok && (ct.startsWith('audio/') || ct.includes('mpeg') || ct.includes('octet-stream'))
          );
        })
      );
      checks.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value) {
          const track = probeTargets[idx];
          if (track?.id) availableAudioIds.add(track.id);
          if (track?.isOriginal) curatedReadyCount += 1;
        }
      });
    } catch {}

    mediaStatusChecked = true;
    updateOnboardingVisibility();
    renderHomeFeeds();
    syncTrackUi(getActiveTrack?.());
  }

  async function handleSetupCuratedMedia() {
    if (isSettingUpCurated) return;
    if (!localServerAvailable) {
      showToast(
        'Jalankan "npm run setup:media" di terminal lokal setelah git clone, atau unggah MP3 langsung di browser.',
        5500,
        {
          label: 'Pilih MP3',
          onClick: () => document.getElementById('audioFileInput')?.click(),
        }
      );
      return;
    }

    isSettingUpCurated = true;
    if (btnSetupCuratedMedia) btnSetupCuratedMedia.disabled = true;
    if (setupProgressWrap) setupProgressWrap.hidden = false;
    if (setupProgressText) setupProgressText.textContent = 'Memeriksa audio 14 lagu kurasi...';
    if (setupProgressPct) setupProgressPct.textContent = '4%';
    if (setupProgressFill) setupProgressFill.style.width = '4%';

    try {
      const res = await fetch('/api/setup-curated-media?stream=1', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson',
        },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Gagal mengunduh audio kurasi');
      }

      let finalPayload = null;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/x-ndjson') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (value) {
            buffer += decoder.decode(value, { stream: true });
            let nlIdx;
            while ((nlIdx = buffer.indexOf('\n')) >= 0) {
              const line = buffer.slice(0, nlIdx).trim();
              buffer = buffer.slice(nlIdx + 1);
              if (!line) continue;
              const evt = JSON.parse(line);
              if (evt.type === 'progress') {
                const pct = Math.max(0, Math.min(100, Math.round(evt.percent || 0)));
                if (setupProgressText) setupProgressText.textContent = evt.message || 'Mengunduh...';
                if (setupProgressPct) setupProgressPct.textContent = `${pct}%`;
                if (setupProgressFill) setupProgressFill.style.width = `${pct}%`;
              } else if (evt.type === 'done') {
                finalPayload = evt;
              } else if (evt.type === 'error') {
                throw new Error(evt.error || 'Setup media gagal');
              }
            }
          }
          if (done) break;
        }
      } else {
        finalPayload = await res.json();
      }

      if (setupProgressPct) setupProgressPct.textContent = '100%';
      if (setupProgressFill) setupProgressFill.style.width = '100%';
      if (setupProgressText) {
        const dl = finalPayload?.downloaded?.length || 0;
        const already = finalPayload?.alreadyReady?.length || 0;
        setupProgressText.textContent = `Selesai! ${dl} lagu diunduh, ${already} sudah siap.`;
      }
      showToast('✅ Audio 14 lagu kurasi berhasil disiapkan!', 4000);
      await syncMediaStatus();
      setTimeout(() => {
        if (setupProgressWrap) setupProgressWrap.hidden = true;
      }, 3000);
    } catch (err) {
      if (setupProgressText) setupProgressText.textContent = `⚠ ${err.message}`;
      showToast(`⚠ Setup audio gagal: ${err.message}`, 4500);
    } finally {
      isSettingUpCurated = false;
      if (btnSetupCuratedMedia) btnSetupCuratedMedia.disabled = false;
    }
  }

  function renderSidebarGenres(tracks) {
    if (!homeSidebarGenres) return;
    const counts = new Map();
    tracks.forEach((t) => {
      const g = normalizeDisplayGenre(t);
      counts.set(g, (counts.get(g) || 0) + 1);
    });
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    if (activeGenre !== 'all' && !counts.has(activeGenre)) {
      activeGenre = 'all';
    }

    const frag = document.createDocumentFragment();
    const mkBtn = (value, label, count) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `home-genre-item ${activeGenre === value ? 'active' : ''}`;
      btn.dataset.homeGenre = value;
      btn.setAttribute('role', 'listitem');
      btn.innerHTML = `<span class="home-genre-name">${escapeHtml(label)}</span><span class="home-genre-count tabular-nums">${count}</span>`;
      btn.addEventListener('click', () => {
        activeGenre = value;
        setMobileSidebarOpen(false);
        renderHomeFeeds();
      });
      return btn;
    };

    frag.appendChild(mkBtn('all', 'Semua Genre', tracks.length));
    sorted.forEach(([genre, count]) => frag.appendChild(mkBtn(genre, genre, count)));

    homeSidebarGenres.textContent = '';
    homeSidebarGenres.appendChild(frag);
  }

  function getFilteredTracks(allTracks) {
    const q = searchQuery.trim().toLowerCase();
    return allTracks.filter((t) => {
      const genre = normalizeDisplayGenre(t);
      const moodOk = activeMood === 'all' || (t.visualEnergy || 'calm') === activeMood;
      const genreOk = activeGenre === 'all' || genre === activeGenre;
      const qOk =
        !q ||
        `${t.title || ''} ${t.artist || ''} ${genre} ${t.year || ''}`.toLowerCase().includes(q);
      return moodOk && genreOk && qOk;
    });
  }

  function buildCoverSrc(track) {
    const fallbackSvg = createInitialCoverDataUrl(
      track.title,
      track.accentPrimary || '#D65A70',
      track.accentSecondary || '#151822'
    );
    const src = track.coverSrc || track.coverImage || fallbackSvg;
    return { src, fallbackSvg };
  }

  function handleCardPlay(track) {
    selectTrack(track, null, 0, true);
    enterStageView();
  }

  function renderQuickPicks(tracks, activeTrackId, isFiltered) {
    if (!quickPicksGrid) return;
    quickPicksGrid.textContent = '';

    const subset = isFiltered ? tracks : tracks.slice(0, 6);
    const frag = document.createDocumentFragment();

    subset.forEach((track) => {
      const ready = isTrackAudioReady(track);
      const durSec = getTrackDurationSec(track);
      const durText = durSec > 0 ? formatLoopSec(durSec) : '--:--';
      const { src, fallbackSvg } = buildCoverSrc(track);

      const card = document.createElement('div');
      card.className = `home-quick-card ${track.id === activeTrackId ? 'is-active' : ''}`;
      card.dataset.trackId = track.id;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `Putar ${track.title} oleh ${track.artist}`);

      card.innerHTML = `
        <div class="home-quick-thumb">
          <img src="${escapeHtml(src)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(fallbackSvg)}'">
          <span class="home-card-play-overlay" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </span>
        </div>
        <div class="home-quick-info">
          <div class="home-quick-title">${escapeHtml(track.title)}</div>
          <div class="home-quick-artist">${escapeHtml(track.artist)}</div>
        </div>
        <div class="home-quick-meta">
          ${
            !ready
              ? `<span class="home-audio-pill is-synth" title="Audio MP3 lokal belum ada, menggunakan Synth Preview">
                  <span class="home-audio-dot" aria-hidden="true"></span>
                  <span>Synth Preview</span>
                </span>`
              : ''
          }
          <span class="home-quick-dur tabular-nums">${durText}</span>
        </div>
      `;

      card.addEventListener('click', () => handleCardPlay(track));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardPlay(track);
        }
      });

      frag.appendChild(card);
    });

    quickPicksGrid.appendChild(frag);
  }

  function renderMoodShelves(filteredTracks, activeTrackId) {
    if (!moodShelvesContainer) return;
    moodShelvesContainer.textContent = '';

    const frag = document.createDocumentFragment();

    MOOD_SHELVES.forEach((shelf) => {
      const items = filteredTracks.filter(shelf.match);
      if (items.length === 0) return;

      const sec = document.createElement('section');
      sec.className = 'home-section home-shelf-section';
      sec.setAttribute('aria-label', shelf.title);

      const head = document.createElement('div');
      head.className = 'home-section-head';
      head.innerHTML = `
        <div>
          <h2 class="home-section-title">${escapeHtml(shelf.title)}</h2>
          <p class="home-section-sub">${escapeHtml(shelf.subtitle)}</p>
        </div>
        <div class="home-shelf-controls">
          <span class="home-shelf-count tabular-nums">${items.length} lagu</span>
          <button type="button" class="home-shelf-arrow" data-dir="-1" aria-label="Geser ${escapeHtml(shelf.title)} ke kiri" title="Geser kiri">‹</button>
          <button type="button" class="home-shelf-arrow" data-dir="1" aria-label="Geser ${escapeHtml(shelf.title)} ke kanan" title="Geser kanan">›</button>
        </div>
      `;

      const row = document.createElement('div');
      row.className = 'home-shelf-row';

      head.querySelectorAll('.home-shelf-arrow').forEach((arrowBtn) => {
        arrowBtn.addEventListener('click', () => {
          const dir = Number(arrowBtn.dataset.dir) || 1;
          row.scrollBy({ left: dir * 480, behavior: 'smooth' });
        });
      });

      items.slice(0, 12).forEach((track) => {
        const ready = isTrackAudioReady(track);
        const { src, fallbackSvg } = buildCoverSrc(track);
        const genre = normalizeDisplayGenre(track);

        const card = document.createElement('div');
        card.className = `home-album-card ${track.id === activeTrackId ? 'is-active' : ''}`;
        card.dataset.trackId = track.id;
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Putar ${track.title} oleh ${track.artist}`);

        card.innerHTML = `
          <div class="home-album-cover-wrap">
            <img src="${escapeHtml(src)}" alt="" class="home-album-cover" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(fallbackSvg)}'">
            <button type="button" class="home-album-queue-btn" title="Tambahkan ke Antrean" aria-label="Tambahkan ${escapeHtml(track.title)} ke Antrean">+</button>
            <span class="home-album-play-fab" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="margin-left: 2px;"><path d="M8 5v14l11-7z"/></svg>
            </span>
          </div>
          <div class="home-album-title">${escapeHtml(track.title)}</div>
          <div class="home-album-artist">${escapeHtml(track.artist)}</div>
          <div class="home-album-foot">
            <span class="home-album-genre" title="${escapeHtml(genre)}">${escapeHtml(genre)}</span>
            ${
              !ready
                ? `<span class="home-audio-dot is-synth" title="Synth Preview" aria-hidden="true"></span>`
                : ''
            }
          </div>
        `;

        card.querySelector('.home-album-queue-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          onEnqueueNext?.(track);
        });

        card.addEventListener('click', () => handleCardPlay(track));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardPlay(track);
          }
        });

        row.appendChild(card);
      });

      sec.appendChild(head);
      sec.appendChild(row);
      frag.appendChild(sec);

      const updateShelfFade = () => {
        const hasMoreRight = row.scrollWidth - row.clientWidth - row.scrollLeft > 8;
        row.classList.toggle('has-right-fade', hasMoreRight);
      };
      row.addEventListener('scroll', updateShelfFade, { passive: true });
      requestAnimationFrame(updateShelfFade);
    });

    moodShelvesContainer.appendChild(frag);
    requestAnimationFrame(() => {
      moodShelvesContainer.querySelectorAll('.home-shelf-row').forEach((row) => {
        const hasMoreRight = row.scrollWidth - row.clientWidth - row.scrollLeft > 8;
        row.classList.toggle('has-right-fade', hasMoreRight);
      });
    });
  }

  function renderHomeFeeds() {
    const allTracks = getTracks?.() || [];
    const activeTrackId = getActiveTrack?.()?.id || '';
    renderSidebarGenres(allTracks);

    const filtered = getFilteredTracks(allTracks);
    const isFiltered = activeMood !== 'all' || activeGenre !== 'all' || searchQuery.trim().length > 0;

    if (homeTrackCount) {
      homeTrackCount.textContent = isFiltered
        ? `${filtered.length} dari ${allTracks.length} lagu`
        : `${allTracks.length} lagu`;
    }
    if (btnHomeResetFilters) btnHomeResetFilters.hidden = !isFiltered;
    if (quickPicksSub) {
      quickPicksSub.textContent = isFiltered
        ? `Menampilkan ${filtered.length} lagu sesuai filter aktif`
        : 'Klik lagu mana saja untuk langsung masuk ke Panggung Sinema';
    }

    const hasResults = filtered.length > 0;
    const qpSec = document.getElementById('homeQuickPicksSection');
    if (qpSec) qpSec.hidden = !hasResults;
    if (moodShelvesContainer) moodShelvesContainer.hidden = !hasResults;
    if (emptyStateEl) {
      emptyStateEl.hidden = hasResults;
      emptyStateEl.textContent = allTracks.length
        ? 'Tidak ada lagu yang cocok dengan pencarian atau filter saat ini.'
        : 'Belum ada lagu. Gunakan Unggah File MP3 / LRC atau Unggah Folder Musik Lokal.';
    }
    if (curatedTotalCount === 0) updateOnboardingVisibility();

    if (hasResults) {
      renderQuickPicks(filtered, activeTrackId, isFiltered);
      renderMoodShelves(filtered, activeTrackId);
    }
  }

  function syncTrackUi(track) {
    if (!track) return;
    const { src, fallbackSvg } = buildCoverSrc(track);
    if (playerCover) {
      playerCover.onerror = () => {
        playerCover.onerror = null;
        playerCover.src = fallbackSvg;
      };
      playerCover.src = src;
    }
    if (playerTitle) playerTitle.textContent = track.title || 'Stages of Denial';
    if (playerArtist) playerArtist.textContent = track.artist || 'Artis';

    const durSec = getTrackDurationSec(track);
    if (timeDurationEl && durSec > 0 && !isAudioPlaying()) {
      const dStr = formatLoopSec(durSec);
      lastRenderedDurStr = dStr;
      timeDurationEl.textContent = dStr;
    }

    if (playerAudioStatus) {
      const inSynth = isAmbientFallbackActive() || (mediaStatusChecked && !isTrackAudioReady(track));
      playerAudioStatus.hidden = !inSynth;
      if (inSynth) {
        playerAudioStatus.textContent = 'Synth Preview · Pilih MP3';
      }
    }

    homeShell?.querySelectorAll('[data-track-id]').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.trackId === track.id);
    });
  }

  function syncPlaybackProgress({ currentTime, duration, progress }) {
    if (currentView !== 'home') return;
    const curStr = formatLoopSec(currentTime);
    const durStr = formatLoopSec(duration);
    const pctStr = `${Math.max(0, Math.min(100, (progress || 0) * 100)).toFixed(2)}%`;

    if (timeCurrentEl && curStr !== lastRenderedTimeStr) {
      lastRenderedTimeStr = curStr;
      timeCurrentEl.textContent = curStr;
    }
    if (timeDurationEl && durStr !== lastRenderedDurStr) {
      lastRenderedDurStr = durStr;
      timeDurationEl.textContent = durStr;
    }
    if (seekFill && pctStr !== lastRenderedPctStr) {
      lastRenderedPctStr = pctStr;
      seekFill.style.width = pctStr;
    }
  }

  function syncShuffleRepeatUi({ shuffle = false, repeat = 'off' }) {
    if (btnShuffle) {
      btnShuffle.classList.toggle('is-active', Boolean(shuffle));
      btnShuffle.setAttribute('aria-pressed', String(Boolean(shuffle)));
    }
    if (btnRepeat) {
      btnRepeat.classList.toggle('is-active', repeat !== 'off');
      btnRepeat.setAttribute('aria-pressed', String(repeat !== 'off'));
      btnRepeat.dataset.repeat = repeat;
      const labels = { off: 'Repeat: Off', all: 'Repeat: Semua Lagu', one: 'Repeat: Ulang 1 Lagu' };
      btnRepeat.title = labels[repeat] || 'Repeat';
    }
  }

  // === EVENT BINDINGS ===
  btnSidebarToggle?.addEventListener('click', () => setMobileSidebarOpen(true));
  btnSidebarClose?.addEventListener('click', () => setMobileSidebarOpen(false));
  homeSidebarBackdrop?.addEventListener('click', () => setMobileSidebarOpen(false));

  btnBackToHome?.addEventListener('click', () => enterHomeView());
  navHome?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
    enterHomeView();
  });
  navStage?.addEventListener('click', () => enterStageView());
  btnOpenStage?.addEventListener('click', () => enterStageView());
  mobNavHome?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
    enterHomeView();
  });
  mobNavStage?.addEventListener('click', () => enterStageView());
  mobNavStudio?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
    onOpenStudioTab?.('audio');
  });

  navTapSync?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
    onOpenTapSync?.();
  });

  navImportYtm?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
    onOpenPlaylistImport?.();
  });

  document.getElementById('navUploadFolder')?.addEventListener('click', () => setMobileSidebarOpen(false));
  document.getElementById('navUploadMp3')?.addEventListener('click', () => setMobileSidebarOpen(false));

  btnOnboardingImportYtm?.addEventListener('click', () => onOpenPlaylistImport?.());
  btnSetupCuratedMedia?.addEventListener('click', handleSetupCuratedMedia);
  btnDismissOnboarding?.addEventListener('click', () => {
    onboardingDismissed = true;
    onboardingForced = null;
    updateOnboardingVisibility();
  });

  btnHomeOpenLibrary?.addEventListener('click', () => onOpenLibrary?.());

  homeSidebarMoods?.querySelectorAll('[data-home-mood]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeMood = btn.dataset.homeMood || 'all';
      homeSidebarMoods.querySelectorAll('[data-home-mood]').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      setMobileSidebarOpen(false);
      renderHomeFeeds();
    });
  });

  homeSearchInput?.addEventListener('input', (e) => {
    searchQuery = e.target.value || '';
    renderHomeFeeds();
  });

  btnHomeResetFilters?.addEventListener('click', () => {
    activeMood = 'all';
    activeGenre = 'all';
    searchQuery = '';
    if (homeSearchInput) homeSearchInput.value = '';
    homeSidebarMoods?.querySelectorAll('[data-home-mood]').forEach((b) => {
      const on = b.dataset.homeMood === 'all';
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    renderHomeFeeds();
  });

  // Bottom player bar interactions
  playerAudioStatus?.addEventListener('click', () => {
    document.getElementById('audioFileInput')?.click();
  });

  btnPlayPause?.addEventListener('click', () => togglePlayPause());
  btnNext?.addEventListener('click', () => onPlayNext?.());
  btnPrev?.addEventListener('click', () => onPlayPrev?.());
  btnShuffle?.addEventListener('click', () => {
    const state = onToggleShuffle?.();
    if (state) syncShuffleRepeatUi(state);
  });
  btnRepeat?.addEventListener('click', () => {
    const state = onCycleRepeat?.();
    if (state) syncShuffleRepeatUi(state);
  });

  btnLyrics?.addEventListener('click', () => onToggleLyrics?.());
  btnStudio?.addEventListener('click', () => onOpenStudioTab?.('audio'));
  btnVisual2d?.addEventListener('click', () => onOpenStudioTab?.('visual'));

  if (seekBar) {
    let scrubbing = false;
    const seekFromEvent = (e) => {
      const rect = seekBar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const { duration } = getAudioTime();
      onSeek?.(ratio * (duration || 240));
    };
    seekBar.addEventListener('mousedown', (e) => {
      scrubbing = true;
      seekFromEvent(e);
    });
    window.addEventListener('mousemove', (e) => {
      if (scrubbing) seekFromEvent(e);
    });
    window.addEventListener('mouseup', () => {
      scrubbing = false;
    });
  }

  window.addEventListener(
    'resize',
    () => {
      moodShelvesContainer?.querySelectorAll('.home-shelf-row').forEach((row) => {
        const hasMoreRight = row.scrollWidth - row.clientWidth - row.scrollLeft > 8;
        row.classList.toggle('has-right-fade', hasMoreRight);
      });
    },
    { passive: true }
  );

  // Initial render & non-blocking media status probe
  renderHomeFeeds();
  syncTrackUi(getActiveTrack?.());
  syncMediaStatus();

  return {
    enterHomeView,
    enterStageView,
    getCurrentView: () => currentView,
    refresh: renderHomeFeeds,
    syncTrackUi,
    syncPlaybackProgress,
    syncMediaStatus,
    syncShuffleRepeatUi,
    markTrackAudioStatus: (trackId, ready) => {
      if (!trackId) return;
      if (ready) availableAudioIds.add(trackId);
      else availableAudioIds.delete(trackId);
      renderHomeFeeds();
      syncTrackUi(getActiveTrack?.());
    },
    setOnboardingVisible: (visible) => {
      onboardingForced = visible === null ? null : Boolean(visible);
      updateOnboardingVisibility();
    },
  };
}
