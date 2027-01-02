import {
  escapeHtml,
  formatRelativeTime,
  formatShortDate,
  getInitials,
  extractYoutubeVideoId,
  parseSafeWebUrl,
  formatNamesSummary,
  showToast,
  showConfirmDialog
} from "./utils.js?v=24";
import {
  getUserDisplayName,
  fetchGracePosts,
  createGracePost,
  updateGracePost,
  deleteGracePost,
  deleteMediaFiles,
  toggleGraceReaction,
  addGraceComment,
  deleteGraceComment,
  uploadMediaFile,
  createSignedMediaUrls
} from "./supabaseSync.js?v=24";

const ICON_EMPTY_GRACE = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"></path><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"></path></svg>`;

const GRACE_CATEGORIES = [
  { key: "all", label: "전체" },
  { key: "qt", label: "#QT" },
  { key: "worship", label: "#찬양" },
  { key: "word", label: "#말씀" },
  { key: "church", label: "#교회" },
  { key: "family", label: "#가정" },
  { key: "work", label: "#직장" }
];

const CATEGORY_LABELS = {
  qt: "QT",
  worship: "찬양",
  word: "말씀",
  church: "교회",
  family: "가정",
  work: "직장"
};

const MOOD_OPTIONS = [
  { key: "감사", emoji: "😊" },
  { key: "평안", emoji: "🕊️" },
  { key: "도전", emoji: "🔥" },
  { key: "위로", emoji: "💛" },
  { key: "기대", emoji: "✨" },
  { key: "슬픔", emoji: "😢" }
];

const REACTION_TYPES = [
  { key: "amen", emoji: "🙏", label: "아멘" },
  { key: "grace", emoji: "❤️", label: "은혜돼요" },
  { key: "inspired", emoji: "🔥", label: "도전받아요" }
];

export function createGraceModule(state, callbacks = {}) {
  const {
    onOpenLightbox = null,
    onGraceChanged = null,
    onModalOpened = null,
    onOpenSermonVideo = null
  } = callbacks;
  const rootEl = document.getElementById("graceRoot");

  // Write modal elements
  const writeModal = document.getElementById("graceWriteModal");
  const writeTitleEl = document.getElementById("graceWriteTitle");
  const sermonCiteBar = document.getElementById("graceSermonCiteBar");
  const sermonCiteText = document.getElementById("graceSermonCiteText");
  const sermonCiteClearBtn = document.getElementById("graceSermonCiteClearBtn");
  const catChipsWrap = document.getElementById("graceModalCatChips");
  const moodChipsWrap = document.getElementById("graceModalMoodChips");
  const contentInput = document.getElementById("graceContentInput");
  const photoInput = document.getElementById("gracePhotoInput");
  const linkToggleBtn = document.getElementById("graceLinkToggleBtn");
  const linkInputWrap = document.getElementById("graceLinkInputWrap");
  const linkInput = document.getElementById("graceLinkInput");
  const mediaPreviewWrap = document.getElementById("graceMediaPreview");
  const errorBox = document.getElementById("graceWriteError");
  const cancelBtn = document.getElementById("graceWriteCancelBtn");
  const submitBtn = document.getElementById("graceWriteSubmitBtn");

  let activeFilter = "all";
  let posts = [];
  let signedUrls = {};
  let isLoading = false;
  let isSubmitting = false;
  const openCommentsIds = new Set();

  // Draft attachments
  let editingPostId = null;
  let editingExistingMedia = []; // kept existing image/video objects
  let removedExistingPaths = []; // paths deleted on save
  let draftCategory = "word";
  let draftMood = "";
  let draftSermon = null; // { videoId, title, churchName }
  let draftPhotos = []; // File[]
  let draftPhotoPreviewUrls = [];

  function renderSermonCiteBar() {
    if (!sermonCiteBar || !sermonCiteText) return;
    if (!draftSermon || !draftSermon.videoId) {
      sermonCiteBar.hidden = true;
      sermonCiteText.textContent = "";
      return;
    }
    const label = `${draftSermon.churchName ? `${draftSermon.churchName} · ` : ""}${draftSermon.title || "설교 말씀"}`;
    sermonCiteText.textContent = label;
    sermonCiteBar.hidden = false;
  }

  function getMemberColor(userId) {
    const m = (state.members || []).find((x) => x.user_id === userId);
    return (m && m.avatar_color) || "#1B2A4A";
  }

  function setError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg || "";
    errorBox.hidden = !msg;
  }

  function setLinkWrapOpen(isOpen) {
    if (linkInputWrap) linkInputWrap.hidden = !isOpen;
    if (linkToggleBtn) {
      linkToggleBtn.classList.toggle("is-active", isOpen);
      linkToggleBtn.setAttribute("aria-expanded", String(isOpen));
    }
  }

  function clearDraftPreviews() {
    draftPhotoPreviewUrls.forEach((u) => {
      try { URL.revokeObjectURL(u); } catch { /* ignore */ }
    });
    draftPhotoPreviewUrls = [];
    draftPhotos = [];
    editingExistingMedia = [];
    removedExistingPaths = [];
    draftSermon = null;
    renderSermonCiteBar();
    if (photoInput) photoInput.value = "";
    if (linkInput) linkInput.value = "";
    setLinkWrapOpen(false);
  }

  function renderModalDraftChips() {
    if (catChipsWrap) {
      catChipsWrap.innerHTML = GRACE_CATEGORIES.filter((c) => c.key !== "all")
        .map(
          (c) => `
            <button type="button" class="sixbro-chip${draftCategory === c.key ? " is-active" : ""}" data-draft-cat="${c.key}">
              ${escapeHtml(c.label)}
            </button>`
        )
        .join("");
      catChipsWrap.querySelectorAll("[data-draft-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          draftCategory = btn.dataset.draftCat;
          renderModalDraftChips();
        });
      });
    }
    if (moodChipsWrap) {
      moodChipsWrap.innerHTML = MOOD_OPTIONS.map(
        (m) => `
          <button type="button" class="sixbro-chip is-mood${draftMood === m.key ? " is-active" : ""}" data-draft-mood="${m.key}">
            ${m.emoji} ${escapeHtml(m.key)}
          </button>`
      ).join("");
      moodChipsWrap.querySelectorAll("[data-draft-mood]").forEach((btn) => {
        btn.addEventListener("click", () => {
          draftMood = draftMood === btn.dataset.draftMood ? "" : btn.dataset.draftMood;
          renderModalDraftChips();
        });
      });
    }
  }

  function renderMediaPreview() {
    if (!mediaPreviewWrap) return;
    const parts = [];
    editingExistingMedia.forEach((m, idx) => {
      if (m.type === "image" && m.path && signedUrls[m.path]) {
        parts.push(`
          <div class="draft-media-thumb">
            <img src="${escapeHtml(signedUrls[m.path])}" alt="기존 사진 ${idx + 1}" />
            <button type="button" class="draft-media-remove" data-rm-existing="${idx}" aria-label="사진 제거">✕</button>
          </div>
        `);
      } else if (m.type === "video" && m.path) {
        parts.push(`
          <div class="draft-media-file-pill">
            <span>🎬 ${escapeHtml(m.name || "첨부 동영상")}</span>
            <button type="button" class="draft-file-remove" data-rm-existing="${idx}" aria-label="동영상 제거">✕</button>
          </div>
        `);
      }
    });
    draftPhotoPreviewUrls.forEach((url, idx) => {
      parts.push(`
        <div class="draft-media-thumb">
          <img src="${url}" alt="첨부 사진 ${idx + 1}" />
          <button type="button" class="draft-media-remove" data-rm-photo="${idx}" aria-label="사진 제거">✕</button>
        </div>
      `);
    });
    const rawLink = linkInput ? linkInput.value.trim() : "";
    const parsedLink = rawLink ? parseSafeWebUrl(rawLink) : null;
    const ytId = parsedLink ? extractYoutubeVideoId(parsedLink.url) : "";
    if (ytId) {
      parts.push(`
        <div class="draft-yt-preview">
          <img src="https://img.youtube.com/vi/${ytId}/hqdefault.jpg" alt="유튜브 썸네일" />
          <div class="draft-yt-meta">
            <strong>유튜브 영상이 연결되었어요</strong>
            <span>피드에서 바로 재생할 수 있어요</span>
          </div>
          <button type="button" class="draft-file-remove" id="rmDraftLinkBtn" aria-label="링크 제거">✕</button>
        </div>
      `);
    } else if (parsedLink) {
      parts.push(`
        <div class="draft-link-preview">
          <span class="draft-link-icon" aria-hidden="true">🔗</span>
          <div class="draft-link-meta">
            <strong>${escapeHtml(parsedLink.host)}</strong>
            <span>${escapeHtml(parsedLink.label)}</span>
          </div>
          <button type="button" class="draft-file-remove" id="rmDraftLinkBtn" aria-label="링크 제거">✕</button>
        </div>
      `);
    }
    mediaPreviewWrap.innerHTML = parts.join("");
    mediaPreviewWrap.hidden = parts.length === 0;

    mediaPreviewWrap.querySelectorAll("[data-rm-existing]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.rmExisting);
        const [removed] = editingExistingMedia.splice(idx, 1);
        if (removed && removed.path) removedExistingPaths.push(removed.path);
        renderMediaPreview();
      });
    });
    mediaPreviewWrap.querySelectorAll("[data-rm-photo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.rmPhoto);
        try { URL.revokeObjectURL(draftPhotoPreviewUrls[idx]); } catch { /* ignore */ }
        draftPhotos.splice(idx, 1);
        draftPhotoPreviewUrls.splice(idx, 1);
        renderMediaPreview();
      });
    });
    const rmLinkBtn = document.getElementById("rmDraftLinkBtn");
    if (rmLinkBtn) {
      rmLinkBtn.addEventListener("click", () => {
        if (linkInput) linkInput.value = "";
        renderMediaPreview();
      });
    }
  }

  function openWriteModal(opts = {}) {
    if (!writeModal) return;
    if (!state.currentUser || !state.member) {
      showToast("로그인 후 은혜 나눔을 작성할 수 있어요.");
      return;
    }
    editingPostId = null;
    if (writeTitleEl) writeTitleEl.textContent = "은혜 나누기";
    if (submitBtn) submitBtn.textContent = "은혜 올리기";
    clearDraftPreviews();

    const sermonCtx = opts && opts.sermonContext;
    if (sermonCtx && sermonCtx.videoId) {
      draftSermon = {
        videoId: sermonCtx.videoId,
        title: sermonCtx.title || "설교 말씀",
        churchName: sermonCtx.churchName || ""
      };
      draftCategory = "word";
    } else if (opts && opts.defaultCategory) {
      draftCategory = opts.defaultCategory;
    } else {
      draftCategory = activeFilter !== "all" ? activeFilter : "word";
    }
    draftMood = (opts && opts.defaultMood) || "";
    renderSermonCiteBar();

    if (contentInput) contentInput.value = (opts && opts.prefillText) || "";
    setError("");
    renderModalDraftChips();
    renderMediaPreview();
    writeModal.hidden = false;
    if (typeof onModalOpened === "function") onModalOpened();
    if (contentInput) contentInput.focus();
  }

  function openEditModal(post) {
    if (!writeModal || !post) return;
    if (!state.currentUser || !state.member) return;
    clearDraftPreviews();
    editingPostId = post.id;
    if (writeTitleEl) writeTitleEl.textContent = "은혜 나눔 수정";
    if (submitBtn) submitBtn.textContent = "수정 저장";
    draftCategory = post.category || "word";
    draftMood = post.mood || "";
    if (post.sermon_video_id) {
      draftSermon = {
        videoId: post.sermon_video_id,
        title: post.sermon_title || "설교 말씀",
        churchName: post.sermon_church || ""
      };
    }
    renderSermonCiteBar();
    const existing = Array.isArray(post.media_items) ? post.media_items : [];
    editingExistingMedia = existing
      .filter((m) => m && (m.type === "image" || m.type === "video") && m.path)
      .map((m) => ({ ...m }));
    const existingLink = existing.find((m) => m && (m.type === "youtube" || m.type === "link") && m.url);
    if (existingLink && linkInput) {
      linkInput.value = existingLink.url;
      setLinkWrapOpen(true);
    }
    if (contentInput) contentInput.value = post.content || "";
    setError("");
    renderModalDraftChips();
    renderMediaPreview();
    writeModal.hidden = false;
    if (typeof onModalOpened === "function") onModalOpened();
    if (contentInput) contentInput.focus();
  }

  function closeWriteModal() {
    if (!writeModal || isSubmitting) return;
    editingPostId = null;
    clearDraftPreviews();
    writeModal.hidden = true;
  }

  async function refresh() {
    if (!state.currentUser || !state.member) {
      posts = [];
      render();
      return;
    }
    isLoading = true;
    render();
    try {
      const fetched = await fetchGracePosts({ category: activeFilter });
      const paths = [];
      fetched.forEach((p) => {
        (p.media_items || []).forEach((m) => {
          if (m && (m.type === "image" || m.type === "video") && m.path) paths.push(m.path);
        });
      });
      const urlMap = paths.length ? await createSignedMediaUrls(paths) : {};
      signedUrls = { ...signedUrls, ...urlMap };
      posts = fetched;
    } finally {
      isLoading = false;
      render();
    }
  }

  function renderPostMediaHtml(post) {
    const items = post.media_items || [];
    if (!items.length) return "";
    const images = items.filter((m) => m.type === "image" && m.path && signedUrls[m.path]);
    const videos = items.filter((m) => m.type === "video" && m.path && signedUrls[m.path]);
    const youtubes = items.filter((m) => m.type === "youtube" && m.videoId);
    const links = items.filter((m) => m.type === "link" && m.url);

    const blocks = [];
    if (images.length) {
      const gridCls = images.length === 1 ? "is-single" : images.length === 2 ? "is-two" : "is-multi";
      blocks.push(`
        <div class="post-media-grid ${gridCls}">
          ${images
            .map(
              (img, idx) => `
              <button type="button" class="post-media-tile" data-lb-post="${escapeHtml(post.id)}" data-lb-idx="${idx}" aria-label="사진 크게 보기">
                <img src="${escapeHtml(signedUrls[img.path])}" alt="${escapeHtml(post.author_name)}님이 올린 사진" loading="lazy" />
              </button>`
            )
            .join("")}
        </div>
      `);
    }
    videos.forEach((vid) => {
      blocks.push(`
        <div class="post-video-wrap">
          <video controls playsinline preload="metadata" src="${escapeHtml(signedUrls[vid.path])}"></video>
        </div>
      `);
    });
    youtubes.forEach((yt) => {
      const vidId = encodeURIComponent(yt.videoId);
      blocks.push(`
        <div class="post-youtube-wrap">
          <iframe src="https://www.youtube-nocookie.com/embed/${vidId}" title="유튜브 영상" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
        </div>
      `);
    });
    links.forEach((lnk) => {
      const safe = parseSafeWebUrl(lnk.url);
      if (!safe) return;
      const host = lnk.host || safe.host;
      const label = lnk.label || safe.label;
      blocks.push(`
        <a class="post-link-card" href="${escapeHtml(safe.url)}" target="_blank" rel="noopener noreferrer">
          <span class="post-link-icon" aria-hidden="true">🔗</span>
          <span class="post-link-body">
            <strong class="post-link-host">${escapeHtml(host)}</strong>
            <span class="post-link-url">${escapeHtml(label)}</span>
          </span>
          <span class="post-link-arrow" aria-hidden="true">↗</span>
        </a>
      `);
    });
    return blocks.join("");
  }

  function renderPostCardHtml(post) {
    const uid = state.currentUser && state.currentUser.id;
    const isMine = uid && post.user_id === uid;
    const catLabel = CATEGORY_LABELS[post.category] || "은혜 나눔";
    const moodObj = MOOD_OPTIONS.find((m) => m.key === post.mood);
    const timeText = post.category === "qt" && post.qt_date
      ? `${formatShortDate(post.qt_date)} 묵상`
      : formatRelativeTime(post.created_at);
    const reactions = post.reactions || [];
    const comments = post.comments || [];
    const isCommentsOpen = openCommentsIds.has(post.id);
    const avatarBg = getMemberColor(post.user_id);

    const reactorNames = [...new Set(reactions.map((r) => r.user_name).filter(Boolean))];
    const reactorSummary = reactorNames.length
      ? formatNamesSummary(reactorNames, "함께 공감했어요")
      : "";

    return `
      <article class="paper-card sixbro-feed-card" data-post-id="${escapeHtml(post.id)}">
        <div class="feed-card-head">
          <div class="feed-author-row">
            <span class="member-avatar" style="background:${escapeHtml(avatarBg)};" aria-hidden="true">${escapeHtml(getInitials(post.author_name))}</span>
            <div class="feed-author-meta">
              <strong class="feed-author-name">${escapeHtml(post.author_name)}</strong>
              <span class="feed-time">${escapeHtml(timeText)}</span>
            </div>
          </div>
          <div class="feed-head-right">
            <span class="feed-cat-pill is-${escapeHtml(post.category)}">${escapeHtml(catLabel)}</span>
            ${moodObj ? `<span class="feed-mood-pill">${moodObj.emoji} ${escapeHtml(moodObj.key)}</span>` : ""}
          </div>
        </div>

        ${post.sermon_video_id ? `
          <button type="button" class="grace-sermon-cite-card" data-open-sermon-vid="${escapeHtml(post.sermon_video_id)}">
            <span class="grace-sermon-cite-play" aria-hidden="true">▶</span>
            <span class="grace-sermon-cite-body">
              <span class="grace-sermon-cite-church">${escapeHtml(post.sermon_church || "설교 말씀")}</span>
              <strong class="grace-sermon-cite-title">${escapeHtml(post.sermon_title || "설교 말씀 보러 가기")}</strong>
            </span>
            <span class="grace-sermon-cite-arrow" aria-hidden="true">›</span>
          </button>` : ""}

        ${post.verse_text ? `
          <div class="grace-verse-card">
            ${post.verse_ref ? `<span class="grace-verse-ref">${escapeHtml(post.verse_ref)}</span>` : ""}
            <p class="grace-verse-text">${escapeHtml(post.verse_text)}</p>
          </div>` : ""}

        <p class="feed-body-text">${escapeHtml(post.content)}</p>

        ${renderPostMediaHtml(post)}

        ${reactorSummary ? `<p class="feed-reactor-summary">${escapeHtml(reactorSummary)}</p>` : ""}

        <div class="feed-reactions-row">
          ${REACTION_TYPES.map((rt) => {
            const matched = reactions.filter((r) => r.reaction_type === rt.key);
            const active = uid && matched.some((r) => r.user_id === uid);
            return `
              <button type="button" class="feed-react-btn${active ? " is-active" : ""}" data-react-post="${escapeHtml(post.id)}" data-react-type="${rt.key}" aria-pressed="${Boolean(active)}">
                <span>${rt.emoji}</span>
                <span>${rt.label}</span>
                <strong>${matched.length}</strong>
              </button>`;
          }).join("")}
        </div>

        <div class="feed-footer-bar">
          <button type="button" class="feed-comment-toggle-btn" data-toggle-comments="${escapeHtml(post.id)}" aria-expanded="${isCommentsOpen}">
            💬 댓글 ${comments.length}
          </button>
          ${isMine ? `
            <div class="feed-owner-actions">
              <button type="button" class="feed-edit-btn" data-edit-post="${escapeHtml(post.id)}">수정</button>
              <button type="button" class="feed-delete-btn" data-del-post="${escapeHtml(post.id)}">삭제</button>
            </div>` : ""}
        </div>

        ${isCommentsOpen ? `
          <div class="feed-comments-panel">
            ${comments.length ? `
              <ul class="feed-comments-list">
                ${comments
                  .map((c) => {
                    const canDel = uid && c.user_id === uid;
                    return `
                      <li class="feed-comment-item">
                        <div class="feed-comment-main">
                          <strong>${escapeHtml(c.author_name)}</strong>
                          <span class="feed-comment-time">${escapeHtml(formatRelativeTime(c.created_at))}</span>
                          <p>${escapeHtml(c.content)}</p>
                        </div>
                        ${canDel ? `<button type="button" class="feed-comment-del-btn" data-del-comment="${escapeHtml(c.id)}" data-comment-post="${escapeHtml(post.id)}" aria-label="댓글 삭제">삭제</button>` : ""}
                      </li>`;
                  })
                  .join("")}
              </ul>` : `<p class="feed-comments-empty">따뜻한 첫 응원 댓글을 남겨보세요.</p>`}
            <form class="feed-comment-form" data-comment-form="${escapeHtml(post.id)}">
              <input type="text" class="feed-comment-input" placeholder="응원과 은혜의 댓글을 적어주세요" maxlength="300" aria-label="댓글 입력" />
              <button type="submit" class="feed-comment-submit">등록</button>
            </form>
          </div>` : ""}
      </article>
    `;
  }

  function render() {
    if (!rootEl) return;
    if (!state.authReady) {
      rootEl.innerHTML = `<div class="paper-card skel-card" aria-busy="true"><div class="skel-line is-short"></div><div class="skel-line is-full"></div><div class="skel-line is-med"></div></div>`;
      return;
    }
    if (!state.currentUser || !state.member) {
      rootEl.innerHTML = `<div class="paper-card"><p class="card-body" style="margin:0;">6bro 멤버 로그인 후 은혜 나눔을 함께할 수 있어요.</p></div>`;
      return;
    }

    const filterChipsHtml = GRACE_CATEGORIES.map(
      (c) => `
        <button type="button" class="sixbro-filter-chip${activeFilter === c.key ? " is-active" : ""}" data-grace-filter="${c.key}">
          ${escapeHtml(c.label)}
        </button>`
    ).join("");

    let bodyHtml = "";
    if (isLoading && !posts.length) {
      bodyHtml = `<div class="paper-card skel-card" aria-busy="true"><div class="skel-line is-short"></div><div class="skel-line is-full"></div><div class="skel-line is-med"></div></div>`;
    } else if (!posts.length) {
      bodyHtml = `
        <div class="paper-card sixbro-empty-card">
          <div class="sixbro-empty-icon-svg" aria-hidden="true">${ICON_EMPTY_GRACE}</div>
          <p class="sixbro-empty-title">아직 나눠진 은혜 글이 없어요</p>
          <p class="sixbro-empty-desc">위 ‘+ 은혜 나누기’ 버튼으로<br />오늘 받은 은혜와 감사를 가볍게 나눠보세요.</p>
        </div>
      `;
    } else {
      bodyHtml = posts.map(renderPostCardHtml).join("");
    }

    rootEl.innerHTML = `
      <div class="tab-hero-banner is-grace">
        <div class="tab-hero-copy">
          <h2 class="tab-hero-title">은혜 나눔</h2>
          <p class="tab-hero-sub">말씀과 일상에서 받은 은혜를 함께 나눠요</p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openGraceWriteBtn" class="tab-hero-cta is-gold">+ 은혜 나누기</button>
        </div>
      </div>

      <div class="sixbro-filter-row-7" role="tablist" aria-label="은혜 나눔 카테고리">
        ${filterChipsHtml}
      </div>

      <div class="sixbro-feed-stack">${bodyHtml}</div>
    `;

    bindEvents();
  }

  function bindEvents() {
    const openBtn = document.getElementById("openGraceWriteBtn");
    if (openBtn) openBtn.addEventListener("click", openWriteModal);

    rootEl.querySelectorAll("[data-grace-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.graceFilter;
        if (next !== activeFilter) {
          activeFilter = next;
          refresh();
        }
      });
    });

    rootEl.querySelectorAll("[data-react-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const postId = btn.dataset.reactPost;
        const rType = btn.dataset.reactType;
        const post = posts.find((p) => p.id === postId);
        if (!post || !state.currentUser) return;
        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        const existingIdx = post.reactions.findIndex(
          (r) => r.user_id === uid && r.reaction_type === rType
        );
        const hasReacted = existingIdx !== -1;

        // Optimistic update
        if (hasReacted) {
          post.reactions.splice(existingIdx, 1);
        } else {
          post.reactions.push({ post_id: postId, user_id: uid, user_name: userName, reaction_type: rType });
        }
        render();

        const ok = await toggleGraceReaction({ postId, userId: uid, userName, reactionType: rType, hasReacted });
        if (!ok) {
          await refresh();
          showToast("반응 처리 중 오류가 발생했습니다.");
        }
      });
    });

    rootEl.querySelectorAll("[data-toggle-comments]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const postId = btn.dataset.toggleComments;
        if (openCommentsIds.has(postId)) openCommentsIds.delete(postId);
        else openCommentsIds.add(postId);
        render();
      });
    });

    rootEl.querySelectorAll("[data-comment-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const postId = form.dataset.commentForm;
        const input = form.querySelector(".feed-comment-input");
        const content = input ? input.value.trim() : "";
        if (!content || !state.currentUser) return;
        const submit = form.querySelector(".feed-comment-submit");
        if (submit) submit.disabled = true;
        const created = await addGraceComment({
          postId,
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          content
        });
        if (submit) submit.disabled = false;
        if (created) {
          const post = posts.find((p) => p.id === postId);
          if (post) {
            post.comments = [...(post.comments || []), created];
          }
          render();
        } else {
          showToast("댓글 등록에 실패했습니다.");
        }
      });
    });

    rootEl.querySelectorAll("[data-del-comment]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const commentId = btn.dataset.delComment;
        const postId = btn.dataset.commentPost;
        const ok = await deleteGraceComment(commentId);
        if (ok) {
          const post = posts.find((p) => p.id === postId);
          if (post) post.comments = (post.comments || []).filter((c) => c.id !== commentId);
          render();
        } else {
          showToast("댓글 삭제에 실패했습니다.");
        }
      });
    });

    rootEl.querySelectorAll("[data-open-sermon-vid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onOpenSermonVideo === "function") {
          onOpenSermonVideo(btn.dataset.openSermonVid);
        }
      });
    });

    rootEl.querySelectorAll("[data-edit-post]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const post = posts.find((p) => p.id === btn.dataset.editPost);
        if (post) openEditModal(post);
      });
    });

    rootEl.querySelectorAll("[data-del-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const postId = btn.dataset.delPost;
        const post = posts.find((p) => p.id === postId);
        if (!post) return;
        const confirmed = await showConfirmDialog({
          title: "은혜 나눔 삭제",
          message: "이 은혜 나눔 글을 삭제할까요?",
          confirmText: "삭제",
          danger: true
        });
        if (!confirmed) return;
        const ok = await deleteGracePost(postId, post.media_items || []);
        if (ok) {
          if (post.category === "qt" && post.qt_date && state.sharedQtDates instanceof Set) {
            state.sharedQtDates.delete(post.qt_date);
          }
          posts = posts.filter((p) => p.id !== postId);
          render();
          showToast("삭제했습니다.");
          if (typeof onGraceChanged === "function") onGraceChanged();
        } else {
          showToast("삭제에 실패했습니다.");
        }
      });
    });

    rootEl.querySelectorAll("[data-lb-post]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const post = posts.find((p) => p.id === btn.dataset.lbPost);
        if (!post || typeof onOpenLightbox !== "function") return;
        const idx = Number(btn.dataset.lbIdx) || 0;
        const imgs = (post.media_items || [])
          .filter((m) => m.type === "image" && m.path && signedUrls[m.path])
          .map((m) => ({ type: "image", url: signedUrls[m.path], path: m.path }));
        if (!imgs.length) return;
        onOpenLightbox({
          items: imgs,
          startIndex: idx,
          title: CATEGORY_LABELS[post.category] || "은혜 나눔",
          caption: post.content,
          authorName: post.author_name,
          dateLabel: formatRelativeTime(post.created_at),
          source: "grace"
        });
      });
    });
  }

  // Write modal bindings
  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const files = Array.from(photoInput.files || []);
      const existingImgCount = editingExistingMedia.filter((m) => m.type === "image").length;
      const remain = Math.max(0, 4 - existingImgCount - draftPhotos.length);
      if (files.length > remain) {
        showToast("사진은 최대 4장까지 첨부할 수 있어요.");
      }
      files.slice(0, remain).forEach((f) => {
        draftPhotos.push(f);
        draftPhotoPreviewUrls.push(URL.createObjectURL(f));
      });
      photoInput.value = "";
      renderMediaPreview();
    });
  }

  if (linkToggleBtn) {
    linkToggleBtn.addEventListener("click", () => {
      const willOpen = linkInputWrap ? linkInputWrap.hidden : false;
      setLinkWrapOpen(willOpen);
      if (willOpen && linkInput) linkInput.focus();
    });
  }

  if (linkInput) {
    linkInput.addEventListener("input", renderMediaPreview);
  }

  if (sermonCiteClearBtn) {
    sermonCiteClearBtn.addEventListener("click", () => {
      draftSermon = null;
      renderSermonCiteBar();
    });
  }

  if (cancelBtn) cancelBtn.addEventListener("click", closeWriteModal);
  if (writeModal) {
    writeModal.addEventListener("click", (e) => {
      if (e.target === writeModal) closeWriteModal();
    });
  }

  if (submitBtn) {
    submitBtn.addEventListener("click", async () => {
      if (isSubmitting) return;
      const content = contentInput ? contentInput.value.trim() : "";
      const rawLink = linkInput ? linkInput.value.trim() : "";
      const parsedLink = rawLink ? parseSafeWebUrl(rawLink) : null;
      const ytId = parsedLink ? extractYoutubeVideoId(parsedLink.url) : "";

      if (!content) {
        setError("나눌 은혜나 감사 내용을 입력해 주세요.");
        return;
      }
      if (rawLink && !parsedLink) {
        setError("올바른 웹 주소(https://...)를 입력해 주세요.");
        return;
      }
      if (!state.currentUser || !state.member) {
        setError("로그인이 필요합니다.");
        return;
      }

      isSubmitting = true;
      submitBtn.disabled = true;
      const origText = submitBtn.textContent;
      setError("");

      try {
        const mediaItems = editingPostId ? [...editingExistingMedia] : [];
        for (let i = 0; i < draftPhotos.length; i += 1) {
          submitBtn.textContent = `사진 올리는 중 (${i + 1}/${draftPhotos.length})...`;
          const uploaded = await uploadMediaFile(draftPhotos[i], {
            section: "grace",
            userId: state.currentUser.id
          });
          mediaItems.push(uploaded);
        }
        if (parsedLink && ytId) {
          mediaItems.push({ type: "youtube", url: parsedLink.url, videoId: ytId });
        } else if (parsedLink) {
          mediaItems.push({
            type: "link",
            url: parsedLink.url,
            host: parsedLink.host,
            label: parsedLink.label
          });
        }

        const wasEdit = Boolean(editingPostId);
        const pathsToDelete = [...removedExistingPaths];
        const sermonVideoId = draftSermon ? draftSermon.videoId : null;
        const sermonTitle = draftSermon ? draftSermon.title : "";
        const sermonChurch = draftSermon ? draftSermon.churchName : "";
        submitBtn.textContent = "저장 중...";
        if (wasEdit) {
          await updateGracePost(editingPostId, {
            category: draftCategory,
            mood: draftMood,
            content,
            mediaItems,
            sermonVideoId,
            sermonTitle,
            sermonChurch
          });
          if (pathsToDelete.length) await deleteMediaFiles(pathsToDelete);
        } else {
          await createGracePost({
            userId: state.currentUser.id,
            authorName: getUserDisplayName(state.currentUser, state.member),
            category: draftCategory,
            mood: draftMood,
            content,
            mediaItems,
            sermonVideoId,
            sermonTitle,
            sermonChurch
          });
        }

        editingPostId = null;
        clearDraftPreviews();
        writeModal.hidden = true;
        showToast(wasEdit ? "은혜 나눔을 수정했습니다." : "은혜 나눔을 올렸습니다! 🙏");
        if (!wasEdit) activeFilter = "all";
        await refresh();
        if (typeof onGraceChanged === "function") onGraceChanged();
      } catch (err) {
        setError((err && err.message) || "업로드 중 오류가 발생했습니다.");
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
      }
    });
  }

  return { render, refresh, openWriteModal, closeWriteModal };
}
