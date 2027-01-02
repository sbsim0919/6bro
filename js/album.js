import {
  escapeHtml,
  formatRelativeTime,
  formatShortDate,
  getTodayLocalIso,
  extractYoutubeVideoId,
  formatFileSize,
  showToast,
  showConfirmDialog
} from "./utils.js?v=23";
import {
  getUserDisplayName,
  fetchAlbumItems,
  createAlbumItem,
  deleteAlbumItem,
  addAlbumComment,
  deleteAlbumComment,
  fetchGracePosts,
  uploadMediaFile,
  createSignedMediaUrls,
  MAX_VIDEO_BYTES
} from "./supabaseSync.js?v=23";

const ICON_EMPTY_ALBUM = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"></rect><circle cx="9" cy="10" r="1.6"></circle><path d="M21 15l-4.5-4.5L6 20"></path></svg>`;

const ALBUM_TAGS = ["紐⑥엫", "?쒖옄?덈젴", "?앹궗/援먯젣", "?섎젴???쇱쇅", "?쇱긽"];

export function createLightboxController(state, callbacks = {}) {
  const { onDeletedAlbumItem = null, onOpened = null } = callbacks;
  const modal = document.getElementById("mediaLightboxModal");
  const closeBtn = document.getElementById("lightboxCloseBtn");
  const stageEl = document.getElementById("lightboxStage");
  const prevBtn = document.getElementById("lightboxPrevBtn");
  const nextBtn = document.getElementById("lightboxNextBtn");
  const counterEl = document.getElementById("lightboxCounter");
  const metaEl = document.getElementById("lightboxMeta");
  const downloadBtn = document.getElementById("lightboxDownloadBtn");
  const deleteBtn = document.getElementById("lightboxDeleteBtn");
  const commentsWrap = document.getElementById("lightboxCommentsWrap");

  let current = null; // { items: [], index, title, caption, authorName, dateLabel, source, albumId, albumUserId, comments, onCommentAdded, onCommentDeleted, onDelete }

  function close() {
    if (!modal) return;
    if (stageEl) stageEl.innerHTML = "";
    modal.hidden = true;
    current = null;
  }

  function renderSlide() {
    if (!modal || !current || !current.items.length) return;
    const item = current.items[current.index];
    const total = current.items.length;

    if (prevBtn) prevBtn.hidden = total <= 1;
    if (nextBtn) nextBtn.hidden = total <= 1;
    if (counterEl) {
      counterEl.hidden = total <= 1;
      counterEl.textContent = `${current.index + 1} / ${total}`;
    }

    if (stageEl) {
      if (item.type === "video" && item.url) {
        stageEl.innerHTML = `<video controls playsinline autoplay src="${escapeHtml(item.url)}" class="lightbox-video"></video>`;
      } else if (item.type === "youtube" && item.videoId) {
        stageEl.innerHTML = `<iframe class="lightbox-iframe" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.videoId)}" title="?좏뒠釉??곸긽" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
      } else if (item.url) {
        stageEl.innerHTML = `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(current.title || "?ъ쭊")}" class="lightbox-image" />`;
      }
    }

    if (downloadBtn) {
      const canDownload = item.type === "image" && item.url;
      downloadBtn.hidden = !canDownload;
      if (canDownload) {
        downloadBtn.href = item.url;
        downloadBtn.setAttribute("download", `6bro-${Date.now()}.jpg`);
      }
    }

    const uid = state.currentUser && state.currentUser.id;
    if (deleteBtn) {
      deleteBtn.hidden = !(typeof current.onDelete === "function" && uid && current.ownerId === uid);
    }

    if (metaEl) {
      const srcBadge = current.source === "grace" ? `<span class="lb-source-badge">????섎닎</span>` : "";
      metaEl.innerHTML = `
        <div class="lb-meta-top">
          <strong>${escapeHtml(current.title || "6bro ?ъ쭊泥?)}</strong>
          ${srcBadge}
        </div>
        <p class="lb-meta-sub">${escapeHtml(current.authorName || "")}${current.dateLabel ? ` 쨌 ${escapeHtml(current.dateLabel)}` : ""}</p>
        ${current.caption ? `<p class="lb-meta-caption">${escapeHtml(current.caption)}</p>` : ""}
      `;
    }

    if (commentsWrap) {
      if (!current.albumId) {
        commentsWrap.hidden = true;
        commentsWrap.innerHTML = "";
      } else {
        commentsWrap.hidden = false;
        const comments = current.comments || [];
        commentsWrap.innerHTML = `
          <div class="lb-comments-box">
            ${comments.length ? `
              <ul class="feed-comments-list">
                ${comments
                  .map((c) => {
                    const canDel = uid && c.user_id === uid;
                    return `
                      <li class="feed-comment-item is-dark">
                        <div class="feed-comment-main">
                          <strong>${escapeHtml(c.author_name)}</strong>
                          <span class="feed-comment-time">${escapeHtml(formatRelativeTime(c.created_at))}</span>
                          <p>${escapeHtml(c.content)}</p>
                        </div>
                        ${canDel ? `<button type="button" class="feed-comment-del-btn" data-lb-del-comment="${escapeHtml(c.id)}">??젣</button>` : ""}
                      </li>`;
                  })
                  .join("")}
              </ul>` : `<p class="lb-comments-empty">?ъ쭊??吏㏃? 異붿뼲 ?볤????④꺼蹂댁꽭??</p>`}
            <form class="feed-comment-form" id="lightboxCommentForm">
              <input type="text" class="feed-comment-input" placeholder="?볤? ?④린湲? maxlength="300" aria-label="?ъ쭊 ?볤? ?낅젰" />
              <button type="submit" class="feed-comment-submit">?깅줉</button>
            </form>
          </div>
        `;

        const form = document.getElementById("lightboxCommentForm");
        if (form) {
          form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const input = form.querySelector(".feed-comment-input");
            const content = input ? input.value.trim() : "";
            if (!content || !state.currentUser) return;
            const btn = form.querySelector(".feed-comment-submit");
            if (btn) btn.disabled = true;
            const created = await addAlbumComment({
              albumId: current.albumId,
              userId: state.currentUser.id,
              authorName: getUserDisplayName(state.currentUser, state.member),
              content
            });
            if (btn) btn.disabled = false;
            if (created) {
              current.comments = [...(current.comments || []), created];
              if (typeof current.onCommentChange === "function") current.onCommentChange(current.comments);
              renderSlide();
            }
          });
        }

        commentsWrap.querySelectorAll("[data-lb-del-comment]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const cid = btn.dataset.lbDelComment;
            const ok = await deleteAlbumComment(cid);
            if (ok) {
              current.comments = (current.comments || []).filter((c) => c.id !== cid);
              if (typeof current.onCommentChange === "function") current.onCommentChange(current.comments);
              renderSlide();
            }
          });
        });
      }
    }
  }

  function open(opts) {
    if (!modal || !opts || !Array.isArray(opts.items) || !opts.items.length) return;
    current = {
      ...opts,
      index: Math.max(0, Math.min(opts.items.length - 1, Number(opts.startIndex) || 0))
    };
    modal.hidden = false;
    if (typeof onOpened === "function") onOpened();
    renderSlide();
  }

  if (closeBtn) closeBtn.addEventListener("click", close);
  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      if (!current) return;
      current.index = (current.index - 1 + current.items.length) % current.items.length;
      renderSlide();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      if (!current) return;
      current.index = (current.index + 1) % current.items.length;
      renderSlide();
    });
  }
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async () => {
      if (!current || typeof current.onDelete !== "function") return;
      const ok = await current.onDelete();
      if (ok) {
        close();
        if (typeof onDeletedAlbumItem === "function") onDeletedAlbumItem();
      }
    });
  }
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (!modal || modal.hidden) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowLeft" && prevBtn && !prevBtn.hidden) prevBtn.click();
    else if (e.key === "ArrowRight" && nextBtn && !nextBtn.hidden) nextBtn.click();
  });

  return { open, close };
}

