import { formatAudioTime, showToast } from "./utils.js?v=24";

const SPEEDS = [1, 1.25, 1.5];

const ICON_PLAY = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"></path></svg>`;
const ICON_PAUSE = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`;

export function createAudioPlayer(callbacks = {}) {
  const { onStateChange = null } = callbacks;

  const barEl = document.getElementById("globalAudioBar");
  const audioEl = document.getElementById("globalSermonAudio");
  const titleEl = document.getElementById("gabTitle");
  const playPauseBtn = document.getElementById("gabPlayPauseBtn");
  const back15Btn = document.getElementById("gabBack15Btn");
  const fwd15Btn = document.getElementById("gabFwd15Btn");
  const speedBtn = document.getElementById("gabSpeedBtn");
  const closeBtn = document.getElementById("gabCloseBtn");
  const curTimeEl = document.getElementById("gabCurTime");
  const durTimeEl = document.getElementById("gabDurTime");
  const seekRange = document.getElementById("gabSeekRange");

  let currentTrack = null;
  let speedIdx = 0;
  let isSeeking = false;

  function notify() {
    if (typeof onStateChange === "function") {
      onStateChange(getState());
    }
  }

  function updateMediaSessionMetadata(track) {
    if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title || "주일설교 말씀",
        artist: `${track.preacher || "이찬수 목사"} · ${track.churchName || "분당우리교회"}`,
        album: "6bro 설교 말씀",
        artwork: [
          { src: "./assets/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "./assets/icon-512.png", sizes: "512x512", type: "image/png" }
        ]
      });
    } catch {
      // ignore MediaSession errors on older browsers
    }
  }

  function syncMediaSessionPlaybackState() {
    if (!("mediaSession" in navigator) || !audioEl) return;
    try {
      navigator.mediaSession.playbackState = audioEl.paused ? "paused" : "playing";
      if (
        typeof navigator.mediaSession.setPositionState === "function" &&
        Number.isFinite(audioEl.duration) &&
        audioEl.duration > 0
      ) {
        navigator.mediaSession.setPositionState({
          duration: audioEl.duration,
          playbackRate: audioEl.playbackRate || 1,
          position: Math.min(audioEl.currentTime || 0, audioEl.duration)
        });
      }
    } catch {
      // ignore
    }
  }

  function bindMediaSessionHandlers() {
    if (!("mediaSession" in navigator) || !audioEl) return;
    const setHandler = (action, fn) => {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // action not supported
      }
    };
    setHandler("play", () => {
      if (audioEl.src) audioEl.play().catch(() => {});
    });
    setHandler("pause", () => {
      audioEl.pause();
    });
    setHandler("seekbackward", (details) => {
      const offset = (details && details.seekOffset) || 15;
      seekBy(-offset);
    });
    setHandler("seekforward", (details) => {
      const offset = (details && details.seekOffset) || 15;
      seekBy(offset);
    });
    setHandler("seekto", (details) => {
      if (details && Number.isFinite(details.seekTime)) {
        audioEl.currentTime = Math.max(0, Math.min(details.seekTime, audioEl.duration || details.seekTime));
        syncTimeUi();
        syncMediaSessionPlaybackState();
      }
    });
  }

  function syncPlayButton() {
    if (!playPauseBtn || !audioEl) return;
    const isPlaying = !audioEl.paused && !audioEl.ended;
    playPauseBtn.innerHTML = isPlaying ? ICON_PAUSE : ICON_PLAY;
    playPauseBtn.setAttribute("aria-label", isPlaying ? "일시정지" : "재생");
    playPauseBtn.classList.toggle("is-playing", isPlaying);
  }

  function syncTimeUi() {
    if (!audioEl) return;
    const cur = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : 0;
    const dur = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 0;
    if (curTimeEl) curTimeEl.textContent = formatAudioTime(cur);
    if (durTimeEl) durTimeEl.textContent = dur > 0 ? formatAudioTime(dur) : "--:--";
    if (seekRange && !isSeeking) {
      seekRange.value = dur > 0 ? String(Math.round((cur / dur) * 1000)) : "0";
    }
  }

  function seekBy(deltaSeconds) {
    if (!audioEl || !audioEl.src) return;
    const dur = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : Infinity;
    const next = Math.max(0, Math.min((audioEl.currentTime || 0) + deltaSeconds, dur));
    audioEl.currentTime = next;
    syncTimeUi();
    syncMediaSessionPlaybackState();
  }

  function setBarOpen(open) {
    if (barEl) barEl.hidden = !open;
    document.body.classList.toggle("has-audio-bar", Boolean(open));
  }

  async function toggleSermon(track) {
    if (!audioEl || !barEl || !track || !track.audioUrl) {
      showToast("이 설교는 음성 파일이 지원되지 않습니다.");
      return;
    }

    const isSame = currentTrack && currentTrack.videoId === track.videoId && audioEl.src;
    if (isSame) {
      if (audioEl.paused) {
        try {
          await audioEl.play();
        } catch {
          showToast("음성을 재생할 수 없습니다. 다시 눌러주세요.");
        }
      } else {
        audioEl.pause();
      }
      syncPlayButton();
      syncMediaSessionPlaybackState();
      notify();
      return;
    }

    currentTrack = { ...track };
    if (titleEl) {
      titleEl.textContent = `${track.title || "설교 음성"} · ${track.preacher || "이찬수 목사"}`;
    }
    if (curTimeEl) curTimeEl.textContent = "0:00";
    if (durTimeEl) durTimeEl.textContent = "--:--";
    if (seekRange) seekRange.value = "0";

    audioEl.src = track.audioUrl;
    audioEl.playbackRate = SPEEDS[speedIdx] || 1;
    setBarOpen(true);
    updateMediaSessionMetadata(currentTrack);

    try {
      await audioEl.play();
      showToast("음성 재생 시작 · 화면을 꺼도 계속 들려요");
    } catch {
      showToast("미니 플레이어 재생 버튼을 눌러 시작해 주세요.");
    }
    syncPlayButton();
    syncMediaSessionPlaybackState();
    notify();
  }

  function close() {
    if (audioEl) {
      audioEl.pause();
      audioEl.removeAttribute("src");
      audioEl.load();
    }
    currentTrack = null;
    setBarOpen(false);
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
      } catch {
        // ignore
      }
    }
    notify();
  }

  function getState() {
    const isOpen = Boolean(barEl && !barEl.hidden && currentTrack);
    const isPlaying = Boolean(isOpen && audioEl && !audioEl.paused && !audioEl.ended);
    return {
      isOpen,
      isPlaying,
      videoId: currentTrack ? currentTrack.videoId : "",
      title: currentTrack ? currentTrack.title : ""
    };
  }

  // Event listeners
  if (audioEl) {
    audioEl.addEventListener("play", () => {
      syncPlayButton();
      syncMediaSessionPlaybackState();
      notify();
    });
    audioEl.addEventListener("pause", () => {
      syncPlayButton();
      syncMediaSessionPlaybackState();
      notify();
    });
    audioEl.addEventListener("ended", () => {
      syncPlayButton();
      syncMediaSessionPlaybackState();
      notify();
    });
    audioEl.addEventListener("loadedmetadata", () => {
      syncTimeUi();
      syncMediaSessionPlaybackState();
    });
    audioEl.addEventListener("timeupdate", () => {
      syncTimeUi();
    });
    audioEl.addEventListener("error", () => {
      syncPlayButton();
      if (currentTrack) {
        showToast("음성 파일을 불러오지 못했습니다. 유튜브로 시청해 주세요.");
      }
      notify();
    });
  }

  if (playPauseBtn) {
    playPauseBtn.addEventListener("click", () => {
      if (!audioEl || !currentTrack) return;
      if (audioEl.paused) {
        audioEl.play().catch(() => showToast("음성 재생을 시작할 수 없습니다."));
      } else {
        audioEl.pause();
      }
    });
  }

  if (back15Btn) back15Btn.addEventListener("click", () => seekBy(-15));
  if (fwd15Btn) fwd15Btn.addEventListener("click", () => seekBy(15));

  if (speedBtn) {
    speedBtn.addEventListener("click", () => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      const rate = SPEEDS[speedIdx];
      if (audioEl) audioEl.playbackRate = rate;
      speedBtn.textContent = `${rate.toFixed(rate === 1 ? 1 : rate === 1.5 ? 1 : 2)}x`;
      syncMediaSessionPlaybackState();
    });
  }

  if (seekRange) {
    seekRange.addEventListener("input", () => {
      isSeeking = true;
      if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        const previewSec = (Number(seekRange.value) / 1000) * audioEl.duration;
        if (curTimeEl) curTimeEl.textContent = formatAudioTime(previewSec);
      }
    });
    seekRange.addEventListener("change", () => {
      if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        audioEl.currentTime = (Number(seekRange.value) / 1000) * audioEl.duration;
        syncMediaSessionPlaybackState();
      }
      isSeeking = false;
    });
  }

  if (closeBtn) closeBtn.addEventListener("click", close);

  bindMediaSessionHandlers();

  return {
    toggleSermon,
    close,
    getState
  };
}
