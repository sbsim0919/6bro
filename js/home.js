import {
  escapeHtml,
  formatShortDate,
  formatKoreanEventDate,
  formatRelativeTime,
  getEventCountdown,
  getUpcomingBirthdays,
  parseSafeWebUrl,
  getInitials,
  showToast,
  showConfirmDialog
} from "./utils.js?v=23";
import {
  getUserDisplayName,
  fetchAllMembers,
  fetchGroupNotices,
  toggleNoticeRsvp,
  toggleNoticeRead,
  fetchGroupPolls,
  fetchGracePosts,
  fetchPrayerRequests,
  togglePrayerReaction,
  fetchAlbumItems,
  deleteAlbumItem,
  createSignedMediaUrls
} from "./supabaseSync.js?v=23";

const GRACE_CATEGORY_LABELS = {
  qt: "QT",
  worship: "李ъ뼇",
  word: "留먯?",
  church: "援먰쉶",
  family: "媛??,
  work: "吏곸옣"
};

const HOME_REFRESH_COOLDOWN_MS = 15000;

const ICON_SVG = {
  meet: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-3-3.87"></path><path d="M9 21v-2a4 4 0 0 0-4-4H4a4 4 0 0 0-3 1.5"></path><circle cx="9" cy="7" r="3.5"></circle><path d="M16 3.5a3.5 3.5 0 0 1 0 6.8"></path></svg>`,
  calendar: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2.5"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`,
  bell: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>`,
  pin: `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"></path><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 0-2H8a1 1 0 0 0 0 2 1 1 0 0 1 1 1v3.76z"></path></svg>`,
  play: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"></path></svg>`,
  spark: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path></svg>`,
  mapPin: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>`,
  check: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  headphone: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path></svg>`,
  pause: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`
};

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "醫뗭? ?꾩묠?댁뿉??;
  if (hour >= 12 && hour < 18) return "??쒕줈???섎（ 蹂대궡?몄슂";
  return "?ㅻ뒛 ?섎（???섍퀬?섏뀲?댁슂";
}

