import {
  escapeHtml,
  formatShortDate,
  formatRelativeTime,
  getEventCountdown,
  getInitials,
  getTodayLocalIso,
  calcStreakDays,
  showToast
} from "./utils.js?v=18";
import {
  getUserDisplayName,
  fetchMonthQtCheckins,
  fetchGroupNotices,
  fetchGracePosts,
  fetchPrayerRequests,
  togglePrayerReaction,
  fetchAlbumItems,
  deleteAlbumItem,
  createSignedMediaUrls
} from "./supabaseSync.js?v=18";

const GRACE_CATEGORY_LABELS = {
  qt: "QT",
  worship: "찬양",
  word: "말씀",
  church: "교회",
  family: "가정",
  work: "직장"
};

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
const HOME_REFRESH_COOLDOWN_MS = 15000;

const ICON_SVG = {
  sprout: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V11"></path><path d="M12 11C12 7 8.5 4.5 4 5c.5 4.5 3.5 7 8 6z"></path><path d="M12 13c0-4 3.5-6.5 8-6-.5 4.5-3.5 7-8 6z"></path></svg>`,
  calendar: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2.5"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`,
  bell: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2.2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`,
  pin: `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"></path><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 0-2H8a1 1 0 0 0 0 2 1 1 0 0 1 1 1v3.76z"></path></svg>`
};

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "좋은 아침이에요";
  if (hour >= 12 && hour < 18) return "은혜로운 하루 보내세요";
  return "오늘 하루도 수고하셨어요";
}

function getKoreanWeekday(isoDate) {
  const parts = String(isoDate || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return WEEKDAYS_KO[d.getDay()] || "";
}

export function createHomeModule(state, callbacks = {}) {
  const {
    onGoTab = null,
    onOpenNotesSection = null,
    onOpenLightbox = null,
    onPrayerToggled = null,
    onAlbumChanged = null,
    onStartGraceWrite = null,
    onStartPrayerWrite = null
  } = callbacks;

  const rootEl = document.getElementById("homeRoot");

  let activeFeedTab = "grace"; // "grace" | "prayer" | "album"
  let userPickedFeedTab = false;
  let lastFetchedAt = 0;

  let todayCheckins = [];
  let allNotices = [];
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

  function findTodayQtEntry() {
    const list = Array.isArray(state.qtEntries) ? state.qtEntries : [];
    if (!list.length) return null;
    const todayIso = getTodayLocalIso();
    const exact = list.find((e) => e.date === todayIso);
    if (exact) return exact;
    if (todayIso < list[0].date) return list[0];
    return list[list.length - 1];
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
        title: item.title || `#${item.album_tag || "모임"}`,
        caption: item.caption || "",
        authorName: item.author_name || "형제",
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
        title: GRACE_CATEGORY_LABELS[post.category] || "은혜 나눔",
        caption: post.content || "",
        authorName: post.author_name || "형제",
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
      todayCheckins = [];
      allNotices = [];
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
      const todayIso = getTodayLocalIso();
      const ym = todayIso.slice(0, 7);
      const [monthCheckins, notices, graces, prayers, albums] = await Promise.all([
        fetchMonthQtCheckins(ym),
        fetchGroupNotices(),
        fetchGracePosts({ category: "all" }),
        fetchPrayerRequests({ status: "all" }),
        fetchAlbumItems()
      ]);

      todayCheckins = (monthCheckins || []).filter((c) => c.qt_date === todayIso);
      allNotices = notices || [];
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

      // 스마트 기본 탭: 사용자가 직접 고르기 전까지 비어 있지 않은 첫 탭 자동 오픈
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

  function renderNoticeCardHtml() {
    const headerHtml = `
      <div class="home-section-head">
        <span class="home-section-label">${ICON_SVG.bell}공지 · 안내</span>
        <button type="button" id="homeNoticeAllBtn" class="home-section-more-btn">
          ${allNotices.length ? "전체 보기 ›" : "등록하기 ›"}
        </button>
      </div>
    `;

    if (!allNotices.length) {
      return `
        <section class="home-notice-section" aria-label="공지 및 안내사항">
          ${headerHtml}
          <button type="button" id="homeNoticeBtn" class="home-notice-editorial is-empty">
            <span class="home-notice-empty-icon" aria-hidden="true">${ICON_SVG.bell}</span>
            <span class="home-notice-empty-copy">등록된 공지 · 안내가 없어요</span>
            <span class="home-notice-empty-cta">등록하기 ›</span>
          </button>
        </section>
      `;
    }

    const top = allNotices[0];
    const second = allNotices[1] || null;
    const countdown = top.event_date ? getEventCountdown(top.event_date) : null;

    const topStripLeft = countdown
      ? `
          ${top.is_pinned ? `<span class="home-notice-pin-pill">${ICON_SVG.pin}고정</span>` : ""}
          <span class="home-notice-date-text">${ICON_SVG.calendar}${escapeHtml(countdown.fullDate)}</span>
        `
      : `
          ${top.is_pinned ? `<span class="home-notice-pin-pill">${ICON_SVG.pin}고정</span>` : `<span class="home-notice-type-pill">안내사항</span>`}
          <span class="home-notice-date-text is-muted">${escapeHtml(formatRelativeTime(top.created_at))}</span>
        `;

    const ddayPillHtml = countdown
      ? `<span class="home-dday-pill${countdown.isSoon ? " is-soon" : countdown.isPast ? " is-past" : ""}">${escapeHtml(countdown.ddayLabel)}</span>`
      : "";

    const bodyBoxHtml = top.content
      ? `
          <div class="home-notice-divider" aria-hidden="true"></div>
          <div class="home-notice-body-box">
            <p class="home-notice-preview">${escapeHtml(top.content)}</p>
          </div>
        `
      : "";

    const secondHtml = second
      ? `
          <div class="home-notice-second">
            <span class="home-notice-second-text">• ${escapeHtml(second.title)}</span>
            ${allNotices.length > 2 ? `<span class="home-notice-extra">+${allNotices.length - 2}</span>` : ""}
          </div>
        `
      : "";

    return `
      <section class="home-notice-section" aria-label="공지 및 안내사항">
        ${headerHtml}
        <button type="button" id="homeNoticeBtn" class="home-notice-editorial">
          <div class="home-notice-top-strip">
            <div class="home-notice-top-left">${topStripLeft}</div>
            ${ddayPillHtml}
          </div>
          <h3 class="home-notice-heading">${escapeHtml(top.title)}</h3>
          ${bodyBoxHtml}
          ${secondHtml}
        </button>
      </section>
    `;
  }

  function renderGracePanelHtml() {
    if (isLoading && !latestGraces.length) {
      return `<p class="home-feed-empty">최근 은혜를 불러오고 있습니다...</p>`;
    }
    if (!latestGraces.length) {
      return `
        <div class="home-feed-empty-wrap">
          <p class="home-feed-empty">아직 나눠진 은혜 글이 없어요.</p>
          <button type="button" class="home-feed-more-btn" data-home-start-grace="1">+ 은혜 나누기 ›</button>
        </div>
      `;
    }

    const itemsHtml = latestGraces
      .map((p) => {
        const catLabel = GRACE_CATEGORY_LABELS[p.category] || "은혜";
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
      <button type="button" class="home-feed-more-btn" data-home-go-tab="grace">은혜 나눔 전체 보기 ›</button>
    `;
  }

  function renderPrayerPanelHtml() {
    if (isLoading && !latestPrayers.length) {
      return `<p class="home-feed-empty">기도제목을 불러오고 있습니다...</p>`;
    }
    if (!latestPrayers.length) {
      return `
        <div class="home-feed-empty-wrap">
          <p class="home-feed-empty">아직 올라온 기도제목이 없어요.</p>
          <button type="button" class="home-feed-more-btn" data-home-start-prayer="1">+ 기도제목 올리기 ›</button>
        </div>
      `;
    }

    const uid = state.currentUser && state.currentUser.id;
    const itemsHtml = latestPrayers
      .map((p) => {
        const isAnswered = p.status === "answered";
        const reactions = Array.isArray(p.reactions) ? p.reactions : [];
        const hasReacted = Boolean(uid && reactions.some((r) => r.user_id === uid));
        let badge = `<span class="prayer-status-badge is-praying home-mini-badge">🙏 기도중</span>`;
        if (isAnswered) badge = `<span class="prayer-status-badge is-answered home-mini-badge">🎉 응답됨</span>`;
        else if (p.is_urgent) badge = `<span class="prayer-status-badge is-urgent home-mini-badge">🔥 긴급</span>`;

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
            <button type="button" class="home-prayer-mini-btn${hasReacted ? " is-active" : ""}" data-home-pray-id="${escapeHtml(p.id)}" aria-pressed="${hasReacted}" aria-label="함께 기도해요">
              <span>🙏</span>
              <strong>${reactions.length}</strong>
            </button>
          </div>
        `;
      })
      .join("");

    return `
      <div class="home-mini-list">${itemsHtml}</div>
      <button type="button" class="home-feed-more-btn" data-home-go-tab="prayer">기도 나눔 전체 보기 ›</button>
    `;
  }

  function renderAlbumPanelHtml() {
    if (isLoading && !latestPhotos.length) {
      return `<p class="home-feed-empty">사진첩을 불러오고 있습니다...</p>`;
    }
    if (!latestPhotos.length) {
      return `
        <div class="home-feed-empty-wrap">
          <p class="home-feed-empty">아직 올라온 사진·영상이 없어요.</p>
          <button type="button" class="home-feed-more-btn" data-home-open-album="1">+ 사진 올리러 가기 ›</button>
        </div>
      `;
    }

    const tilesHtml = latestPhotos
      .map((entry, idx) => {
        const inner = entry.thumbUrl
          ? `<img src="${escapeHtml(entry.thumbUrl)}" alt="${escapeHtml(entry.title)}" loading="lazy" decoding="async" />`
          : `<video muted playsinline preload="metadata" src="${escapeHtml(entry.videoUrl)}"></video>`;
        return `
          <button type="button" class="home-album-tile" data-home-lb-idx="${idx}" aria-label="${escapeHtml(entry.title)} 크게 보기">
            ${inner}
            ${entry.hasVideo ? `<span class="album-video-badge" aria-hidden="true">▶</span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="home-album-grid-3">${tilesHtml}</div>
      <button type="button" class="home-feed-more-btn" data-home-open-album="1">우리 사진첩 전체 보기 ›</button>
    `;
  }

  function render() {
    if (!rootEl) return;

    const todayIso = getTodayLocalIso();
    const shortToday = formatShortDate(todayIso);
    const weekday = getKoreanWeekday(todayIso);
    const displayName =
      state.currentUser && state.member
        ? getUserDisplayName(state.currentUser, state.member)
        : "형제";
    const avatarBg = (state.member && state.member.avatar_color) || "#1B2A4A";
    const streakDays = calcStreakDays(state.qtRecords || {});
    const statusPillHtml = streakDays > 0
      ? `${ICON_SVG.sprout}<span>연속 ${streakDays}일</span>`
      : `${ICON_SVG.calendar}<span>묵상 달력 ›</span>`;

    const todayEntry = findTodayQtEntry();
    const todayRec = todayEntry && state.qtRecords ? state.qtRecords[todayEntry.date] : null;
    const isTodayDone = Boolean(todayRec && todayRec.completed);

    const heroTitle = (todayEntry && todayEntry.title) || "오늘의 한구절 묵상";
    const heroRef = (todayEntry && (todayEntry.key_verse_ref || todayEntry.passage_ref)) || "";
    const heroVerse = (todayEntry && todayEntry.key_verse) || "말씀을 불러오고 있습니다...";
    const checkinsText = `함께 묵상 ${todayCheckins.length}명 ›`;

    let feedBodyHtml = "";
    if (activeFeedTab === "prayer") feedBodyHtml = renderPrayerPanelHtml();
    else if (activeFeedTab === "album") feedBodyHtml = renderAlbumPanelHtml();
    else feedBodyHtml = renderGracePanelHtml();

    rootEl.innerHTML = `
      <div class="home-greeting-row">
        <div class="home-greeting-left">
          <span class="home-user-avatar" style="background:${escapeHtml(avatarBg)};" aria-hidden="true">${escapeHtml(getInitials(displayName))}</span>
          <div class="home-greeting-copy">
            <strong class="home-greeting-name">${escapeHtml(displayName)} 형제님</strong>
            <span class="home-greeting-sub">${escapeHtml(getTimeGreeting())}</span>
          </div>
        </div>
        <button type="button" id="homeStatusPillBtn" class="home-streak-pill${streakDays > 0 ? " is-active" : ""}" aria-label="함께 보는 묵상 달력 열기">${statusPillHtml}</button>
      </div>

      <article class="home-qt-hero">
        <div class="home-qt-top">
          <span class="home-qt-eyebrow">오늘의 말씀 · ${escapeHtml(shortToday)}${weekday ? ` (${weekday})` : ""}</span>
          <button type="button" id="homeCheckinsBtn" class="home-qt-bros-pill" aria-label="함께 묵상한 형제 확인">${checkinsText}</button>
        </div>
        <h2 class="home-qt-title">${escapeHtml(heroTitle)}</h2>
        ${heroRef ? `<p class="home-qt-ref">${escapeHtml(heroRef)}</p>` : ""}
        <div class="home-qt-verse-box">
          <p class="home-qt-verse">${escapeHtml(heroVerse)}</p>
        </div>
        <div class="home-qt-cta-row">
          <button type="button" id="homeOpenQtBtn" class="home-qt-cta${isTodayDone ? " is-done" : " is-gold"}">
            ${isTodayDone ? "오늘 묵상 완료 ✓ · 다시 보기" : "오늘 묵상하기 →"}
          </button>
          <button type="button" id="homeCopyVerseBtn" class="home-qt-copy-btn" aria-label="오늘의 한 구절 복사" title="구절 복사">
            ${ICON_SVG.copy}<span>복사</span>
          </button>
        </div>
      </article>

      ${renderNoticeCardHtml()}

      <section class="paper-card home-feed-shell" aria-label="공동체 최근 소식">
        <div class="home-feed-switch" role="tablist" aria-label="최근 소식 선택">
          <button type="button" class="home-feed-tab-btn${activeFeedTab === "grace" ? " is-active" : ""}" data-home-feed-tab="grace" role="tab" aria-selected="${activeFeedTab === "grace"}">
            최근 은혜 <span class="home-tab-count">${totalGraceCount}</span>
          </button>
          <button type="button" class="home-feed-tab-btn${activeFeedTab === "prayer" ? " is-active" : ""}" data-home-feed-tab="prayer" role="tab" aria-selected="${activeFeedTab === "prayer"}">
            함께 기도 <span class="home-tab-count">${totalPrayerCount}</span>
          </button>
          <button type="button" class="home-feed-tab-btn${activeFeedTab === "album" ? " is-active" : ""}" data-home-feed-tab="album" role="tab" aria-selected="${activeFeedTab === "album"}">
            사진첩 <span class="home-tab-count">${totalPhotoCount}</span>
          </button>
        </div>

        <div class="home-feed-body">
          ${feedBodyHtml}
        </div>
      </section>
    `;

    bindEvents(heroVerse, heroRef);
  }

  function bindEvents(heroVerse, heroRef) {
    if (!rootEl) return;

    const statusPillBtn = document.getElementById("homeStatusPillBtn");
    if (statusPillBtn) {
      statusPillBtn.addEventListener("click", () => {
        if (typeof onOpenNotesSection === "function") onOpenNotesSection("calendar");
      });
    }

    const openQtBtn = document.getElementById("homeOpenQtBtn");
    if (openQtBtn) {
      openQtBtn.addEventListener("click", () => {
        if (typeof onGoTab === "function") onGoTab("qt");
      });
    }

    const checkinsBtn = document.getElementById("homeCheckinsBtn");
    if (checkinsBtn) {
      checkinsBtn.addEventListener("click", () => {
        if (typeof onOpenNotesSection === "function") onOpenNotesSection("calendar");
      });
    }

    const copyBtn = document.getElementById("homeCopyVerseBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const text = `${heroVerse}\n(${heroRef}) - 6bro 한구절 묵상`;
        try {
          await navigator.clipboard.writeText(text);
          showToast("말씀 구절을 복사했습니다.");
        } catch {
          showToast("복사 기능을 사용할 수 없는 환경입니다.");
        }
      });
    }

    const openNotices = () => {
      if (typeof onOpenNotesSection === "function") onOpenNotesSection("notices");
    };
    const noticeAllBtn = document.getElementById("homeNoticeAllBtn");
    if (noticeAllBtn) noticeAllBtn.addEventListener("click", openNotices);
    const noticeBtn = document.getElementById("homeNoticeBtn");
    if (noticeBtn) noticeBtn.addEventListener("click", openNotices);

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
          showToast("기도 표시 처리 중 오류가 발생했습니다.");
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
                if (!window.confirm("이 사진첩 게시물을 삭제할까요?")) return false;
                const ok = await deleteAlbumItem(entry.id, entry.rawMedia);
                if (ok) {
                  showToast("삭제했습니다.");
                  await refresh({ force: true });
                  if (typeof onAlbumChanged === "function") onAlbumChanged();
                } else {
                  showToast("삭제에 실패했습니다.");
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