export function createAlbumModule(state, callbacks = {}) {
  const { onOpenLightbox = null, onAlbumSummaryChanged = null, onModalOpened = null } = callbacks;
  const rootEl = document.getElementById("myNoteAlbumRoot");

  // Upload modal
  const uploadModal = document.getElementById("albumUploadModal");
  const titleInput = document.getElementById("albumTitleInput");
  const dateInput = document.getElementById("albumDateInput");
  const tagChipsWrap = document.getElementById("albumModalTagChips");
  const captionInput = document.getElementById("albumCaptionInput");
  const photoInput = document.getElementById("albumPhotoInput");
  const videoInput = document.getElementById("albumVideoInput");
  const youtubeInput = document.getElementById("albumYoutubeInput");
  const previewWrap = document.getElementById("albumMediaPreview");
  const errorBox = document.getElementById("albumUploadError");
  const cancelBtn = document.getElementById("albumUploadCancelBtn");
  const submitBtn = document.getElementById("albumUploadSubmitBtn");

  let viewMode = "all"; // "all" | "album" | "video"
  let activeTag = "?꾩껜";
  let albumItems = [];
  let graceMediaPosts = [];
  let signedUrls = {};
  let isLoading = false;
  let isSubmitting = false;

  // Draft state
  let draftTag = "紐⑥엫";
  let draftPhotos = [];
  let draftPreviewUrls = [];
  let draftVideo = null;

  function setError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg || "";
    errorBox.hidden = !msg;
  }

  function clearDraft() {
    draftPreviewUrls.forEach((u) => {
      try { URL.revokeObjectURL(u); } catch { /* ignore */ }
    });
    draftPreviewUrls = [];
    draftPhotos = [];
    draftVideo = null;
    if (photoInput) photoInput.value = "";
    if (videoInput) videoInput.value = "";
    if (youtubeInput) youtubeInput.value = "";
  }

  function renderDraftTags() {
    if (!tagChipsWrap) return;
    tagChipsWrap.innerHTML = ALBUM_TAGS.map(
      (tag) => `
        <button type="button" class="sixbro-chip${draftTag === tag ? " is-active" : ""}" data-album-draft-tag="${escapeHtml(tag)}">
          #${escapeHtml(tag)}
        </button>`
    ).join("");
    tagChipsWrap.querySelectorAll("[data-album-draft-tag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        draftTag = btn.dataset.albumDraftTag;
        renderDraftTags();
      });
    });
  }

  function renderDraftPreview() {
    if (!previewWrap) return;
    const parts = [];
    draftPreviewUrls.forEach((url, idx) => {
      parts.push(`
        <div class="draft-media-thumb">
          <img src="${url}" alt="?ъ쭊 誘몃━蹂닿린 ${idx + 1}" />
          <button type="button" class="draft-media-remove" data-rm-album-photo="${idx}" aria-label="?ъ쭊 ?쒓굅">??/button>
        </div>
      `);
    });
    if (draftVideo) {
      parts.push(`
        <div class="draft-media-file-pill">
          <span>?렗 ${escapeHtml(draftVideo.name)} (${formatFileSize(draftVideo.size)})</span>
          <button type="button" class="draft-file-remove" id="rmAlbumVideoBtn" aria-label="?숈쁺???쒓굅">??/button>
        </div>
      `);
    }
    const ytId = youtubeInput ? extractYoutubeVideoId(youtubeInput.value) : "";
    if (ytId) {
      parts.push(`
        <div class="draft-yt-preview">
          <img src="https://img.youtube.com/vi/${ytId}/hqdefault.jpg" alt="?좏뒠釉??몃꽕?? />
          <span>?좏뒠釉??곸긽 ?곌껐??/span>
        </div>
      `);
    }
    previewWrap.innerHTML = parts.join("");
    previewWrap.hidden = parts.length === 0;

    previewWrap.querySelectorAll("[data-rm-album-photo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.rmAlbumPhoto);
        try { URL.revokeObjectURL(draftPreviewUrls[idx]); } catch { /* ignore */ }
        draftPhotos.splice(idx, 1);
        draftPreviewUrls.splice(idx, 1);
        renderDraftPreview();
      });
    });
    const rmVid = document.getElementById("rmAlbumVideoBtn");
    if (rmVid) {
      rmVid.addEventListener("click", () => {
        draftVideo = null;
        if (videoInput) videoInput.value = "";
        renderDraftPreview();
      });
    }
  }

  function openUploadModal() {
    if (!uploadModal) return;
    if (!state.currentUser || !state.member) {
      showToast("濡쒓렇?????ъ쭊???щ┫ ???덉뼱??");
      return;
    }
    clearDraft();
    draftTag = "紐⑥엫";
    if (titleInput) titleInput.value = "";
    if (dateInput) dateInput.value = getTodayLocalIso();
    if (captionInput) captionInput.value = "";
    setError("");
    renderDraftTags();
    renderDraftPreview();
    uploadModal.hidden = false;
    if (typeof onModalOpened === "function") onModalOpened();
  }

  function closeUploadModal() {
    if (!uploadModal || isSubmitting) return;
    clearDraft();
    uploadModal.hidden = true;
  }

  async function refreshSummaryOnly() {
    if (!state.currentUser || !state.member) {
      albumItems = [];
      graceMediaPosts = [];
      return { totalCount: 0, previewUrls: [] };
    }
    const [albums, graces] = await Promise.all([
      fetchAlbumItems(),
      fetchGracePosts({ category: "all" })
    ]);
    albumItems = albums;
    graceMediaPosts = graces.filter((p) => Array.isArray(p.media_items) && p.media_items.length > 0);

    const paths = [];
    albumItems.forEach((a) => (a.media_items || []).forEach((m) => m.path && paths.push(m.path)));
    graceMediaPosts.forEach((g) => (g.media_items || []).forEach((m) => m.path && paths.push(m.path)));
    const urlMap = paths.length ? await createSignedMediaUrls(paths) : {};
    signedUrls = { ...signedUrls, ...urlMap };

    const entries = buildMergedEntries();
    const previewUrls = [];
    entries.forEach((e) => {
      if (previewUrls.length >= 3) return;
      if (e.thumbUrl) previewUrls.push(e.thumbUrl);
    });
    return { totalCount: entries.length, previewUrls };
  }

  function buildMergedEntries() {
    const entries = [];
    albumItems.forEach((item) => {
      const media = (item.media_items || [])
        .map((m) => {
          if (m.type === "youtube" && m.videoId) return { type: "youtube", videoId: m.videoId, url: m.url };
          if ((m.type === "image" || m.type === "video") && m.path && signedUrls[m.path]) {
            return { type: m.type, path: m.path, url: signedUrls[m.path] };
          }
          return null;
        })
        .filter(Boolean);
      if (!media.length) return;
      const firstImg = media.find((m) => m.type === "image");
      const firstYt = media.find((m) => m.type === "youtube");
      const hasVideo = media.some((m) => m.type === "video" || m.type === "youtube");
      entries.push({
        key: `album:${item.id}`,
        source: "album",
        id: item.id,
        ownerId: item.user_id,
        authorName: item.author_name,
        title: item.title || `#${item.album_tag || "紐⑥엫"}`,
        caption: item.caption || "",
        tag: item.album_tag || "紐⑥엫",
        sortDate: `${item.taken_date || ""}T${(item.created_at || "").slice(11, 19) || "00:00:00"}`,
        dateLabel: formatShortDate(item.taken_date || item.created_at),
        media,
        rawMedia: item.media_items || [],
        comments: item.comments || [],
        thumbUrl: firstImg
          ? firstImg.url
          : firstYt
            ? `https://img.youtube.com/vi/${firstYt.videoId}/hqdefault.jpg`
            : "",
        videoUrl: !firstImg && media[0].type === "video" ? media[0].url : "",
        hasVideo,
        count: media.length
      });
    });

    graceMediaPosts.forEach((post) => {
      const media = (post.media_items || [])
        .map((m) => {
          if (m.type === "youtube" && m.videoId) return { type: "youtube", videoId: m.videoId, url: m.url };
          if ((m.type === "image" || m.type === "video") && m.path && signedUrls[m.path]) {
            return { type: m.type, path: m.path, url: signedUrls[m.path] };
          }
          return null;
        })
        .filter(Boolean);
      if (!media.length) return;
      const firstImg = media.find((m) => m.type === "image");
      const firstYt = media.find((m) => m.type === "youtube");
      const hasVideo = media.some((m) => m.type === "video" || m.type === "youtube");
      entries.push({
        key: `grace:${post.id}`,
        source: "grace",
        id: post.id,
        ownerId: post.user_id,
        authorName: post.author_name,
        title: "????섎닎",
        caption: post.content || "",
        tag: "????섎닎",
        sortDate: post.created_at || "",
        dateLabel: formatShortDate(post.created_at),
        media,
        rawMedia: post.media_items || [],
        comments: [],
        thumbUrl: firstImg
          ? firstImg.url
          : firstYt
            ? `https://img.youtube.com/vi/${firstYt.videoId}/hqdefault.jpg`
            : "",
        videoUrl: !firstImg && media[0].type === "video" ? media[0].url : "",
        hasVideo,
        count: media.length
      });
    });

    entries.sort((a, b) => String(b.sortDate).localeCompare(String(a.sortDate)));
    return entries;
  }

  async function refresh() {
    if (!state.currentUser || !state.member) {
      albumItems = [];
      graceMediaPosts = [];
      render();
      return;
    }
    isLoading = true;
    render();
    try {
      await refreshSummaryOnly();
      if (typeof onAlbumSummaryChanged === "function") onAlbumSummaryChanged();
    } finally {
      isLoading = false;
      render();
    }
  }

  function render() {
    if (!rootEl) return;
    if (!state.currentUser || !state.member) {
      rootEl.innerHTML = `<div class="paper-card"><p class="card-body" style="margin:0;">濡쒓렇?????곕━ ?ъ쭊泥⑹쓣 蹂????덉뼱??</p></div>`;
      return;
    }

    const allEntries = buildMergedEntries();
    const filtered = allEntries.filter((e) => {
      if (viewMode === "album" && e.source !== "album") return false;
      if (viewMode === "video" && !e.hasVideo) return false;
      if (activeTag !== "?꾩껜" && e.source === "album" && e.tag !== activeTag) return false;
      if (activeTag !== "?꾩껜" && e.source === "grace") return false;
      return true;
    });

    const tagsHtml = ["?꾩껜", ...ALBUM_TAGS]
      .map(
        (t) => `
          <button type="button" class="sixbro-filter-chip${activeTag === t ? " is-active" : ""}" data-album-tag="${escapeHtml(t)}">
            ${t === "?꾩껜" ? "?꾩껜" : `#${escapeHtml(t)}`}
          </button>`
      )
      .join("");

    let gridHtml = "";
    if (isLoading && !allEntries.length) {
      gridHtml = `<div class="paper-card skel-card" aria-busy="true"><div class="skel-grid-3"><div class="skel-square"></div><div class="skel-square"></div><div class="skel-square"></div></div></div>`;
    } else if (!filtered.length) {
      gridHtml = `
        <div class="paper-card sixbro-empty-card">
          <div class="sixbro-empty-icon-svg" aria-hidden="true">${ICON_EMPTY_ALBUM}</div>
          <p class="sixbro-empty-title">?꾩쭅 ?щ씪???ъ쭊쨌?곸긽???놁뼱??/p>
          <p class="sixbro-empty-desc">???? ?щ━湲겸?踰꾪듉?쇰줈 紐⑥엫怨??쒖옄?덈젴??br />?뚯쨷??異붿뼲???④퍡 紐⑥븘 蹂댁꽭??</p>
        </div>
      `;
    } else {
      gridHtml = `
        <div class="album-grid-3">
          ${filtered
            .map((e) => {
              const innerMedia = e.thumbUrl
                ? `<img src="${escapeHtml(e.thumbUrl)}" alt="${escapeHtml(e.title)}" loading="lazy" />`
                : `<video muted playsinline preload="metadata" src="${escapeHtml(e.videoUrl)}"></video>`;
              return `
                <button type="button" class="album-grid-tile" data-album-open="${escapeHtml(e.key)}" aria-label="${escapeHtml(e.title)} ?닿린">
                  ${innerMedia}
                  ${e.hasVideo ? `<span class="album-video-badge" aria-hidden="true">??/span>` : ""}
                  ${e.count > 1 ? `<span class="album-count-badge">+${e.count - 1}</span>` : ""}
                  ${e.source === "grace" ? `<span class="album-src-dot" title="????섎닎?먯꽌 媛?몄샂">???/span>` : ""}
                </button>
              `;
            })
            .join("")}
        </div>
      `;
    }

    rootEl.innerHTML = `
      <div class="tab-hero-banner is-album">
        <div class="tab-hero-copy">
          <h2 class="tab-hero-title">?곕━ ?ъ쭊泥?/h2>
          <p class="tab-hero-sub">珥?<strong>${allEntries.length}媛?/strong>??異붿뼲 쨌 ????ъ쭊 ?먮룞 ?곕룞</p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openAlbumUploadBtn" class="tab-hero-cta is-gold">+ ?щ━湲?/button>
        </div>
      </div>

      <div class="bible-mode-switch" role="group" aria-label="?ъ쭊泥?蹂닿린 ?꾪꽣">
        <button type="button" class="bible-mode-btn${viewMode === "all" ? " is-active" : ""}" data-album-mode="all">?꾩껜 紐⑥븘蹂닿린</button>
        <button type="button" class="bible-mode-btn${viewMode === "album" ? " is-active" : ""}" data-album-mode="album">?ъ쭊泥?/button>
        <button type="button" class="bible-mode-btn${viewMode === "video" ? " is-active" : ""}" data-album-mode="video">?곸긽/?좏뒠釉?/button>
      </div>

      <div class="sixbro-filter-wrap" role="tablist" aria-label="?⑤쾾 ?쒓렇">
        ${tagsHtml}
      </div>

      ${gridHtml}
    `;

    const openBtn = document.getElementById("openAlbumUploadBtn");
    if (openBtn) openBtn.addEventListener("click", openUploadModal);

    rootEl.querySelectorAll("[data-album-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewMode = btn.dataset.albumMode;
        if (viewMode === "all") activeTag = "?꾩껜";
        render();
      });
    });

    rootEl.querySelectorAll("[data-album-tag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTag = btn.dataset.albumTag;
        if (activeTag !== "?꾩껜") viewMode = "album";
        render();
      });
    });

    rootEl.querySelectorAll("[data-album-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = filtered.find((x) => x.key === btn.dataset.albumOpen);
        if (!entry || typeof onOpenLightbox !== "function") return;
        onOpenLightbox({
          items: entry.media,
          startIndex: 0,
          title: entry.title,
          caption: entry.caption,
          authorName: entry.authorName,
          dateLabel: entry.dateLabel,
          source: entry.source,
          albumId: entry.source === "album" ? entry.id : null,
          ownerId: entry.ownerId,
          comments: entry.comments,
          onCommentChange(nextComments) {
            const target = albumItems.find((a) => a.id === entry.id);
            if (target) target.comments = nextComments;
          },
          onDelete: entry.source === "album"
            ? async () => {
                const confirmed = await showConfirmDialog({
                  title: "?ъ쭊 ??젣",
                  message: "???ъ쭊泥?寃뚯떆臾쇱쓣 ??젣?좉퉴??",
                  confirmText: "??젣",
                  danger: true
                });
                if (!confirmed) return false;
                const ok = await deleteAlbumItem(entry.id, entry.rawMedia);
                if (ok) {
                  showToast("??젣?덉뒿?덈떎.");
                  await refresh();
                } else {
                  showToast("??젣???ㅽ뙣?덉뒿?덈떎.");
                }
                return ok;
              }
            : null
        });
      });
    });
  }

  function getCachedSummary() {
    const entries = buildMergedEntries();
    return {
      totalCount: entries.length,
      previewUrls: entries.filter((e) => e.thumbUrl).slice(0, 3).map((e) => e.thumbUrl)
    };
  }

  // Upload modal bindings
  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const files = Array.from(photoInput.files || []);
      const remain = Math.max(0, 6 - draftPhotos.length);
      if (files.length > remain) showToast("??踰덉뿉 理쒕? 6?κ퉴吏 ?щ┫ ???덉뼱??");
      files.slice(0, remain).forEach((f) => {
        draftPhotos.push(f);
        draftPreviewUrls.push(URL.createObjectURL(f));
      });
      photoInput.value = "";
      renderDraftPreview();
    });
  }

  if (videoInput) {
    videoInput.addEventListener("change", () => {
      const file = videoInput.files && videoInput.files[0];
      if (!file) return;
      if (file.size > MAX_VIDEO_BYTES) {
        showToast("?숈쁺?곸? 40MB ?댄븯留?吏곸젒 ?щ┫ ???덉뼱?? 湲??곸긽? ?좏뒠釉?留곹겕濡?泥⑤???二쇱꽭??");
        videoInput.value = "";
        return;
      }
      draftVideo = file;
      renderDraftPreview();
    });
  }

  if (youtubeInput) youtubeInput.addEventListener("input", renderDraftPreview);
  if (cancelBtn) cancelBtn.addEventListener("click", closeUploadModal);
  if (uploadModal) {
    uploadModal.addEventListener("click", (e) => {
      if (e.target === uploadModal) closeUploadModal();
    });
  }

  if (submitBtn) {
    submitBtn.addEventListener("click", async () => {
      if (isSubmitting) return;
      const ytUrl = youtubeInput ? youtubeInput.value.trim() : "";
      const ytId = extractYoutubeVideoId(ytUrl);
      if (!draftPhotos.length && !draftVideo && !ytId) {
        setError("?ъ쭊, 吏㏃? ?숈쁺?? ?먮뒗 ?좏뒠釉?留곹겕 以??섎굹 ?댁긽??泥⑤???二쇱꽭??");
        return;
      }
      if (ytUrl && !ytId) {
        setError("?щ컮瑜??좏뒠釉?二쇱냼(youtube.com ?먮뒗 youtu.be)瑜??낅젰??二쇱꽭??");
        return;
      }
      if (!state.currentUser || !state.member) return;

      isSubmitting = true;
      submitBtn.disabled = true;
      const origText = submitBtn.textContent;
      setError("");

      try {
        const mediaItems = [];
        for (let i = 0; i < draftPhotos.length; i += 1) {
          submitBtn.textContent = `?ъ쭊 ?щ━??以?(${i + 1}/${draftPhotos.length})...`;
          mediaItems.push(await uploadMediaFile(draftPhotos[i], {
            section: "album",
            userId: state.currentUser.id
          }));
        }
        if (draftVideo) {
          submitBtn.textContent = "?숈쁺???щ━??以?..";
          mediaItems.push(await uploadMediaFile(draftVideo, {
            section: "album",
            userId: state.currentUser.id
          }));
        }
        if (ytId) {
          mediaItems.push({ type: "youtube", url: ytUrl, videoId: ytId });
        }

        submitBtn.textContent = "???以?..";
        await createAlbumItem({
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          title: (titleInput && titleInput.value.trim()) || `#${draftTag}`,
          caption: (captionInput && captionInput.value.trim()) || "",
          albumTag: draftTag,
          takenDate: (dateInput && dateInput.value) || getTodayLocalIso(),
          mediaItems
        });

        clearDraft();
        uploadModal.hidden = true;
        showToast("?ъ쭊泥⑹뿉 ?щ졇?듬땲?? ?벝");
        viewMode = "all";
        activeTag = "?꾩껜";
        await refresh();
      } catch (err) {
        setError((err && err.message) || "?낅줈??以??ㅻ쪟媛 諛쒖깮?덉뒿?덈떎.");
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
      }
    });
  }

  return { render, refresh, refreshSummaryOnly, getCachedSummary, closeUploadModal };
}