export function createHomeModule(state, callbacks = {}) {
  const {
    onGoTab = null,
    onOpenSermon = null,
    onEnsureSermonCatalog = null,
    onPlaySermonAudio = null,
    getAudioState = null,
    onOpenNotesSection = null,
    onOpenLightbox = null,
    onPrayerToggled = null,
    onRsvpChanged = null,
    onAlbumChanged = null,
    onStartGraceWrite = null,
    onStartPrayerWrite = null
  } = callbacks;

  const rootEl = document.getElementById("homeRoot");

  let homeSermonChurch = "werye"; // "werye" | "bundang"
  let homePlayingVideoId = "";
  let activeFeedTab = "grace"; // "grace" | "prayer" | "album"
  let userPickedFeedTab = false;
  let lastFetchedAt = 0;

  let allNotices = [];
  let activePolls = [];
  let albumRawItems = [];
  let latestGraces = [];
  let latestPrayers = [];
  let latestPhotos = [];
  let totalGraceCount = 0;
  let totalPrayerCount = 0;
  let totalPhotoCount = 0;
  let signedUrls = {};
  let isLoading = false;

  function getMemberColor(userId) {
    const m = (state.members || []).find((x) => x.user_id === userId);
    return (m && m.avatar_color) || "#1B2A4A";
  }

  function getFeaturedHomeSermon() {
    const catalog = state.sermonCatalog || { werye: [], bundang: [] };
    const list = catalog[homeSermonChurch] || [];
    return list[0] || null;
  }

  function buildAllMediaEntries(albumItems, gracePosts) {
    const entries = [];

    (albumItems || []).forEach((item) => {
      const media = (item.media_items || [])
        .map((m) => {
          if (m.type === "youtube" && m.videoId) {
            return { type: "youtube", videoId: m.videoId, url: m.url };
          }
          if ((m.type === "image" || m.type === "video") && m.path && signedUrls[m.path]) {
            return { type: m.type, path: m.path, url: signedUrls[m.path] };
          }
          return null;
        })
        .filter(Boolean);
      if (!media.length) return;
      const firstImg = media.find((m) => m.type === "image");
      const firstYt = media.find((m) => m.type === "youtube");
      entries.push({
        key: `album:${item.id}`,
        id: item.id,
        ownerId: item.user_id,
        source: "album",
        title: item.title || `#${item.album_tag || "紐⑥엫"}`,
        caption: item.caption || "",
        authorName: item.author_name || "?뺤젣",
        dateLabel: formatShortDate(item.taken_date || item.created_at),
        sortKey: String(item.created_at || item.taken_date || ""),
        media,
        rawMedia: item.media_items || [],
        comments: Array.isArray(item.comments) ? item.comments : [],
        thumbUrl: firstImg
          ? firstImg.url
          : firstYt
            ? `https://img.youtube.com/vi/${firstYt.videoId}/hqdefault.jpg`
            : "",
        videoUrl: !firstImg && media[0].type === "video" ? media[0].url : "",
        hasVideo: media.some((m) => m.type === "video" || m.type === "youtube")
      });
    });

    (gracePosts || []).forEach((post) => {
      const media = (post.media_items || [])
        .map((m) => {
          if (m.type === "youtube" && m.videoId) {
            return { type: "youtube", videoId: m.videoId, url: m.url };
          }
          if ((m.type === "image" || m.type === "video") && m.path && signedUrls[m.path]) {
            return { type: m.type, path: m.path, url: signedUrls[m.path] };
          }
          return null;
        })
        .filter(Boolean);
      if (!media.length) return;
      const firstImg = media.find((m) => m.type === "image");
      const firstYt = media.find((m) => m.type === "youtube");
      entries.push({
        key: `grace:${post.id}`,
        id: post.id,
        ownerId: post.user_id,
        source: "grace",
        title: GRACE_CATEGORY_LABELS[post.category] || "????섎닎",
        caption: post.content || "",
        authorName: post.author_name || "?뺤젣",
        dateLabel: formatRelativeTime(post.created_at),
        sortKey: String(post.created_at || ""),
        media,
        rawMedia: post.media_items || [],
        comments: [],
        thumbUrl: firstImg
          ? firstImg.url
          : firstYt
            ? `https://img.youtube.com/vi/${firstYt.videoId}/hqdefault.jpg`
            : "",
        videoUrl: !firstImg && media[0].type === "video" ? media[0].url : "",
        hasVideo: media.some((m) => m.type === "video" || m.type === "youtube")
      });
    });

    return entries.sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1));
  }

  async function refresh({ force = false } = {}) {
    if (!state.currentUser || !state.member) {
      userPickedFeedTab = false;
      lastFetchedAt = 0;
      homePlayingVideoId = "";
      allNotices = [];
      activePolls = [];
      albumRawItems = [];
      latestGraces = [];
      latestPrayers = [];
      latestPhotos = [];
      totalGraceCount = 0;
      totalPrayerCount = 0;
      totalPhotoCount = 0;
      render();
      return;
    }

    if (
      !force &&
      lastFetchedAt > 0 &&
      Date.now() - lastFetchedAt < HOME_REFRESH_COOLDOWN_MS &&
      (allNotices.length || totalGraceCount || totalPrayerCount || totalPhotoCount)
    ) {
      render();
      return;
    }

    isLoading = true;
    render();

    try {
      const sermonCatalogPromise =
        typeof onEnsureSermonCatalog === "function"
          ? onEnsureSermonCatalog({ force })
          : Promise.resolve();

      const [members, notices, polls, graces, prayers, albums] = await Promise.all([
        fetchAllMembers(),
        fetchGroupNotices(),
        fetchGroupPolls(),
        fetchGracePosts({ category: "all" }),
        fetchPrayerRequests({ status: "all" }),
        fetchAlbumItems(),
        sermonCatalogPromise
      ]);

      if (Array.isArray(members) && members.length) state.members = members;
      allNotices = notices || [];
      activePolls = (polls || []).filter((p) => {
        if (p.is_closed) return false;
        if (p.closes_at && Date.now() >= new Date(p.closes_at).getTime()) return false;
        return true;
      });
      albumRawItems = albums || [];

      const safeGraces = graces || [];
      totalGraceCount = safeGraces.length;
      latestGraces = safeGraces.slice(0, 2);

      const sortedPrayers = [...(prayers || [])].sort((a, b) => {
        const aPraying = a.status === "praying" ? 1 : 0;
        const bPraying = b.status === "praying" ? 1 : 0;
        if (aPraying !== bPraying) return bPraying - aPraying;
        const aUrg = a.status === "praying" && a.is_urgent ? 1 : 0;
        const bUrg = b.status === "praying" && b.is_urgent ? 1 : 0;
        if (aUrg !== bUrg) return bUrg - aUrg;
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      });
      totalPrayerCount = sortedPrayers.length;
      latestPrayers = sortedPrayers.slice(0, 2);

      const rawPaths = [];
      albumRawItems.forEach((a) => {
        (a.media_items || []).forEach((m) => {
          if (m && (m.type === "image" || m.type === "video") && m.path) rawPaths.push(m.path);
        });
      });
      safeGraces.forEach((g) => {
        (g.media_items || []).forEach((m) => {
          if (m && (m.type === "image" || m.type === "video") && m.path) rawPaths.push(m.path);
        });
      });

      const uniquePaths = [...new Set(rawPaths)];
      if (uniquePaths.length) {
        const urlMap = await createSignedMediaUrls(uniquePaths);
        signedUrls = { ...signedUrls, ...urlMap };
      }

      const allMedia = buildAllMediaEntries(albumRawItems, safeGraces);
      totalPhotoCount = allMedia.length;
      latestPhotos = allMedia.slice(0, 3);

      if (!userPickedFeedTab) {
        if (totalGraceCount > 0) activeFeedTab = "grace";
        else if (totalPrayerCount > 0) activeFeedTab = "prayer";
        else if (totalPhotoCount > 0) activeFeedTab = "album";
        else activeFeedTab = "grace";
      }

      lastFetchedAt = Date.now();
    } finally {
      isLoading = false;
      render();
    }
  }

  function renderBirthdayRibbonHtml() {
    const upcoming = getUpcomingBirthdays(state.members || [], 7);
    if (!upcoming.length) return "";

    const first = upcoming[0];
    const headline = first.isToday
      ? `?ㅻ뒛 <strong>${escapeHtml(first.displayName)}</strong> ?뺤젣???앹씪 <span class="home-birthday-date">(${escapeHtml(first.labelMd)})</span>`
      : `?대쾲 二?<strong>${escapeHtml(first.displayName)}</strong> ?뺤젣???앹씪 <span class="home-birthday-date">(${escapeHtml(first.labelMd)})</span>`;
    const extra = upcoming.length > 1 ? ` ??${upcoming.length - 1}紐? : "";

    return `
      <button
        type="button"
        id="homeBirthdayBtn"
        class="home-birthday-ribbon"
        data-bday-name="${escapeHtml(first.displayName)}"
      >
        <span class="home-birthday-icon" aria-hidden="true">${ICON_SVG.spark}</span>
        <span class="home-birthday-text">${headline}${escapeHtml(extra)}</span>
        <span class="home-birthday-cta">異뺥븯 ?④린湲???/span>
      </button>
    `;
  }

  function renderSermonHeroHtml() {
    const sermon = getFeaturedHomeSermon();
    const isPlaying = Boolean(sermon && homePlayingVideoId === sermon.videoId);
    const dateLabel = sermon && sermon.sermonDate ? formatKoreanEventDate(sermon.sermonDate) : "";

    let bodyHtml = "";
    if (!sermon) {
      bodyHtml = `
        <div class="home-sermon-loading skel-hero" aria-busy="true" aria-label="?ㅺ탳 留먯? 遺덈윭?ㅻ뒗 以?>
          <div class="skel-thumb is-dark"></div>
          <div class="skel-line is-short is-dark"></div>
          <div class="skel-line is-title is-dark"></div>
        </div>
      `;
    } else {
      const audioState = typeof getAudioState === "function" ? getAudioState() : { isOpen: false, isPlaying: false, videoId: "" };
      const isAudioActive = Boolean(sermon.audioUrl && audioState.isOpen && audioState.videoId === sermon.videoId);
      const isAudioPlaying = Boolean(isAudioActive && audioState.isPlaying);
      const stageHtml = isPlaying
        ? `
            <div class="home-sermon-iframe-wrap">
              <iframe
                src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(sermon.videoId)}?autoplay=1&rel=0"
                title="${escapeHtml(sermon.title)}"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen
              ></iframe>
            </div>
          `
        : `
            <button
              type="button"
              id="homePlaySermonBtn"
              class="home-sermon-thumb"
              aria-label="${escapeHtml(sermon.title)} ?ㅺ탳 ?ъ깮"
            >
              <img src="${escapeHtml(sermon.thumbnailUrl)}" alt="${escapeHtml(sermon.title)}" decoding="async" />
              <span class="home-sermon-scrim" aria-hidden="true"></span>
              <span class="home-sermon-badge">${escapeHtml(sermon.serviceType || "二쇱씪?ㅺ탳")}</span>
              <span class="home-sermon-play-pill">${ICON_SVG.play}<span>?곸긽 ?ъ깮</span></span>
            </button>
          `;

      const metaParts = [];
      if (sermon.sermonDate) {
        const cleanDate = String(sermon.sermonDate).split("T")[0].replace(/-/g, ". ");
        metaParts.push(cleanDate);
      }
      if (sermon.preacher) {
        metaParts.push(String(sermon.preacher).replace(/\s*?댁엫紐⑹궗$/, " 紐⑹궗"));
      }
      if (sermon.passageRef) metaParts.push(sermon.passageRef);

      bodyHtml = `
        ${stageHtml}
        <p class="home-sermon-meta">${escapeHtml(metaParts.join(" 쨌 "))}</p>
        <h2 class="home-qt-title home-sermon-title">${escapeHtml(sermon.title)}</h2>
        <div class="home-qt-cta-row">
          <button type="button" id="homeOpenSermonBtn" class="home-qt-cta is-gold">
            ?ㅺ탳 쨌 ?볤? 蹂닿린 ??          </button>
          <button type="button" id="homeShareSermonGraceBtn" class="home-qt-copy-btn" aria-label="??留먯??쇰줈 ????섎늻湲?>
            ${ICON_SVG.spark}<span>????섎닎</span>
          </button>
        </div>
        ${sermon.audioUrl ? `
          <button type="button" id="homePlayAudioBtn" class="home-sermon-audio-btn${isAudioPlaying ? " is-playing" : ""}">
            ${isAudioPlaying ? ICON_SVG.pause : ICON_SVG.headphone}
            <span>${isAudioPlaying ? "?뚯꽦 ?ъ깮 以?쨌 ?쇱떆?뺤?" : isAudioActive ? "?뚯꽦 ?댁뼱?ｊ린" : "?뚯꽦?쇰줈 ?ｊ린 (?붾㈃ 爰쇱쭚 媛??"}</span>
          </button>
        ` : ""}
      `;
    }

    return `
      <article class="home-qt-hero home-sermon-hero">
        <div class="home-sermon-top">
          <div class="home-church-pills" role="tablist" aria-label="?대쾲 二??ㅺ탳 援먰쉶 ?좏깮">
            <button
              type="button"
              class="home-church-pill${homeSermonChurch === "werye" ? " is-active" : ""}"
              data-home-sermon-ch="werye"
              role="tab"
              aria-selected="${homeSermonChurch === "werye"}"
            >WE濡援먰쉶</button>
            <button
              type="button"
              class="home-church-pill${homeSermonChurch === "bundang" ? " is-active" : ""}"
              data-home-sermon-ch="bundang"
              role="tab"
              aria-selected="${homeSermonChurch === "bundang"}"
            >遺꾨떦?곕━援먰쉶</button>
          </div>
          <button type="button" id="homeAllSermonsBtn" class="home-qt-bros-pill">?꾩껜 ?ㅺ탳 ??/button>
        </div>
        ${bodyHtml}
      </article>
    `;
  }

  function renderNoticeCardHtml() {
    const headerHtml = `
      <div class="home-section-head">
        <span class="home-section-label">${ICON_SVG.bell}怨듭? 쨌 紐⑥엫</span>
        <button type="button" id="homeNoticeAllBtn" class="home-section-more-btn">
          ${allNotices.length ? "?꾩껜 蹂닿린 ?? : "?깅줉?섍린 ??}
        </button>
      </div>
    `;

    if (!allNotices.length) {
      return `
        <section class="home-notice-section" aria-label="怨듭? 諛?紐⑥엫 ?쇱젙">
          ${headerHtml}
          <button type="button" id="homeNoticeBtn" class="home-notice-editorial is-empty">
            <span class="home-notice-empty-icon" aria-hidden="true">${ICON_SVG.bell}</span>
            <span class="home-notice-empty-copy">?깅줉??紐⑥엫 쨌 怨듭?媛 ?놁뼱??/span>
            <span class="home-notice-empty-cta">?깅줉?섍린 ??/span>
          </button>
        </section>
      `;
    }

    const top = allNotices[0];
    const second = allNotices[1] || null;
    const nType = top.notice_type || "regular";
    const countdown = top.event_date ? getEventCountdown(top.event_date) : null;
    const safeMap = top.location_url ? parseSafeWebUrl(top.location_url) : null;

    let typeBadge = `<span class="notice-kind-badge is-regular">?뺢린紐⑥엫</span>`;
    if (nType === "flash") typeBadge = `<span class="notice-kind-badge is-flash">??踰덇컻</span>`;
    else if (nType === "notice") {
      typeBadge = top.is_mandatory
        ? `<span class="notice-kind-badge is-mandatory">?꾨룆</span>`
        : `<span class="notice-kind-badge is-notice">怨듭?</span>`;
    }

    const topStripLeft = `
      ${top.is_pinned ? `<span class="home-notice-pin-pill">${ICON_SVG.pin}怨좎젙</span>` : ""}
      ${typeBadge}
      ${countdown
        ? `<span class="home-notice-date-text">${ICON_SVG.calendar}${escapeHtml(countdown.fullDate)}${top.event_time ? ` 쨌 ${escapeHtml(top.event_time)}` : ""}</span>`
        : `<span class="home-notice-date-text is-muted">${escapeHtml(formatRelativeTime(top.created_at))}</span>`}
    `;

    const ddayPillHtml = countdown
      ? `<span class="home-dday-pill${countdown.isSoon ? " is-soon" : countdown.isPast ? " is-past" : ""}">${escapeHtml(countdown.ddayLabel)}</span>`
      : "";

    const bodyBoxHtml =
      top.location_name || top.content || safeMap
        ? `
            <div class="home-notice-divider" aria-hidden="true"></div>
            <div class="home-notice-body-box${safeMap ? " has-map" : ""}">
              <div style="min-width:0;flex:1;">
                ${top.location_name ? `<p class="notice-loc-inline">${ICON_SVG.mapPin}${escapeHtml(top.location_name)}</p>` : ""}
                ${top.content ? `<p class="home-notice-preview">${escapeHtml(top.content)}</p>` : ""}
              </div>
              ${safeMap ? `<a href="${escapeHtml(safeMap.url)}" target="_blank" rel="noopener noreferrer" class="notice-map-link-btn">${ICON_SVG.mapPin}<span>吏????/span></a>` : ""}
            </div>
          `
        : "";

    // 怨듭? ?쎌쓬 ?뺤씤 OR 紐⑥엫 李몄꽍 ?ы몴 ?곸뿭
    let rsvpHtml = "";
    if (nType === "notice") {
      const reads = Array.isArray(top.reads) ? top.reads : [];
      const uid = state.currentUser && state.currentUser.id;
      const hasRead = Boolean(uid && reads.some((r) => r.user_id === uid));
      const totalMembers = (state.members || []).length;
      rsvpHtml = `
        <div class="notice-read-wrap">
          <button type="button" class="notice-read-btn${hasRead ? " is-read" : ""}" data-home-read-notice="${escapeHtml(top.id)}" aria-pressed="${hasRead}">
            ${ICON_SVG.check}<span>${hasRead ? "?뺤씤 ?꾨즺" : "怨듭? ?뺤씤?덉뼱??}</span>
            <strong>${reads.length}${totalMembers ? `/${totalMembers}` : ""}紐?/strong>
          </button>
        </div>
      `;
    } else if (top.rsvp_enabled !== false) {
      const rsvps = Array.isArray(top.rsvps) ? top.rsvps : [];
      const uid = state.currentUser && state.currentUser.id;
      const myRsvpRow = uid ? rsvps.find((r) => r.user_id === uid) : null;
      const myStatus = (myRsvpRow && myRsvpRow.status) || "";

      const attending = rsvps.filter((r) => r.status === "attending");
      const maybe = rsvps.filter((r) => r.status === "maybe");
      const absent = rsvps.filter((r) => r.status === "absent");
      const attendingNames = attending.map((r) => r.user_name).filter(Boolean);
      const cap = Number(top.max_capacity);
      const hasCap = Number.isInteger(cap) && cap > 0;

      rsvpHtml = `
        <div class="notice-rsvp-wrap">
          <div class="notice-rsvp-bar" role="group" aria-label="紐⑥엫 李몄꽍 ?щ? ?좏깮">
            <button type="button" class="notice-rsvp-btn${myStatus === "attending" ? " is-active is-attending" : ""}" data-home-rsvp-notice="${escapeHtml(top.id)}" data-home-rsvp="attending" aria-pressed="${myStatus === "attending"}">
              ${myStatus === "attending" ? ICON_SVG.check : ""}<span>李몄꽍</span><strong>${attending.length}${hasCap ? `/${cap}` : ""}</strong>
            </button>
            <button type="button" class="notice-rsvp-btn${myStatus === "maybe" ? " is-active is-maybe" : ""}" data-home-rsvp-notice="${escapeHtml(top.id)}" data-home-rsvp="maybe" aria-pressed="${myStatus === "maybe"}">
              ${myStatus === "maybe" ? ICON_SVG.check : ""}<span>誘몄젙</span><strong>${maybe.length}</strong>
            </button>
            <button type="button" class="notice-rsvp-btn${myStatus === "absent" ? " is-active is-absent" : ""}" data-home-rsvp-notice="${escapeHtml(top.id)}" data-home-rsvp="absent" aria-pressed="${myStatus === "absent"}">
              ${myStatus === "absent" ? ICON_SVG.check : ""}<span>遺덉갭</span><strong>${absent.length}</strong>
            </button>
          </div>
          ${attendingNames.length ? `<p class="notice-rsvp-names">李몄꽍: ${escapeHtml(attendingNames.join(", "))}</p>` : ""}
        </div>
      `;
    }

    const activePollBannerHtml = activePolls.length
      ? `
          <button type="button" id="homeActivePollBtn" class="home-poll-banner">
            <span class="home-poll-badge">?ы몴 吏꾪뻾 以?{activePolls.length > 1 ? ` ${activePolls.length}` : ""}</span>
            <span class="home-poll-title">${escapeHtml(activePolls[0].title)}</span>
            <span class="home-poll-cta">李몄뿬 ??/span>
          </button>
        `
      : "";

    const secondHtml = second
      ? `
          <div class="home-notice-second" id="homeNoticeSecondZone" role="button" tabindex="0">
            <span class="home-notice-second-text">??${escapeHtml(second.title)}</span>
            ${allNotices.length > 2 ? `<span class="home-notice-extra">+${allNotices.length - 2}</span>` : ""}
          </div>
        `
      : "";

    return `
      <section class="home-notice-section" aria-label="怨듭? 諛?紐⑥엫 ?쇱젙">
        ${headerHtml}
        <article class="home-notice-editorial is-interactive${top.is_pinned ? " is-pinned" : ""}">
          <div id="homeNoticeBtn" class="home-notice-click-zone" role="button" tabindex="0" aria-label="${escapeHtml(top.title)} 怨듭? ?먯꽭??蹂닿린">
            <div class="home-notice-top-strip">
              <div class="home-notice-top-left">${topStripLeft}</div>
              ${ddayPillHtml}
            </div>
            <h3 class="home-notice-heading">${escapeHtml(top.title)}</h3>
          </div>
          ${bodyBoxHtml}
          ${rsvpHtml}
          ${secondHtml}
        </article>
        ${activePollBannerHtml}
      </section>
    `;
  }

  function renderGracePanelHtml() {
    if (isLoading && !latestGraces.length) {
      return `<div class="skel-list" aria-busy="true"><div class="skel-line is-med"></div><div class="skel-line is-full"></div><div class="skel-line is-short"></div></div>`;
    }
    if (!latestGraces.length) {
      return `
        <div class="home-feed-empty-wrap">
          <p class="home-feed-empty">?꾩쭅 ?섎닠吏????湲???놁뼱??</p>
          <button type="button" class="home-feed-more-btn" data-home-start-grace="1">+ ????섎늻湲???/button>
        </div>
      `;
    }

    const itemsHtml = latestGraces
      .map((p) => {
        const catLabel = GRACE_CATEGORY_LABELS[p.category] || "???;
        const avatarBg = getMemberColor(p.user_id);
        const firstImg = (p.media_items || []).find(
          (m) => m.type === "image" && m.path && signedUrls[m.path]
        );
        const firstYt = (p.media_items || []).find(
          (m) => m.type === "youtube" && m.videoId
        );
        const thumbUrl = firstImg
          ? signedUrls[firstImg.path]
          : firstYt
            ? `https://img.youtube.com/vi/${firstYt.videoId}/hqdefault.jpg`
            : "";

        return `
          <button type="button" class="home-mini-item" data-home-go-tab="grace">
            <div class="home-mini-item-main">
              <div class="home-mini-meta">
                <span class="member-avatar home-mini-avatar" style="background:${escapeHtml(avatarBg)};" aria-hidden="true">${escapeHtml(getInitials(p.author_name))}</span>
                <strong class="home-mini-author">${escapeHtml(p.author_name)}</strong>
                <span class="feed-cat-pill is-${escapeHtml(p.category)} home-mini-cat">${escapeHtml(catLabel)}</span>
                <span class="home-mini-time">${escapeHtml(formatRelativeTime(p.created_at))}</span>
              </div>
              <p class="home-mini-text">${escapeHtml(p.content)}</p>
            </div>
            ${thumbUrl ? `<img src="${escapeHtml(thumbUrl)}" alt="" class="home-mini-thumb" loading="lazy" decoding="async" />` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="home-mini-list">${itemsHtml}</div>
      <button type="button" class="home-feed-more-btn" data-home-go-tab="grace">????섎닎 ?꾩껜 蹂닿린 ??/button>
    `;
  }

  function renderPrayerPanelHtml() {
    if (isLoading && !latestPrayers.length) {
      return `<div class="skel-list" aria-busy="true"><div class="skel-line is-med"></div><div class="skel-line is-full"></div><div class="skel-line is-short"></div></div>`;
    }
    if (!latestPrayers.length) {
      return `
        <div class="home-feed-empty-wrap">
          <p class="home-feed-empty">?꾩쭅 ?щ씪??湲곕룄?쒕ぉ???놁뼱??</p>
          <button type="button" class="home-feed-more-btn" data-home-start-prayer="1">+ 湲곕룄?쒕ぉ ?щ━湲???/button>
        </div>
      `;
    }

    const uid = state.currentUser && state.currentUser.id;
    const itemsHtml = latestPrayers
      .map((p) => {
        const isAnswered = p.status === "answered";
        const reactions = Array.isArray(p.reactions) ? p.reactions : [];
        const hasReacted = Boolean(uid && reactions.some((r) => r.user_id === uid));
        let badge = `<span class="prayer-status-badge is-praying home-mini-badge">?솋 湲곕룄以?/span>`;
        if (isAnswered) badge = `<span class="prayer-status-badge is-answered home-mini-badge">?럦 ?묐떟??/span>`;
        else if (p.is_urgent) badge = `<span class="prayer-status-badge is-urgent home-mini-badge">?뵦 湲닿툒</span>`;

        return `
          <div class="home-mini-prayer-row">
            <button type="button" class="home-mini-prayer-body" data-home-go-tab="prayer">
              <div class="home-mini-meta">
                ${badge}
                <strong class="home-mini-author">${escapeHtml(p.author_name)}</strong>
                <span class="home-mini-time">${escapeHtml(formatRelativeTime(p.created_at))}</span>
              </div>
              <p class="home-mini-text">${escapeHtml(p.content)}</p>
            </button>
            <button type="button" class="home-prayer-mini-btn${hasReacted ? " is-active" : ""}" data-home-pray-id="${escapeHtml(p.id)}" aria-pressed="${hasReacted}" aria-label="?④퍡 湲곕룄?댁슂">
              <span>?솋</span>
              <strong>${reactions.length}</strong>
            </button>
          </div>
        `;
      })
      .join("");

    return `
      <div class="home-mini-list">${itemsHtml}</div>
      <button type="button" class="home-feed-more-btn" data-home-go-tab="prayer">湲곕룄 ?섎닎 ?꾩껜 蹂닿린 ??/button>
    `;
  }

  function renderAlbumPanelHtml() {
    if (isLoading && !latestPhotos.length) {
      return `<div class="skel-grid-3" aria-busy="true"><div class="skel-square"></div><div class="skel-square"></div><div class="skel-square"></div></div>`;
    }
    if (!latestPhotos.length) {
      return `
        <div class="home-feed-empty-wrap">
          <p class="home-feed-empty">?꾩쭅 ?щ씪???ъ쭊쨌?곸긽???놁뼱??</p>
          <button type="button" class="home-feed-more-btn" data-home-open-album="1">+ ?ъ쭊 ?щ━??媛湲???/button>
        </div>
      `;
    }

    const tilesHtml = latestPhotos
      .map((entry, idx) => {
        const inner = entry.thumbUrl
          ? `<img src="${escapeHtml(entry.thumbUrl)}" alt="${escapeHtml(entry.title)}" loading="lazy" decoding="async" />`
          : `<video muted playsinline preload="metadata" src="${escapeHtml(entry.videoUrl)}"></video>`;
        return `
          <button type="button" class="home-album-tile" data-home-lb-idx="${idx}" aria-label="${escapeHtml(entry.title)} ?ш쾶 蹂닿린">
            ${inner}
            ${entry.hasVideo ? `<span class="album-video-badge" aria-hidden="true">??/span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="home-album-grid-3">${tilesHtml}</div>
      <button type="button" class="home-feed-more-btn" data-home-open-album="1">?곕━ ?ъ쭊泥??꾩껜 蹂닿린 ??/button>
    `;
  }

  function render() {
    if (!rootEl) return;

    const displayName =
      state.currentUser && state.member
        ? getUserDisplayName(state.currentUser, state.member)
        : "?뺤젣";
    const avatarBg = (state.member && state.member.avatar_color) || "#1B2A4A";
    const memberCount = (state.members || []).length;
    const meetPillLabel = memberCount > 0 ? `6bro ${memberCount}紐??? : "?곕━ 紐⑥엫 ??;

    let feedBodyHtml = "";
    if (activeFeedTab === "prayer") feedBodyHtml = renderPrayerPanelHtml();
    else if (activeFeedTab === "album") feedBodyHtml = renderAlbumPanelHtml();
    else feedBodyHtml = renderGracePanelHtml();

    rootEl.innerHTML = `
      <div class="home-greeting-row">
        <div class="home-greeting-left">
          <span class="home-user-avatar" style="background:${escapeHtml(avatarBg)};" aria-hidden="true">${escapeHtml(getInitials(displayName))}</span>
          <div class="home-greeting-copy">
            <strong class="home-greeting-name">${escapeHtml(displayName)} ?뺤젣??/strong>
            <span class="home-greeting-sub">${escapeHtml(getTimeGreeting())}</span>
          </div>
        </div>
        <button type="button" id="homeMeetPillBtn" class="home-streak-pill" aria-label="6bro 硫ㅻ쾭 諛?紐⑥엫 ?닿린">
          ${ICON_SVG.meet}<span>${escapeHtml(meetPillLabel)}</span>
        </button>
      </div>

      ${renderBirthdayRibbonHtml()}

      ${renderSermonHeroHtml()}

      ${renderNoticeCardHtml()}

      <section class="paper-card home-feed-shell" aria-label="怨듬룞泥?理쒓렐 ?뚯떇">
        <div class="home-feed-switch" role="tablist" aria-label="理쒓렐 ?뚯떇 ?좏깮">
          <button type="button" class="home-feed-tab-btn${activeFeedTab === "grace" ? " is-active" : ""}" data-home-feed-tab="grace" role="tab" aria-selected="${activeFeedTab === "grace"}">
            理쒓렐 ???<span class="home-tab-count">${totalGraceCount}</span>
          </button>
          <button type="button" class="home-feed-tab-btn${activeFeedTab === "prayer" ? " is-active" : ""}" data-home-feed-tab="prayer" role="tab" aria-selected="${activeFeedTab === "prayer"}">
            ?④퍡 湲곕룄 <span class="home-tab-count">${totalPrayerCount}</span>
          </button>
          <button type="button" class="home-feed-tab-btn${activeFeedTab === "album" ? " is-active" : ""}" data-home-feed-tab="album" role="tab" aria-selected="${activeFeedTab === "album"}">
            ?ъ쭊泥?<span class="home-tab-count">${totalPhotoCount}</span>
          </button>
        </div>

        <div class="home-feed-body">
          ${feedBodyHtml}
        </div>
      </section>
    `;

    bindEvents();
  }

  function bindEvents() {
    if (!rootEl) return;

    const meetPillBtn = document.getElementById("homeMeetPillBtn");
    if (meetPillBtn) {
      meetPillBtn.addEventListener("click", () => {
        if (typeof onOpenNotesSection === "function") onOpenNotesSection("profile");
      });
    }

    const bdayBtn = document.getElementById("homeBirthdayBtn");
    if (bdayBtn) {
      bdayBtn.addEventListener("click", () => {
        const name = bdayBtn.dataset.bdayName || "?뺤젣";
        if (typeof onStartGraceWrite === "function") {
          onStartGraceWrite({
            defaultCategory: "church",
            defaultMood: "媛먯궗",
            prefillText: `${name} ?뺤젣?? ?앹씪??吏꾩떖?쇰줈 異뺥븯?섍퀬 異뺣났?⑸땲?? `
          });
        }
      });
    }

    rootEl.querySelectorAll("[data-home-sermon-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.homeSermonCh;
        if (next && next !== homeSermonChurch) {
          homeSermonChurch = next;
          homePlayingVideoId = "";
          render();
        }
      });
    });

    const allSermonsBtn = document.getElementById("homeAllSermonsBtn");
    if (allSermonsBtn) {
      allSermonsBtn.addEventListener("click", () => {
        const s = getFeaturedHomeSermon();
        if (typeof onOpenSermon === "function") {
          onOpenSermon(s ? s.videoId : "", homeSermonChurch);
        } else if (typeof onGoTab === "function") {
          onGoTab("sermon");
        }
      });
    }

    const playSermonBtn = document.getElementById("homePlaySermonBtn");
    if (playSermonBtn) {
      playSermonBtn.addEventListener("click", () => {
        const s = getFeaturedHomeSermon();
        if (s) {
          homePlayingVideoId = s.videoId;
          render();
        }
      });
    }

    const playAudioBtn = document.getElementById("homePlayAudioBtn");
    if (playAudioBtn) {
      playAudioBtn.addEventListener("click", () => {
        const s = getFeaturedHomeSermon();
        if (s && s.audioUrl && typeof onPlaySermonAudio === "function") {
          onPlaySermonAudio({
            videoId: s.videoId,
            title: s.title,
            preacher: s.preacher,
            churchName: s.churchName,
            audioUrl: s.audioUrl
          });
        }
      });
    }

    const openSermonBtn = document.getElementById("homeOpenSermonBtn");
    if (openSermonBtn) {
      openSermonBtn.addEventListener("click", () => {
        const s = getFeaturedHomeSermon();
        if (typeof onOpenSermon === "function") {
          onOpenSermon(s ? s.videoId : "", homeSermonChurch);
        } else if (typeof onGoTab === "function") {
          onGoTab("sermon");
        }
      });
    }

    const shareSermonGraceBtn = document.getElementById("homeShareSermonGraceBtn");
    if (shareSermonGraceBtn) {
      shareSermonGraceBtn.addEventListener("click", () => {
        const s = getFeaturedHomeSermon();
        if (!s || typeof onStartGraceWrite !== "function") return;
        onStartGraceWrite({
          sermonContext: {
            videoId: s.videoId,
            title: s.title,
            churchName: s.churchName
          }
        });
      });
    }

    const openNotices = () => {
      if (typeof onOpenNotesSection === "function") onOpenNotesSection("notices");
    };
    const noticeAllBtn = document.getElementById("homeNoticeAllBtn");
    if (noticeAllBtn) noticeAllBtn.addEventListener("click", openNotices);
    const noticeBtn = document.getElementById("homeNoticeBtn");
    if (noticeBtn) {
      noticeBtn.addEventListener("click", openNotices);
      noticeBtn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openNotices();
        }
      });
    }
    const noticeSecondZone = document.getElementById("homeNoticeSecondZone");
    if (noticeSecondZone) noticeSecondZone.addEventListener("click", openNotices);

    const activePollBtn = document.getElementById("homeActivePollBtn");
    if (activePollBtn) {
      activePollBtn.addEventListener("click", () => {
        if (typeof onOpenNotesSection === "function") onOpenNotesSection("polls");
      });
    }

    rootEl.querySelectorAll("[data-home-read-notice]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!state.currentUser || !state.member) return;
        const noticeId = btn.dataset.homeReadNotice;
        const notice = allNotices.find((n) => n.id === noticeId);
        if (!notice) return;
        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        if (!Array.isArray(notice.reads)) notice.reads = [];
        const idx = notice.reads.findIndex((r) => r.user_id === uid);
        const hasRead = idx !== -1;
        if (hasRead) notice.reads.splice(idx, 1);
        else notice.reads.push({ notice_id: noticeId, user_id: uid, user_name: userName });
        render();

        const ok = await toggleNoticeRead({ noticeId, userId: uid, userName, hasRead });
        if (!ok) {
          showToast("?뺤씤 泥댄겕 ??μ뿉 ?ㅽ뙣?덉뒿?덈떎.");
          await refresh({ force: true });
        } else if (typeof onRsvpChanged === "function") {
          onRsvpChanged();
        }
      });
    });

    rootEl.querySelectorAll("[data-home-rsvp]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!state.currentUser || !state.member) {
          showToast("濡쒓렇????李몄꽍 ?щ?瑜??좏깮?????덉뼱??");
          return;
        }
        const noticeId = btn.dataset.homeRsvpNotice;
        const nextStatus = btn.dataset.homeRsvp;
        const notice = allNotices.find((n) => n.id === noticeId);
        if (!notice) return;

        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        if (!Array.isArray(notice.rsvps)) notice.rsvps = [];
        const prevIdx = notice.rsvps.findIndex((r) => r.user_id === uid);
        const currentStatus = prevIdx !== -1 ? notice.rsvps[prevIdx].status : "";

        if (currentStatus === nextStatus) {
          notice.rsvps.splice(prevIdx, 1);
        } else if (prevIdx !== -1) {
          notice.rsvps[prevIdx].status = nextStatus;
          notice.rsvps[prevIdx].user_name = userName;
        } else {
          notice.rsvps.push({ notice_id: noticeId, user_id: uid, user_name: userName, status: nextStatus });
        }
        render();

        const ok = await toggleNoticeRsvp({
          noticeId,
          userId: uid,
          userName,
          status: nextStatus,
          currentStatus
        });
        if (!ok) {
          showToast("李몄꽍 ?щ? ???以??ㅻ쪟媛 諛쒖깮?덉뒿?덈떎.");
          await refresh({ force: true });
        } else if (typeof onRsvpChanged === "function") {
          onRsvpChanged();
        }
      });
    });

    rootEl.querySelectorAll("[data-home-feed-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.homeFeedTab;
        if (next && next !== activeFeedTab) {
          userPickedFeedTab = true;
          activeFeedTab = next;
          render();
        }
      });
    });

    rootEl.querySelectorAll("[data-home-go-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onGoTab === "function") onGoTab(btn.dataset.homeGoTab);
      });
    });

    rootEl.querySelectorAll("[data-home-start-grace]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onStartGraceWrite === "function") onStartGraceWrite();
        else if (typeof onGoTab === "function") onGoTab("grace");
      });
    });

    rootEl.querySelectorAll("[data-home-start-prayer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onStartPrayerWrite === "function") onStartPrayerWrite();
        else if (typeof onGoTab === "function") onGoTab("prayer");
      });
    });

    rootEl.querySelectorAll("[data-home-open-album]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onOpenNotesSection === "function") onOpenNotesSection("album");
      });
    });

    rootEl.querySelectorAll("[data-home-pray-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prayerId = btn.dataset.homePrayId;
        const p = latestPrayers.find((x) => x.id === prayerId);
        if (!p || !state.currentUser || !state.member) return;
        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        if (!Array.isArray(p.reactions)) p.reactions = [];
        const idx = p.reactions.findIndex((r) => r.user_id === uid);
        const hasReacted = idx !== -1;

        if (hasReacted) p.reactions.splice(idx, 1);
        else p.reactions.push({ prayer_id: prayerId, user_id: uid, user_name: userName });
        render();

        const ok = await togglePrayerReaction({
          prayerId,
          userId: uid,
          userName,
          hasReacted
        });
        if (!ok) {
          showToast("湲곕룄 ?쒖떆 泥섎━ 以??ㅻ쪟媛 諛쒖깮?덉뒿?덈떎.");
          await refresh({ force: true });
        } else if (typeof onPrayerToggled === "function") {
          onPrayerToggled();
        }
      });
    });

    rootEl.querySelectorAll("[data-home-lb-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = latestPhotos[Number(btn.dataset.homeLbIdx)];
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
            entry.comments = nextComments;
            const raw = albumRawItems.find((a) => a.id === entry.id);
            if (raw) raw.comments = nextComments;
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
                  await refresh({ force: true });
                  if (typeof onAlbumChanged === "function") onAlbumChanged();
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

  return { render, refresh };
}
