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
} from "./utils.js?v=23";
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
} from "./supabaseSync.js?v=23";

const CHURCH_LABELS = {
  werye: "WE濡援먰쉶",
  bundang: "遺꾨떦?곕━援먰쉶",
  custom: "異붿쿇 留먯?"
};

const DEFAULT_PREACHERS = {
  werye: "?μ꽦誘??댁엫紐⑹궗",
  bundang: "?댁갔??紐⑹궗",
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
            churchName: CHURCH_LABELS[churchKey] || "異붿쿇 留먯?",
            serviceType: churchKey === "custom" ? `${m.author_name || "?뺤젣"} 異붿쿇` : "二쇱씪?ㅺ탳",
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
      showToast("濡쒓렇?????ㅺ탳 留곹겕瑜?異붽??섍굅???섏젙?????덉뼱??");
      return;
    }
    setError("");
    editingManualEntry = sermonToEdit && sermonToEdit.manualEntry ? sermonToEdit.manualEntry : null;
    const isEdit = Boolean(sermonToEdit);

    if (modalTitleEl) {
      modalTitleEl.textContent = isEdit ? "?ㅺ탳 ?뺣낫 蹂댁젙 쨌 ?섏젙" : "?ㅺ탳 쨌 留먯? 留곹겕 異붽?";
    }
    if (submitBtn) {
      submitBtn.textContent = isEdit ? "?섏젙 ??? : "?ㅺ탳 ?깅줉?섍린";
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
          <p class="sixbro-empty-title">?ㅺ탳 留먯???遺덈윭?ㅺ퀬 ?덉뒿?덈떎</p>
          <p class="sixbro-empty-desc">?좎떆留?湲곕떎??二쇱떆嫄곕굹 ???? 留곹겕 異붽??숇줈 吏곸젒 ?깅줉?????덉뼱??</p>
        </div>
      `;
    }

    const uid = state.currentUser && state.currentUser.id;
    const isPlaying = playingVideoId === sermon.videoId;
    const dateText = sermon.sermonDate ? formatKoreanEventDate(sermon.sermonDate) : "";
    const serviceBadge = sermon.serviceType || "二쇱씪?ㅺ탳";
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
          <button type="button" class="sermon-thumb-stage" data-play-sermon="${escapeHtml(sermon.videoId)}" aria-label="${escapeHtml(sermon.title)} ?곸긽 ?ъ깮">
            <img src="${escapeHtml(sermon.thumbnailUrl)}" alt="${escapeHtml(sermon.title)}" decoding="async" />
            <span class="sermon-thumb-scrim" aria-hidden="true"></span>
            <span class="sermon-thumb-badge">${escapeHtml(sermon.churchName)} 쨌 ${escapeHtml(serviceBadge)}</span>
            <span class="sermon-play-pill">${ICON_PLAY}<span>?ㅺ탳 ?ъ깮</span></span>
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
                      <span class="sermon-linked-tag">????섎닎</span>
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
                    ${canDel ? `<button type="button" class="feed-comment-del-btn" data-del-scomment="${escapeHtml(c.id)}" data-scomment-vid="${escapeHtml(sermon.videoId)}">??젣</button>` : ""}
                  </li>
                `;
              })
              .join("")}
          </ul>
        `
      : `<p class="feed-comments-empty">留먯????ｊ퀬 ??우? ??以??뚭컧??泥??볤?濡??섎닠蹂댁꽭??</p>`;

    return `
      <article class="paper-card sermon-featured-card">
        ${playerHtml}

        <div class="sermon-featured-body">
          <div class="sermon-meta-top">
            <span class="sermon-date-preacher">
              ${dateText ? `${escapeHtml(dateText)} 쨌 ` : ""}${escapeHtml(sermon.preacher || sermon.churchName)}
            </span>
            <button type="button" class="sermon-edit-meta-btn" data-edit-sermon="${escapeHtml(sermon.videoId)}">?뺣낫 ?섏젙</button>
          </div>

          <h3 class="sermon-featured-title">${escapeHtml(sermon.title)}</h3>

          ${sermon.passageRef ? `
            <div class="sermon-passage-row">
              <span class="sermon-passage-pill">${escapeHtml(sermon.passageRef)}</span>
              <a href="${escapeHtml(bskoreaUrl)}" target="_blank" rel="noopener noreferrer" class="sermon-bible-link">
                蹂몃Ц ?쎄린 (媛쒖뿭媛쒖젙) ??              </a>
            </div>
          ` : ""}

          ${sermon.note ? `<p class="sermon-recommender-note">${escapeHtml(sermon.note)}</p>` : ""}

          ${sermon.audioUrl ? `
            <button type="button" id="playSermonAudioBtn" class="sermon-audio-btn${isAudioPlaying ? " is-playing" : ""}">
              ${isAudioPlaying ? ICON_PAUSE : ICON_HEADPHONE}
              <span>${isAudioPlaying ? "?뚯꽦 ?쇱떆?뺤?" : isAudioActive ? "?뚯꽦 ?댁뼱?ｊ린" : "?뚯꽦 ?ｊ린 (?붾㈃ 爰쇱쭚 媛??"}</span>
            </button>
          ` : ""}

          <div class="sermon-action-row">
            <button type="button" id="shareSermonGraceBtn" class="sermon-share-grace-btn">
              ${ICON_SPARK}<span>??留먯??쇰줈 ????섎늻湲?/span>
            </button>
            <a href="https://www.youtube.com/watch?v=${encodeURIComponent(sermon.videoId)}" target="_blank" rel="noopener noreferrer" class="sermon-yt-ext-btn" title="?좏뒠釉??깆뿉???닿린">
              YouTube ??            </a>
          </div>
        </div>

        <div class="sermon-thread-section">
          <div class="sermon-thread-head">
            <span class="sermon-thread-title">?섎늿 ???쨌 ?볤?</span>
            <span class="sermon-thread-count">???${linkedGraces.length} 쨌 ?볤? ${comments.length}</span>
          </div>

          ${gracesHtml}
          ${commentsHtml}

          <form id="sermonCommentForm" class="feed-comment-form" data-sermon-vid="${escapeHtml(sermon.videoId)}">
            <input type="text" id="sermonCommentInput" class="feed-comment-input" placeholder="??以???쒕? ?④꺼蹂댁꽭?? maxlength="400" aria-label="?ㅺ탳 ?볤? ?낅젰" />
            <button type="submit" class="feed-comment-submit">?깅줉</button>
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
          <span class="home-section-label">理쒓렐 二쇱씪?ㅺ탳 쨌 留먯? 紐⑸줉</span>
          <span class="prayer-section-count">${others.length}??/span>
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
                    <span class="sermon-archive-play" aria-hidden="true">??/span>
                  </div>
                  <div class="sermon-archive-info">
                    <div class="sermon-archive-meta">
                      <span>${escapeHtml(s.sermonDate ? formatShortDate(s.sermonDate) : s.serviceType || "")}</span>
                      ${s.passageRef ? `<span>쨌 ${escapeHtml(s.passageRef)}</span>` : ""}
                      ${totalCount > 0 ? `<span class="sermon-archive-count">?섎닎 ${totalCount}</span>` : ""}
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
          <h2 class="tab-hero-title">?ㅺ탳 留먯?</h2>
          <p class="tab-hero-sub">WE濡援먰쉶? 遺꾨떦?곕━援먰쉶 留먯????④퍡 ?ｊ퀬 ?섎닠??/p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openSermonAddBtn" class="tab-hero-cta is-gold">+ 留곹겕 異붽?</button>
        </div>
      </div>

      <div class="sermon-church-switch${hasCustom ? " is-three" : ""}" role="tablist" aria-label="援먰쉶蹂??ㅺ탳 ?좏깮">
        <button type="button" class="sermon-church-tab${activeChurch === "werye" ? " is-active" : ""}" data-sermon-church="werye" role="tab" aria-selected="${activeChurch === "werye"}">
          <strong>WE濡援먰쉶</strong>
          <span>?μ꽦誘?紐⑹궗</span>
        </button>
        <button type="button" class="sermon-church-tab${activeChurch === "bundang" ? " is-active" : ""}" data-sermon-church="bundang" role="tab" aria-selected="${activeChurch === "bundang"}">
          <strong>遺꾨떦?곕━援먰쉶</strong>
          <span>?댁갔??紐⑹궗</span>
        </button>
        ${hasCustom ? `
          <button type="button" class="sermon-church-tab${activeChurch === "custom" ? " is-active" : ""}" data-sermon-church="custom" role="tab" aria-selected="${activeChurch === "custom"}">
            <strong>異붿쿇 留먯?</strong>
            <span>${catalog.custom.length}??/span>
          </button>
        ` : ""}
      </div>

      ${isLoading && !currentSermon
        ? `<div class="paper-card skel-card" aria-busy="true" aria-label="?ㅺ탳 留먯? 遺덈윭?ㅻ뒗 以?>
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
          showToast("濡쒓렇?????볤????④만 ???덉뼱??");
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
          showToast("?볤? ?깅줉???ㅽ뙣?덉뒿?덈떎.");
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
          showToast("?볤? ??젣???ㅽ뙣?덉뒿?덈떎.");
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
        title: "?ㅺ탳 ??젣",
        message: "吏곸젒 ?깅줉?????ㅺ탳 ??ぉ????젣?좉퉴??",
        confirmText: "??젣",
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
          showToast("??젣?덉뒿?덈떎.");
          await loadCatalog({ force: true });
          if (typeof onSermonChanged === "function") onSermonChanged();
        } else {
          setError("??젣???ㅽ뙣?덉뒿?덈떎.");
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
        setError("濡쒓렇?몄씠 ?꾩슂?⑸땲??");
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
        setError("?щ컮瑜??좏뒠釉??ㅺ탳 留곹겕(youtube.com ?먮뒗 youtu.be)瑜??낅젰??二쇱꽭??");
        return;
      }
      if (!title) {
        setError("?ㅺ탳 ?쒕ぉ???낅젰??二쇱꽭??");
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
        showToast("?ㅺ탳 留먯?????ν뻽?듬땲??");
        await loadCatalog({ force: true });
        if (typeof onSermonChanged === "function") onSermonChanged();
      } catch (err) {
        setError((err && err.message) || "???以??ㅻ쪟媛 諛쒖깮?덉뒿?덈떎.");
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
