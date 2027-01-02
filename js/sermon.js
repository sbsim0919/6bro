import {
  escapeHtml,
  formatKoreanEventDate,
  formatShortDate,
  formatRelativeTime,
  getTodayLocalIso,
  getInitials,
  extractYoutubeVideoId,
  getBskoreaPassageUrl,
  showToast,
  showConfirmDialog
} from "./utils.js?v=24";
import {
  getUserDisplayName,
  fetchAutoSermons,
  fetchSermonEntries,
  upsertSermonEntry,
  deleteSermonEntry,
  fetchSermonComments,
  addSermonComment,
  deleteSermonComment,
  fetchGracePosts
} from "./supabaseSync.js?v=24";

const CHURCH_LABELS = {
  werye: "WE례교회",
  bundang: "분당우리교회",
  custom: "추천 말씀"
};

const DEFAULT_PREACHERS = {
  werye: "장성민 담임목사",
  bundang: "이찬수 목사",
  custom: ""
};

const ICON_PLAY = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"></path></svg>`;
const ICON_SPARK = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path></svg>`;
const ICON_HEADPHONE = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path></svg>`;
const ICON_PAUSE = `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`;

function parseVideoIdInput(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const fromUrl = extractYoutubeVideoId(s);
  if (fromUrl) return fromUrl;
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  return "";
}

