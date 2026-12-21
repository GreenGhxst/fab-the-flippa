import { buildDownloadUrl, trackEvent } from './tracker.js';

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function initMediaPlayer({ getReleases, onPlayRecorded, onJumpToStore, showToast }) {
  const playerBar = document.getElementById('studio-player');
  const audio = document.getElementById('audio-engine');
  const coverEl = document.getElementById('player-cover');
  const titleEl = document.getElementById('player-title');
  const subEl = document.getElementById('player-subtitle');
  const playBtn = document.getElementById('player-play-btn');
  const playIcon = document.getElementById('player-play-icon');
  const prevBtn = document.getElementById('player-prev-btn');
  const nextBtn = document.getElementById('player-next-btn');
  const seekEl = document.getElementById('player-seek');
  const curTimeEl = document.getElementById('player-time-cur');
  const durTimeEl = document.getElementById('player-time-dur');
  const muteBtn = document.getElementById('player-mute-btn');
  const volumeEl = document.getElementById('player-volume');
  const dlLink = document.getElementById('player-download-link');
  const closeBtn = document.getElementById('player-close-btn');

  // Video cinema elements
  const videoDialog = document.getElementById('video-dialog');
  const videoEl = document.getElementById('video-engine');
  const videoTitleEl = document.getElementById('video-dialog-title');
  const videoSubEl = document.getElementById('video-dialog-sub');
  const videoDescEl = document.getElementById('video-dialog-desc');
  const videoTranscriptDetails = document.getElementById('video-transcript-details');
  const videoTranscriptText = document.getElementById('video-transcript-text');
  const videoDlLink = document.getElementById('video-download-link');
  const videoLinkedBtn = document.getElementById('video-linked-product-btn');

  let currentRelease = null;
  let playLoggedForId = null;
  let completeLoggedForId = null;
  let videoPlayLoggedForId = null;
  let currentVideoRelease = null;

  const setPlayIconState = (playing) => {
    playIcon.innerHTML = playing
      ? '<path d="M6 5h4v14H6zm8 0h4v14h-4z"></path>'
      : '<path d="M8 5v14l11-7z"></path>';
    playBtn.setAttribute('aria-label', playing ? 'Pause track' : 'Play track');
  };

  function playAudioRelease(release) {
    if (!release) return;
    if (!videoEl.paused) videoEl.pause();

    currentRelease = release;
    playLoggedForId = null;
    completeLoggedForId = null;

    playerBar.hidden = false;
    coverEl.src = release.cover_url || '/assets/cover-album.jpg';
    titleEl.textContent = release.title;
    subEl.textContent = release.subtitle || 'Fab the Flippa';

    if (release.allow_download && release.download_tier === 'free' && !release.isPreviewOnly) {
      dlLink.hidden = false;
      dlLink.href = buildDownloadUrl(release.id);
      dlLink.setAttribute('download', '');
    } else {
      dlLink.hidden = true;
    }

    audio.src = release.media_url;
    audio.volume = parseFloat(volumeEl.value || '0.9');
    audio
      .play()
      .then(() => {
        setPlayIconState(true);
      })
      .catch(() => {
        setPlayIconState(false);
        showToast('Press Play on the studio bar to start audio.');
      });
  }

  function openVideoRelease(release) {
    if (!release) return;
    if (!audio.paused) {
      audio.pause();
      setPlayIconState(false);
    }
    currentVideoRelease = release;
    videoPlayLoggedForId = null;

    videoTitleEl.textContent = release.title;
    videoSubEl.textContent = release.subtitle || 'Video Release';
    videoDescEl.textContent = release.description || '';

    if (release.transcript) {
      videoTranscriptDetails.hidden = false;
      videoTranscriptText.textContent = release.transcript;
    } else {
      videoTranscriptDetails.hidden = true;
    }

    if (release.allow_download && release.download_tier === 'free') {
      videoDlLink.hidden = false;
      videoDlLink.href = buildDownloadUrl(release.id);
      videoDlLink.setAttribute('download', '');
    } else {
      videoDlLink.hidden = true;
    }

    if (release.linked_product_id) {
      videoLinkedBtn.hidden = false;
    } else {
      videoLinkedBtn.hidden = true;
    }

    // Clear old tracks & attach WebVTT if present
    videoEl.innerHTML = '';
    videoEl.poster = release.cover_url || '/assets/cover-video.jpg';
    const src = document.createElement('source');
    src.src = release.media_url;
    src.type = release.media_mime || 'video/mp4';
    videoEl.appendChild(src);

    if (release.captions_vtt) {
      const track = document.createElement('track');
      track.src = release.captions_vtt;
      track.kind = 'captions';
      track.srclang = 'en';
      track.label = 'English';
      track.default = true;
      videoEl.appendChild(track);
    }

    videoEl.load();
    videoDialog.showModal();
    videoEl.play().catch(() => {});
  }

  videoEl.addEventListener('play', () => {
    if (currentVideoRelease && videoPlayLoggedForId !== currentVideoRelease.id) {
      videoPlayLoggedForId = currentVideoRelease.id;
      trackEvent('play', { targetId: currentVideoRelease.id, category: 'video' });
      onPlayRecorded(currentVideoRelease.id);
    }
  });

  videoEl.addEventListener('ended', () => {
    if (currentVideoRelease) {
      trackEvent('play_complete', { targetId: currentVideoRelease.id, category: 'video' });
    }
  });

  videoDialog.addEventListener('close', () => {
    videoEl.pause();
  });

  videoLinkedBtn.addEventListener('click', () => {
    const pid = currentVideoRelease?.linked_product_id;
    videoDialog.close();
    if (pid) onJumpToStore(pid);
  });

  audio.addEventListener('play', () => {
    setPlayIconState(true);
    if (currentRelease && !currentRelease.isPreviewOnly && playLoggedForId !== currentRelease.id) {
      playLoggedForId = currentRelease.id;
      trackEvent('play', { targetId: currentRelease.id, category: 'audio' });
      onPlayRecorded(currentRelease.id);
    } else if (currentRelease?.isPreviewOnly && playLoggedForId !== currentRelease.id) {
      playLoggedForId = currentRelease.id;
      trackEvent('product_view', { targetId: currentRelease.productId, category: 'kits' });
    }
  });

  audio.addEventListener('pause', () => setPlayIconState(false));

  audio.addEventListener('loadedmetadata', () => {
    durTimeEl.textContent = formatTime(audio.duration);
    seekEl.max = String(audio.duration || 100);
  });

  audio.addEventListener('timeupdate', () => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    seekEl.value = String(audio.currentTime);
    curTimeEl.textContent = formatTime(audio.currentTime);
    if (
      currentRelease &&
      !currentRelease.isPreviewOnly &&
      completeLoggedForId !== currentRelease.id &&
      audio.currentTime / audio.duration >= 0.8
    ) {
      completeLoggedForId = currentRelease.id;
      trackEvent('play_complete', { targetId: currentRelease.id, category: 'audio' });
    }
  });

  audio.addEventListener('ended', () => {
    setPlayIconState(false);
    // Advance automatically through audio queue if not a store preview
    if (currentRelease && !currentRelease.isPreviewOnly) {
      const audioQueue = getReleases().filter((r) => r.kind === 'audio');
      const idx = audioQueue.findIndex((r) => r.id === currentRelease.id);
      if (idx !== -1 && idx + 1 < audioQueue.length) {
        playAudioRelease(audioQueue[idx + 1]);
      }
    }
  });

  playBtn.addEventListener('click', () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });

  prevBtn.addEventListener('click', () => {
    const audioQueue = getReleases().filter((r) => r.kind === 'audio');
    if (!audioQueue.length) return;
    const idx = audioQueue.findIndex((r) => r.id === currentRelease?.id);
    const prev = audioQueue[(idx - 1 + audioQueue.length) % audioQueue.length];
    playAudioRelease(prev);
  });

  nextBtn.addEventListener('click', () => {
    const audioQueue = getReleases().filter((r) => r.kind === 'audio');
    if (!audioQueue.length) return;
    const idx = audioQueue.findIndex((r) => r.id === currentRelease?.id);
    const next = audioQueue[(idx + 1) % audioQueue.length];
    playAudioRelease(next);
  });

  seekEl.addEventListener('input', () => {
    audio.currentTime = parseFloat(seekEl.value || '0');
  });

  volumeEl.addEventListener('input', () => {
    audio.volume = parseFloat(volumeEl.value || '0.9');
    audio.muted = audio.volume === 0;
    muteBtn.setAttribute('aria-pressed', String(audio.muted));
  });

  muteBtn.addEventListener('click', () => {
    audio.muted = !audio.muted;
    muteBtn.setAttribute('aria-pressed', String(audio.muted));
  });

  closeBtn.addEventListener('click', () => {
    audio.pause();
    audio.currentTime = 0;
    playerBar.hidden = true;
    currentRelease = null;
  });

  return {
    playRelease(release) {
      if (release.kind === 'video') openVideoRelease(release);
      else playAudioRelease(release);
    },
    playProductPreview(product) {
      playAudioRelease({
        id: product.id,
        title: `${product.title} — Kit Preview`,
        subtitle: 'Fab the Flippa Soundware',
        cover_url: product.image_url,
        media_url: product.preview_audio_url,
        allow_download: 0,
        isPreviewOnly: true,
        productId: product.id,
      });
    },
  };
}