export function createSermonModule(state, callbacks = {}) {
  const {
    onShareGraceFromSermon = null,
    onGoGraceTab = null,
    onSermonChanged = null,
    onPlaySermonAudio = null,
    getAudioState = null,
    onModalOpened = null
  } = callbacks;

  const rootEl = document.getElementById("sermonRoot");

  // Add/Edit Sermon Modal elements
  const addModal = document.getElementById("sermonAddModal");
  const modalTitleEl = document.getElementById("sermonModalTitle");
  const churchSelect = document.getElementById("sermonChurchSelect");
  const urlInput = document.getElementById("sermonUrlInput");
  const titleInput = document.getElementById("sermonTitleInput");
  const preacherInput = document.getElementById("sermonPreacherInput");
  const passageInput = document.getElementById("sermonPassageInput");
  const dateInput = document.getElementById("sermonDateInput");
  const noteInput = document.getElementById("sermonNoteInput");
  const errorBox = document.getElementById("sermonModalError");
  const deleteEntryBtn = document.getElementById("sermonModalDeleteBtn");
  const cancelBtn = document.getElementById("sermonModalCancelBtn");
  const submitBtn = document.getElementById("sermonModalSubmitBtn");

  let activeChurch = "werye"; // "werye" | "bundang" | "custom"
  let selectedVideoByChurch = { werye: "", bundang: "", custom: "" };
  let playingVideoId = "";

  let autoData = { werye: [], bundang: [] };
  let manualEntries = [];
  let commentsByVideo = new Map();
  let gracesByVideo = new Map();
  let isLoading = false;
  let isSubmitting = false;
  let lastLoadedAt = 0;
  let editingManualEntry = null;

  function getMemberColor(userId) {
    const m = (state.members || []).find((x) => x.user_id === userId);
    return (m && m.avatar_color) || "#1B2A4A";
  }

  function setError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg || "";
    errorBox.hidden = !msg;
  }

  function rebuildCatalog() {
    const manualByVid = new Map();
    manualEntries.forEach((m) => {
      if (m && m.video_id) manualByVid.set(m.video_id, m);
    });

    const mergeChurchList = (churchKey, baseAuto) => {
      const map = new Map();
      (baseAuto || []).forEach((item) => {
        if (!item || !item.videoId) return;
        const ov = manualByVid.get(item.videoId);
        map.set(item.videoId, {
          ...item,
          churchKey: (ov && ov.church_key) || churchKey,
          churchName: CHURCH_LABELS[(ov && ov.church_key) || churchKey] || item.churchName,
          title: (ov && ov.title) || item.title,
          preacher: (ov && ov.preacher) || item.preacher || DEFAULT_PREACHERS[churchKey],
          passageRef: (ov && ov.passage_ref) || item.passageRef || "",
          sermonDate: (ov && ov.sermon_date) || item.sermonDate || "",
          note: (ov && ov.note) || "",
          manualEntry: ov || null
        });
      });

      manualEntries
        .filter((m) => m.church_key === churchKey && !map.has(m.video_id))
        .forEach((m) => {
          map.set(m.video_id, {
            videoId: m.video_id,
            churchKey,
            churchName: CHURCH_LABELS[churchKey] || "추천 말씀",
            serviceType: churchKey === "custom" ? `${m.author_name || "형제"} 추천` : "주일설교",
            title: m.title,
            preacher: m.preacher || DEFAULT_PREACHERS[churchKey],
            passageRef: m.passage_ref || "",
            sermonDate: m.sermon_date || (m.created_at ? m.created_at.slice(0, 10) : ""),
            note: m.note || "",
            thumbnailUrl: `https://i.ytimg.com/vi/${m.video_id}/hqdefault.jpg`,
            manualEntry: m
          });
        });

      return [...map.values()].sort((a, b) =>
        String(b.sermonDate || "").localeCompare(String(a.sermonDate || ""))
      );
    };

    const werye = mergeChurchList("werye", autoData.werye);
    const bundang = mergeChurchList("bundang", autoData.bundang);
    const custom = mergeChurchList("custom", []);

    const allByVideoId = new Map();
    [...werye, ...bundang, ...custom].forEach((s) => {
      allByVideoId.set(s.videoId, s);
    });

    state.sermonCatalog = { werye, bundang, custom, allByVideoId };

    if (activeChurch === "custom" && !custom.length) {
      activeChurch = "werye";
    }
    ["werye", "bundang", "custom"].forEach((ck) => {
      const list = state.sermonCatalog[ck] || [];
      const cur = selectedVideoByChurch[ck];
      if (!cur || !list.some((s) => s.videoId === cur)) {
        selectedVideoByChurch[ck] = list[0] ? list[0].videoId : "";
      }
    });
  }

  async function loadCatalog({ force = false } = {}) {
    if (!force && lastLoadedAt > 0 && Date.now() - lastLoadedAt < 20000) {
      render();
      return state.sermonCatalog;
    }

    isLoading = true;
    render();

    try {
      const autoPromise =
        !force && (autoData.werye.length || autoData.bundang.length)
          ? Promise.resolve(autoData)
          : fetchAutoSermons();

      if (state.currentUser && state.member) {
        const [fetchedAuto, fetchedManual, fetchedComments, fetchedGraces] = await Promise.all([
          autoPromise,
          fetchSermonEntries(),
          fetchSermonComments(),
          fetchGracePosts({ category: "all" })
        ]);
        autoData = fetchedAuto;
        manualEntries = fetchedManual;

        const cMap = new Map();
        (fetchedComments || []).forEach((c) => {
          if (!cMap.has(c.video_id)) cMap.set(c.video_id, []);
          cMap.get(c.video_id).push(c);
        });
        commentsByVideo = cMap;

        const gMap = new Map();
        (fetchedGraces || []).forEach((g) => {
          if (!g.sermon_video_id) return;
          if (!gMap.has(g.sermon_video_id)) gMap.set(g.sermon_video_id, []);
          gMap.get(g.sermon_video_id).push(g);
        });
        gracesByVideo = gMap;
      } else {
        autoData = await autoPromise;
        manualEntries = [];
        commentsByVideo = new Map();
        gracesByVideo = new Map();
      }

      rebuildCatalog();
      lastLoadedAt = Date.now();
    } finally {
      isLoading = false;
      render();
    }
    return state.sermonCatalog;
  }

  function openAddModal(sermonToEdit = null) {
    if (!addModal) return;
    if (!state.currentUser || !state.member) {
      showToast("로그인 후 설교 링크를 추가하거나 수정할 수 있어요.");
      return;
    }
    setError("");
    editingManualEntry = sermonToEdit && sermonToEdit.manualEntry ? sermonToEdit.manualEntry : null;
    const isEdit = Boolean(sermonToEdit);

    if (modalTitleEl) {
      modalTitleEl.textContent = isEdit ? "설교 정보 보정 · 수정" : "설교 · 말씀 링크 추가";
    }
    if (submitBtn) {
      submitBtn.textContent = isEdit ? "수정 저장" : "설교 등록하기";
    }

    const ck = isEdit ? sermonToEdit.churchKey : activeChurch;
    if (churchSelect) churchSelect.value = ["werye", "bundang", "custom"].includes(ck) ? ck : "custom";
    if (urlInput) {
      urlInput.value = isEdit ? `https://youtu.be/${sermonToEdit.videoId}` : "";
      urlInput.disabled = isEdit;
    }
    if (titleInput) titleInput.value = isEdit ? sermonToEdit.title || "" : "";
    if (preacherInput) {
      preacherInput.value = isEdit
        ? sermonToEdit.preacher || ""
        : DEFAULT_PREACHERS[ck] || "";
    }
    if (passageInput) passageInput.value = isEdit ? sermonToEdit.passageRef || "" : "";
    if (dateInput) dateInput.value = isEdit ? sermonToEdit.sermonDate || getTodayLocalIso() : getTodayLocalIso();
    if (noteInput) noteInput.value = isEdit ? sermonToEdit.note || "" : "";

    const uid = state.currentUser.id;
    const isLeader = Boolean(state.member && state.member.role === "leader");
    const canDeleteManual = Boolean(
      editingManualEntry && (editingManualEntry.user_id === uid || isLeader)
    );
    if (deleteEntryBtn) deleteEntryBtn.hidden = !canDeleteManual;

    addModal.hidden = false;
    if (typeof onModalOpened === "function") onModalOpened();
    if (!isEdit && urlInput) urlInput.focus();
    else if (titleInput) titleInput.focus();
  }

  function closeAddModal() {
    if (!addModal || isSubmitting) return;
    editingManualEntry = null;
    if (urlInput) urlInput.disabled = false;
    addModal.hidden = true;
  }

  function renderFeaturedSermonHtml(sermon) {
    if (!sermon) {
      return `
        <div class="paper-card sixbro-empty-card">
          <p class="sixbro-empty-title">설교 말씀을 불러오고 있습니다</p>
          <p class="sixbro-empty-desc">잠시만 기다려 주시거나 위 ‘+ 링크 추가’로 직접 등록할 수 있어요.</p>
        </div>
      `;
    }

    const uid = state.currentUser && state.currentUser.id;
    const isPlaying = playingVideoId === sermon.videoId;
    const dateText = sermon.sermonDate ? formatKoreanEventDate(sermon.sermonDate) : "";
    const serviceBadge = sermon.serviceType || "주일설교";
    const bskoreaUrl = sermon.passageRef ? getBskoreaPassageUrl(sermon.passageRef) : "";
    const comments = commentsByVideo.get(sermon.videoId) || [];
    const linkedGraces = gracesByVideo.get(sermon.videoId) || [];
    const audioState = typeof getAudioState === "function" ? getAudioState() : { isOpen: false, isPlaying: false, videoId: "" };
    const isAudioActive = Boolean(sermon.audioUrl && audioState.isOpen && audioState.videoId === sermon.videoId);
    const isAudioPlaying = Boolean(isAudioActive && audioState.isPlaying);

    const playerHtml = isPlaying
      ? `
          <div class="sermon-iframe-wrap">
            <iframe
              src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(sermon.videoId)}?autoplay=1&rel=0"
              title="${escapeHtml(sermon.title)}"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
            ></iframe>
          </div>
        `
      : `
          <button type="button" class="sermon-thumb-stage" data-play-sermon="${escapeHtml(sermon.videoId)}" aria-label="${escapeHtml(sermon.title)} 영상 재생">
            <img src="${escapeHtml(sermon.thumbnailUrl)}" alt="${escapeHtml(sermon.title)}" decoding="async" />
            <span class="sermon-thumb-scrim" aria-hidden="true"></span>
            <span class="sermon-thumb-badge">${escapeHtml(sermon.churchName)} · ${escapeHtml(serviceBadge)}</span>
            <span class="sermon-play-pill">${ICON_PLAY}<span>설교 재생</span></span>
          </button>
        `;

    const gracesHtml = linkedGraces.length
      ? `
          <div class="sermon-linked-graces">
            ${linkedGraces
              .slice(0, 3)
              .map(
                (g) => `
                  <button type="button" class="sermon-linked-grace-item" data-jump-grace="1">
                    <div class="sermon-linked-grace-top">
                      <span class="sermon-linked-tag">은혜 나눔</span>
                      <strong>${escapeHtml(g.author_name)}</strong>
                      <span>${escapeHtml(formatRelativeTime(g.created_at))}</span>
                    </div>
                    <p>${escapeHtml(g.content)}</p>
                  </button>
                `
              )
              .join("")}
          </div>
        `
      : "";

    const commentsHtml = comments.length
      ? `
          <ul class="feed-comments-list sermon-comments-list">
            ${comments
              .map((c) => {
                const canDel = uid && c.user_id === uid;
                const avatarBg = getMemberColor(c.user_id);
                return `
                  <li class="feed-comment-item">
                    <span class="member-avatar home-mini-avatar" style="background:${escapeHtml(avatarBg)};margin-top:2px;" aria-hidden="true">${escapeHtml(getInitials(c.author_name))}</span>
                    <div class="feed-comment-main">
                      <strong>${escapeHtml(c.author_name)}</strong>
                      <span class="feed-comment-time">${escapeHtml(formatRelativeTime(c.created_at))}</span>
                      <p>${escapeHtml(c.content)}</p>
                    </div>
                    ${canDel ? `<button type="button" class="feed-comment-del-btn" data-del-scomment="${escapeHtml(c.id)}" data-scomment-vid="${escapeHtml(sermon.videoId)}">삭제</button>` : ""}
                  </li>
                `;
              })
              .join("")}
          </ul>
        `
      : `<p class="feed-comments-empty">말씀을 듣고 와닿은 한 줄 소감을 첫 댓글로 나눠보세요.</p>`;

    return `
      <article class="paper-card sermon-featured-card">
        ${playerHtml}

        <div class="sermon-featured-body">
          <div class="sermon-meta-top">
            <span class="sermon-date-preacher">
              ${dateText ? `${escapeHtml(dateText)} · ` : ""}${escapeHtml(sermon.preacher || sermon.churchName)}
            </span>
            <button type="button" class="sermon-edit-meta-btn" data-edit-sermon="${escapeHtml(sermon.videoId)}">정보 수정</button>
          </div>

          <h3 class="sermon-featured-title">${escapeHtml(sermon.title)}</h3>

          ${sermon.passageRef ? `
            <div class="sermon-passage-row">
              <span class="sermon-passage-pill">${escapeHtml(sermon.passageRef)}</span>
              <a href="${escapeHtml(bskoreaUrl)}" target="_blank" rel="noopener noreferrer" class="sermon-bible-link">
                본문 읽기 (개역개정) ↗
              </a>
            </div>
          ` : ""}

          ${sermon.note ? `<p class="sermon-recommender-note">${escapeHtml(sermon.note)}</p>` : ""}

          ${sermon.audioUrl ? `
            <button type="button" id="playSermonAudioBtn" class="sermon-audio-btn${isAudioPlaying ? " is-playing" : ""}">
              ${isAudioPlaying ? ICON_PAUSE : ICON_HEADPHONE}
              <span>${isAudioPlaying ? "음성 일시정지" : isAudioActive ? "음성 이어듣기" : "음성 듣기 (화면 꺼짐 가능)"}</span>
            </button>
          ` : ""}

          <div class="sermon-action-row">
            <button type="button" id="shareSermonGraceBtn" class="sermon-share-grace-btn">
              ${ICON_SPARK}<span>이 말씀으로 은혜 나누기</span>
            </button>
            <a href="https://www.youtube.com/watch?v=${encodeURIComponent(sermon.videoId)}" target="_blank" rel="noopener noreferrer" class="sermon-yt-ext-btn" title="유튜브 앱에서 열기">
              YouTube ↗
            </a>
          </div>
        </div>

        <div class="sermon-thread-section">
          <div class="sermon-thread-head">
            <span class="sermon-thread-title">나눈 은혜 · 댓글</span>
            <span class="sermon-thread-count">은혜 ${linkedGraces.length} · 댓글 ${comments.length}</span>
          </div>

          ${gracesHtml}
          ${commentsHtml}

          <form id="sermonCommentForm" class="feed-comment-form" data-sermon-vid="${escapeHtml(sermon.videoId)}">
            <input type="text" id="sermonCommentInput" class="feed-comment-input" placeholder="한 줄 은혜를 남겨보세요" maxlength="400" aria-label="설교 댓글 입력" />
            <button type="submit" class="feed-comment-submit">등록</button>
          </form>
        </div>
      </article>
    `;
  }

  function renderArchiveListHtml(list, currentVideoId) {
    const others = (list || []).filter((s) => s.videoId);
    if (others.length <= 1) return "";

    return `
      <div class="sermon-archive-section">
        <div class="home-section-head">
          <span class="home-section-label">최근 주일설교 · 말씀 목록</span>
          <span class="prayer-section-count">${others.length}편</span>
        </div>
        <div class="sermon-archive-list">
          ${others
            .map((s) => {
              const isSelected = s.videoId === currentVideoId;
              const cCount = (commentsByVideo.get(s.videoId) || []).length;
              const gCount = (gracesByVideo.get(s.videoId) || []).length;
              const totalCount = cCount + gCount;
              return `
                <button type="button" class="sermon-archive-item${isSelected ? " is-selected" : ""}" data-pick-sermon="${escapeHtml(s.videoId)}">
                  <div class="sermon-archive-thumb">
                    <img src="${escapeHtml(s.thumbnailUrl)}" alt="" loading="lazy" decoding="async" />
                    <span class="sermon-archive-play" aria-hidden="true">▶</span>
                  </div>
                  <div class="sermon-archive-info">
                    <div class="sermon-archive-meta">
                      <span>${escapeHtml(s.sermonDate ? formatShortDate(s.sermonDate) : s.serviceType || "")}</span>
                      ${s.passageRef ? `<span>· ${escapeHtml(s.passageRef)}</span>` : ""}
                      ${totalCount > 0 ? `<span class="sermon-archive-count">나눔 ${totalCount}</span>` : ""}
                    </div>
                    <strong class="sermon-archive-title">${escapeHtml(s.title)}</strong>
                  </div>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function render() {
    if (!rootEl) return;

    const catalog = state.sermonCatalog || { werye: [], bundang: [], custom: [] };
    const hasCustom = Array.isArray(catalog.custom) && catalog.custom.length > 0;
    if (activeChurch === "custom" && !hasCustom) activeChurch = "werye";

    const list = catalog[activeChurch] || [];
    const curVid = selectedVideoByChurch[activeChurch] || (list[0] && list[0].videoId) || "";
    const currentSermon = list.find((s) => s.videoId === curVid) || list[0] || null;

    rootEl.innerHTML = `
      <div class="tab-hero-banner is-sermon">
        <div class="tab-hero-copy">
          <h2 class="tab-hero-title">설교 말씀</h2>
          <p class="tab-hero-sub">WE례교회와 분당우리교회 말씀을 함께 듣고 나눠요</p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openSermonAddBtn" class="tab-hero-cta is-gold">+ 링크 추가</button>
        </div>
      </div>

      <div class="sermon-church-switch${hasCustom ? " is-three" : ""}" role="tablist" aria-label="교회별 설교 선택">
        <button type="button" class="sermon-church-tab${activeChurch === "werye" ? " is-active" : ""}" data-sermon-church="werye" role="tab" aria-selected="${activeChurch === "werye"}">
          <strong>WE례교회</strong>
          <span>장성민 목사</span>
        </button>
        <button type="button" class="sermon-church-tab${activeChurch === "bundang" ? " is-active" : ""}" data-sermon-church="bundang" role="tab" aria-selected="${activeChurch === "bundang"}">
          <strong>분당우리교회</strong>
          <span>이찬수 목사</span>
        </button>
        ${hasCustom ? `
          <button type="button" class="sermon-church-tab${activeChurch === "custom" ? " is-active" : ""}" data-sermon-church="custom" role="tab" aria-selected="${activeChurch === "custom"}">
            <strong>추천 말씀</strong>
            <span>${catalog.custom.length}편</span>
          </button>
        ` : ""}
      </div>

      ${isLoading && !currentSermon
        ? `<div class="paper-card skel-card" aria-busy="true" aria-label="설교 말씀 불러오는 중">
             <div class="skel-thumb"></div>
             <div class="skel-line is-short"></div>
             <div class="skel-line is-title"></div>
             <div class="skel-line is-med"></div>
           </div>`
        : renderFeaturedSermonHtml(currentSermon)}

      ${renderArchiveListHtml(list, currentSermon ? currentSermon.videoId : "")}
    `;

    bindEvents(currentSermon);
  }

  function bindEvents(currentSermon) {
    const openAddBtn = document.getElementById("openSermonAddBtn");
    if (openAddBtn) openAddBtn.addEventListener("click", () => openAddModal(null));

    rootEl.querySelectorAll("[data-sermon-church]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.sermonChurch;
        if (next && next !== activeChurch) {
          activeChurch = next;
          playingVideoId = "";
          render();
        }
      });
    });

    rootEl.querySelectorAll("[data-play-sermon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        playingVideoId = btn.dataset.playSermon;
        render();
      });
    });

    rootEl.querySelectorAll("[data-pick-sermon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const vid = btn.dataset.pickSermon;
        selectedVideoByChurch[activeChurch] = vid;
        playingVideoId = "";
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    rootEl.querySelectorAll("[data-edit-sermon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (currentSermon && currentSermon.videoId === btn.dataset.editSermon) {
          openAddModal(currentSermon);
        }
      });
    });

    const audioBtn = document.getElementById("playSermonAudioBtn");
    if (audioBtn && currentSermon && currentSermon.audioUrl) {
      audioBtn.addEventListener("click", () => {
        if (typeof onPlaySermonAudio === "function") {
          onPlaySermonAudio({
            videoId: currentSermon.videoId,
            title: currentSermon.title,
            preacher: currentSermon.preacher,
            churchName: currentSermon.churchName,
            audioUrl: currentSermon.audioUrl
          });
        }
      });
    }

    const shareBtn = document.getElementById("shareSermonGraceBtn");
    if (shareBtn && currentSermon) {
      shareBtn.addEventListener("click", () => {
        if (typeof onShareGraceFromSermon === "function") {
          onShareGraceFromSermon({
            videoId: currentSermon.videoId,
            title: currentSermon.title,
            churchName: currentSermon.churchName,
            churchKey: currentSermon.churchKey,
            passageRef: currentSermon.passageRef || ""
          });
        }
      });
    }

    rootEl.querySelectorAll("[data-jump-grace]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onGoGraceTab === "function") onGoGraceTab();
      });
    });

    const commentForm = document.getElementById("sermonCommentForm");
    if (commentForm && currentSermon) {
      commentForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!state.currentUser || !state.member) {
          showToast("로그인 후 댓글을 남길 수 있어요.");
          return;
        }
        const input = document.getElementById("sermonCommentInput");
        const content = input ? input.value.trim() : "";
        if (!content) return;
        const submit = commentForm.querySelector(".feed-comment-submit");
        if (submit) submit.disabled = true;
        const created = await addSermonComment({
          videoId: currentSermon.videoId,
          churchKey: currentSermon.churchKey,
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          content
        });
        if (submit) submit.disabled = false;
        if (created) {
          const prev = commentsByVideo.get(currentSermon.videoId) || [];
          commentsByVideo.set(currentSermon.videoId, [...prev, created]);
          render();
          if (typeof onSermonChanged === "function") onSermonChanged();
        } else {
          showToast("댓글 등록에 실패했습니다.");
        }
      });
    }

    rootEl.querySelectorAll("[data-del-scomment]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const cid = btn.dataset.delScomment;
        const vid = btn.dataset.scommentVid;
        const ok = await deleteSermonComment(cid);
        if (ok) {
          const prev = commentsByVideo.get(vid) || [];
          commentsByVideo.set(
            vid,
            prev.filter((c) => c.id !== cid)
          );
          render();
          if (typeof onSermonChanged === "function") onSermonChanged();
        } else {
          showToast("댓글 삭제에 실패했습니다.");
        }
      });
    });
  }

  // Modal bindings
  if (churchSelect) {
    churchSelect.addEventListener("change", () => {
      if (!editingManualEntry && preacherInput && !preacherInput.value.trim()) {
        preacherInput.value = DEFAULT_PREACHERS[churchSelect.value] || "";
      }
    });
  }

  if (cancelBtn) cancelBtn.addEventListener("click", closeAddModal);
  if (addModal) {
    addModal.addEventListener("click", (e) => {
      if (e.target === addModal) closeAddModal();
    });
  }

  if (deleteEntryBtn) {
    deleteEntryBtn.addEventListener("click", async () => {
      if (!editingManualEntry || isSubmitting) return;
      const confirmed = await showConfirmDialog({
        title: "설교 삭제",
        message: "직접 등록한 이 설교 항목을 삭제할까요?",
        confirmText: "삭제",
        danger: true
      });
      if (!confirmed) return;
      isSubmitting = true;
      deleteEntryBtn.disabled = true;
      try {
        const ok = await deleteSermonEntry(editingManualEntry.id);
        if (ok) {
          addModal.hidden = true;
          editingManualEntry = null;
          if (urlInput) urlInput.disabled = false;
          showToast("삭제했습니다.");
          await loadCatalog({ force: true });
          if (typeof onSermonChanged === "function") onSermonChanged();
        } else {
          setError("삭제에 실패했습니다.");
        }
      } finally {
        isSubmitting = false;
        deleteEntryBtn.disabled = false;
      }
    });
  }

  if (submitBtn) {
    submitBtn.addEventListener("click", async () => {
      if (isSubmitting) return;
      if (!state.currentUser || !state.member) {
        setError("로그인이 필요합니다.");
        return;
      }
      const vid = parseVideoIdInput(urlInput ? urlInput.value : "");
      const title = titleInput ? titleInput.value.trim() : "";
      const churchKey = churchSelect ? churchSelect.value : "custom";
      const preacher = preacherInput ? preacherInput.value.trim() : "";
      const passageRef = passageInput ? passageInput.value.trim() : "";
      const sermonDate = (dateInput && dateInput.value) || null;
      const note = noteInput ? noteInput.value.trim() : "";

      if (!vid) {
        setError("올바른 유튜브 설교 링크(youtube.com 또는 youtu.be)를 입력해 주세요.");
        return;
      }
      if (!title) {
        setError("설교 제목을 입력해 주세요.");
        return;
      }

      isSubmitting = true;
      submitBtn.disabled = true;
      setError("");

      try {
        await upsertSermonEntry({
          videoId: vid,
          churchKey,
          title,
          preacher: preacher || DEFAULT_PREACHERS[churchKey] || "",
          passageRef,
          sermonDate,
          note,
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member)
        });
        editingManualEntry = null;
        if (urlInput) urlInput.disabled = false;
        addModal.hidden = true;
        activeChurch = churchKey;
        selectedVideoByChurch[churchKey] = vid;
        showToast("설교 말씀을 저장했습니다.");
        await loadCatalog({ force: true });
        if (typeof onSermonChanged === "function") onSermonChanged();
      } catch (err) {
        setError((err && err.message) || "저장 중 오류가 발생했습니다.");
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
      }
    });
  }

  function openVideo(videoId, preferredChurch = "") {
    const catalog = state.sermonCatalog || { werye: [], bundang: [], custom: [] };
    let foundChurch = preferredChurch;
    if (!foundChurch || !(catalog[foundChurch] || []).some((s) => s.videoId === videoId)) {
      for (const ck of ["werye", "bundang", "custom"]) {
        if ((catalog[ck] || []).some((s) => s.videoId === videoId)) {
          foundChurch = ck;
          break;
        }
      }
    }
    if (foundChurch) {
      activeChurch = foundChurch;
      if (videoId) selectedVideoByChurch[foundChurch] = videoId;
    }
    playingVideoId = "";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function getCommentCount(videoId) {
    return (commentsByVideo.get(videoId) || []).length + (gracesByVideo.get(videoId) || []).length;
  }

  return {
    render,
    refresh: () => loadCatalog({ force: true }),
    loadCatalog,
    openVideo,
    openAddModal,
    closeAddModal,
    getCommentCount
  };
}
