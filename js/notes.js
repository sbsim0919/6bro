import {
  escapeHtml,
  formatShortDate,
  formatRelativeTime,
  getEventCountdown,
  parseSafeWebUrl,
  getInitials,
  copyTextToClipboard,
  showToast,
  showConfirmDialog
} from "./utils.js?v=23";
import {
  getUserDisplayName,
  fetchGroupNotices,
  createGroupNotice,
  updateGroupNotice,
  deleteGroupNotice,
  toggleNoticeRsvp,
  toggleNoticeRead,
  updateMyDisplayName,
  updateMyBirthday,
  fetchAllMembers
} from "./supabaseSync.js?v=23";

const ICON_PHONE = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"></rect><line x1="10.5" y1="18" x2="13.5" y2="18"></line></svg>`;
const ICON_PIN = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"></path><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 0-2H8a1 1 0 0 0 0 2 1 1 0 0 1 1 1v3.76z"></path></svg>`;
const ICON_CAL = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2.5"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`;
const ICON_MAP_PIN = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
const ICON_SHARE = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;

const NOTICE_TYPE_LABELS = {
  regular: "정기모임",
  flash: "⚡ 번개",
  notice: "공지"
};

export function createNotesModule(state, callbacks = {}) {
  const {
    onSignOut = null,
    onOpenInstallGuide = null,
    albumModule = null,
    pollsModule = null,
    onNoticeChanged = null,
    onMemberNameUpdated = null,
    onNavigateForward = null
  } = callbacks;

  const menuSection = document.getElementById("myNoteMenuSection");
  const menuCards = document.querySelectorAll(".mynote-hub-card[data-note-section]");
  const backBtns = document.querySelectorAll('[data-notes-back="menu"]');

  const overviewNoticeMetric = document.getElementById("overviewNoticeMetric");
  const overviewNoticeSub = document.getElementById("overviewNoticeSub");
  const overviewPollMetric = document.getElementById("overviewPollMetric");
  const overviewPollSub = document.getElementById("overviewPollSub");
  const overviewAlbumMetric = document.getElementById("overviewAlbumMetric");
  const overviewAlbumSub = document.getElementById("overviewAlbumSub");
  const overviewAlbumThumbs = document.getElementById("overviewAlbumThumbs");
  const overviewProfileMetric = document.getElementById("overviewProfileMetric");
  const overviewProfileSub = document.getElementById("overviewProfileSub");

  const noticesView = document.getElementById("myNoteNoticesView");
  const pollsView = document.getElementById("myNotePollsView");
  const albumView = document.getElementById("myNoteAlbumView");
  const profileView = document.getElementById("myNoteProfileView");

  const noticesRoot = document.getElementById("myNoteNoticesRoot");
  const profileRoot = document.getElementById("myNoteProfileRoot");

  // Notice modal
  const noticeModal = document.getElementById("noticeWriteModal");
  const noticeModalTitle = document.getElementById("noticeModalTitle");
  const noticeTypeChips = document.getElementById("noticeTypeChips");
  const noticeScheduleFields = document.getElementById("noticeScheduleFields");
  const noticeTitleInput = document.getElementById("noticeTitleInput");
  const noticeDateInput = document.getElementById("noticeDateInput");
  const noticeTimeInput = document.getElementById("noticeTimeInput");
  const noticeLocationNameInput = document.getElementById("noticeLocationNameInput");
  const noticeMaxCapInput = document.getElementById("noticeMaxCapInput");
  const noticeLocationInput = document.getElementById("noticeLocationInput");
  const noticeContentInput = document.getElementById("noticeContentInput");
  const noticeRsvpRow = document.getElementById("noticeRsvpRow");
  const noticeRsvpChk = document.getElementById("noticeRsvpChk");
  const noticeMandatoryRow = document.getElementById("noticeMandatoryRow");
  const noticeMandatoryChk = document.getElementById("noticeMandatoryChk");
  const noticePinnedRow = document.getElementById("noticePinnedRow");
  const noticePinnedChk = document.getElementById("noticePinnedChk");
  const noticeError = document.getElementById("noticeWriteError");
  const noticeCancelBtn = document.getElementById("noticeWriteCancelBtn");
  const noticeSubmitBtn = document.getElementById("noticeWriteSubmitBtn");

  let activeSection = "menu"; // "menu" | "notices" | "polls" | "album" | "profile"
  let activeNoticeFilter = "all"; // "all" | "notice" | "regular" | "flash"
  let modalNoticeType = "regular";
  let notices = [];
  let editingNoticeId = null;

  async function refreshHubData() {
    if (!state.currentUser || !state.member) return;
    const tasks = [fetchGroupNotices(), fetchAllMembers()];
    if (pollsModule) tasks.push(pollsModule.refresh());
    const [fetchedNotices, members] = await Promise.all(tasks);
    notices = fetchedNotices;
    state.members = members;
    if (albumModule) {
      await albumModule.refreshSummaryOnly();
    }
    renderOverviewCards();
    if (activeSection === "notices") {
      renderNoticesView();
    } else if (activeSection === "polls" && pollsModule) {
      pollsModule.render();
    } else if (activeSection === "album" && albumModule) {
      albumModule.render();
    } else if (activeSection === "profile") {
      renderProfileView();
    }
  }

  function renderOverviewCards() {
    if (overviewNoticeMetric) {
      const top = notices[0];
      const countdown = top && top.event_date ? getEventCountdown(top.event_date) : null;
      const attendingCount =
        top && Array.isArray(top.rsvps)
          ? top.rsvps.filter((r) => r.status === "attending").length
          : 0;
      if (countdown && attendingCount > 0) {
        overviewNoticeMetric.textContent = `${countdown.ddayLabel} · 참석 ${attendingCount}명`;
      } else if (countdown) {
        overviewNoticeMetric.textContent = countdown.ddayLabel;
      } else {
        overviewNoticeMetric.textContent = `${notices.length}건`;
      }
    }
    if (overviewNoticeSub) {
      const top = notices[0];
      overviewNoticeSub.textContent = top
        ? `${top.is_pinned ? "[고정] " : ""}${top.title}`
        : "정기모임 · 번개 일정과 필독 공지를 올려보세요";
    }

    const pollSum = pollsModule
      ? pollsModule.getCachedSummary()
      : { totalCount: 0, activeCount: 0, latestActiveTitle: "" };
    if (overviewPollMetric) {
      overviewPollMetric.textContent =
        pollSum.activeCount > 0 ? `진행 중 ${pollSum.activeCount}건` : `${pollSum.totalCount}건`;
    }
    if (overviewPollSub) {
      overviewPollSub.textContent = pollSum.latestActiveTitle
        ? `진행 중: ${pollSum.latestActiveTitle}`
        : "모임 날짜 · 장소 · 메뉴 의견을 간편하게 모아요";
    }

    const albumSum = albumModule ? albumModule.getCachedSummary() : { totalCount: 0, previewUrls: [] };
    if (overviewAlbumMetric) overviewAlbumMetric.textContent = `${albumSum.totalCount}개`;
    if (overviewAlbumSub) {
      overviewAlbumSub.textContent = albumSum.totalCount > 0
        ? "사진 · 동영상 · 은혜 사진 모아보기"
        : "첫 모임 사진을 함께 올려보세요";
    }
    if (overviewAlbumThumbs) {
      if (albumSum.previewUrls.length) {
        overviewAlbumThumbs.hidden = false;
        overviewAlbumThumbs.innerHTML = albumSum.previewUrls
          .map((u) => `<img src="${escapeHtml(u)}" alt="" class="hub-mini-thumb" loading="lazy" />`)
          .join("");
      } else {
        overviewAlbumThumbs.hidden = true;
        overviewAlbumThumbs.innerHTML = "";
      }
    }

    const memberCount = (state.members || []).length;
    if (overviewProfileMetric) {
      overviewProfileMetric.textContent = memberCount > 0 ? `멤버 ${memberCount}명` : "내 정보";
    }
    if (overviewProfileSub) {
      const name = getUserDisplayName(state.currentUser, state.member);
      overviewProfileSub.textContent = state.currentUser
        ? `${name}님 · 멤버 생일 · 프로필 관리`
        : "로그인하고 함께 시작하기";
    }
  }

  function applyVisibility() {
    if (menuSection) menuSection.hidden = activeSection !== "menu";
    if (noticesView) noticesView.hidden = activeSection !== "notices";
    if (pollsView) pollsView.hidden = activeSection !== "polls";
    if (albumView) albumView.hidden = activeSection !== "album";
    if (profileView) profileView.hidden = activeSection !== "profile";
  }

  async function setActiveSection(section, { scrollTop = true } = {}) {
    if (!["menu", "notices", "polls", "album", "profile"].includes(section)) return;
    const wasMenu = activeSection === "menu";
    activeSection = section;
    if (wasMenu && section !== "menu" && typeof onNavigateForward === "function") {
      onNavigateForward("notes-detail");
    }
    applyVisibility();
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });

    if (section === "menu") {
      renderOverviewCards();
    } else if (section === "notices") {
      renderNoticesView();
      if (state.currentUser && state.member) {
        notices = await fetchGroupNotices();
        renderNoticesView();
        renderOverviewCards();
      }
    } else if (section === "polls" && pollsModule) {
      await pollsModule.refresh();
      renderOverviewCards();
    } else if (section === "album" && albumModule) {
      await albumModule.refresh();
    } else if (section === "profile") {
      renderProfileView();
      if (state.currentUser && state.member) {
        state.members = await fetchAllMembers();
        renderProfileView();
        renderOverviewCards();
      }
    }
  }

  function showNotesMenu() {
    setActiveSection("menu", { scrollTop: true });
  }

  // ---------- Notices & Meeting RSVPs (일정 · 공지) ----------

  function syncNoticeModalTypeUi(type) {
    modalNoticeType = ["notice", "regular", "flash"].includes(type) ? type : "regular";
    const isNotice = modalNoticeType === "notice";
    if (noticeTypeChips) {
      noticeTypeChips.querySelectorAll("[data-notice-type-opt]").forEach((btn) => {
        const active = btn.dataset.noticeTypeOpt === modalNoticeType;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    }
    if (noticeScheduleFields) noticeScheduleFields.hidden = isNotice;
    if (noticeRsvpRow) noticeRsvpRow.hidden = isNotice;
    if (noticeMandatoryRow) noticeMandatoryRow.hidden = !isNotice;
  }

  function openNoticeModal(notice = null) {
    if (!noticeModal) return;
    const isLeader = Boolean(state.member && state.member.role === "leader");
    editingNoticeId = notice ? notice.id : null;
    if (noticeModalTitle) noticeModalTitle.textContent = notice ? "일정 · 공지 수정하기" : "일정 · 공지 올리기";
    syncNoticeModalTypeUi(notice ? notice.notice_type || "regular" : "regular");
    if (noticeTitleInput) noticeTitleInput.value = notice ? notice.title : "";
    if (noticeDateInput) noticeDateInput.value = notice && notice.event_date ? notice.event_date : "";
    if (noticeTimeInput) noticeTimeInput.value = notice && notice.event_time ? notice.event_time : "";
    if (noticeLocationNameInput) noticeLocationNameInput.value = notice && notice.location_name ? notice.location_name : "";
    if (noticeMaxCapInput) noticeMaxCapInput.value = notice && notice.max_capacity ? String(notice.max_capacity) : "";
    if (noticeLocationInput) noticeLocationInput.value = notice && notice.location_url ? notice.location_url : "";
    if (noticeContentInput) noticeContentInput.value = notice ? notice.content : "";
    if (noticeRsvpChk) noticeRsvpChk.checked = notice ? notice.rsvp_enabled !== false : true;
    if (noticeMandatoryChk) noticeMandatoryChk.checked = Boolean(notice && notice.is_mandatory);
    if (noticePinnedRow) noticePinnedRow.hidden = !isLeader;
    if (noticePinnedChk) noticePinnedChk.checked = Boolean(isLeader && notice && notice.is_pinned);
    if (noticeError) {
      noticeError.textContent = "";
      noticeError.hidden = true;
    }
    noticeModal.hidden = false;
    if (typeof onNavigateForward === "function") onNavigateForward("modal");
    if (noticeTitleInput) noticeTitleInput.focus();
  }

  function closeNoticeModal() {
    editingNoticeId = null;
    if (noticeModal) noticeModal.hidden = true;
  }

  function buildNoticeShareText(n) {
    const label = NOTICE_TYPE_LABELS[n.notice_type] || "모임";
    const lines = [`[6bro ${label}] ${n.title}`];
    if (n.event_date) {
      const cd = getEventCountdown(n.event_date);
      lines.push(`일시: ${cd ? cd.fullDate : n.event_date}${n.event_time ? ` ${n.event_time}` : ""}`);
    }
    if (n.location_name) lines.push(`장소: ${n.location_name}`);
    if (n.location_url) lines.push(`지도: ${n.location_url}`);
    if (n.content) lines.push(`\n${n.content}`);
    lines.push("\n자세히 보기 👉 https://6bro.vercel.app");
    return lines.join("\n");
  }

  function renderNoticeReadHtml(n) {
    const reads = Array.isArray(n.reads) ? n.reads : [];
    const uid = state.currentUser && state.currentUser.id;
    const hasRead = Boolean(uid && reads.some((r) => r.user_id === uid));
    const members = state.members || [];
    const readIds = new Set(reads.map((r) => r.user_id));
    const unreadNames = members.filter((m) => !readIds.has(m.user_id)).map((m) => m.display_name);
    const readNames = reads.map((r) => r.user_name).filter(Boolean);

    return `
      <div class="notice-read-wrap">
        <button type="button" class="notice-read-btn${hasRead ? " is-read" : ""}" data-read-notice="${escapeHtml(n.id)}" aria-pressed="${hasRead}">
          ${ICON_CHECK}<span>${hasRead ? "확인 완료" : "공지 확인했어요"}</span>
          <strong>${reads.length}${members.length ? `/${members.length}` : ""}명</strong>
        </button>
        ${readNames.length ? `<p class="notice-rsvp-names">확인: ${escapeHtml(readNames.join(", "))}</p>` : ""}
        ${unreadNames.length ? `<p class="ops-non-responders">미확인 (${unreadNames.length}명): ${escapeHtml(unreadNames.join(", "))}</p>` : ""}
      </div>
    `;
  }

  function renderNoticeRsvpHtml(n) {
    if (n.notice_type === "notice") return renderNoticeReadHtml(n);
    if (n.rsvp_enabled === false) return "";
    const rsvps = Array.isArray(n.rsvps) ? n.rsvps : [];
    const uid = state.currentUser && state.currentUser.id;
    const myRow = uid ? rsvps.find((r) => r.user_id === uid) : null;
    const myStatus = (myRow && myRow.status) || "";

    const attending = rsvps.filter((r) => r.status === "attending");
    const maybe = rsvps.filter((r) => r.status === "maybe");
    const absent = rsvps.filter((r) => r.status === "absent");
    const attendingNames = attending.map((r) => r.user_name).filter(Boolean);
    const maybeNames = maybe.map((r) => r.user_name).filter(Boolean);

    const cap = Number(n.max_capacity);
    const hasCap = Number.isInteger(cap) && cap > 0;
    const isFull = hasCap && attending.length >= cap && myStatus !== "attending";

    const respondedIds = new Set(rsvps.map((r) => r.user_id));
    const nonResponders = (state.members || [])
      .filter((m) => !respondedIds.has(m.user_id))
      .map((m) => m.display_name);

    return `
      <div class="notice-rsvp-wrap">
        <div class="notice-rsvp-bar" role="group" aria-label="모임 참석 여부 선택">
          <button type="button" class="notice-rsvp-btn${myStatus === "attending" ? " is-active is-attending" : ""}" data-rsvp-notice="${escapeHtml(n.id)}" data-rsvp-status="attending" aria-pressed="${myStatus === "attending"}">
            ${myStatus === "attending" ? ICON_CHECK : ""}<span>${isFull ? "정원마감" : "참석"}</span><strong>${attending.length}${hasCap ? `/${cap}` : ""}</strong>
          </button>
          <button type="button" class="notice-rsvp-btn${myStatus === "maybe" ? " is-active is-maybe" : ""}" data-rsvp-notice="${escapeHtml(n.id)}" data-rsvp-status="maybe" aria-pressed="${myStatus === "maybe"}">
            ${myStatus === "maybe" ? ICON_CHECK : ""}<span>미정</span><strong>${maybe.length}</strong>
          </button>
          <button type="button" class="notice-rsvp-btn${myStatus === "absent" ? " is-active is-absent" : ""}" data-rsvp-notice="${escapeHtml(n.id)}" data-rsvp-status="absent" aria-pressed="${myStatus === "absent"}">
            ${myStatus === "absent" ? ICON_CHECK : ""}<span>불참</span><strong>${absent.length}</strong>
          </button>
        </div>
        ${attendingNames.length ? `<p class="notice-rsvp-names">참석: ${escapeHtml(attendingNames.join(", "))}</p>` : ""}
        ${maybeNames.length ? `<p class="notice-rsvp-names is-muted">미정: ${escapeHtml(maybeNames.join(", "))}</p>` : ""}
        ${nonResponders.length ? `<p class="ops-non-responders">미응답 (${nonResponders.length}명): ${escapeHtml(nonResponders.join(", "))}</p>` : ""}
      </div>
    `;
  }

  function renderNoticesView() {
    if (!noticesRoot) return;
    const uid = state.currentUser && state.currentUser.id;
    const isLeader = Boolean(state.member && state.member.role === "leader");

    const filteredNotices = notices.filter((n) => {
      if (activeNoticeFilter === "all") return true;
      return (n.notice_type || "regular") === activeNoticeFilter;
    });

    const listHtml = filteredNotices.length
      ? filteredNotices
          .map((n) => {
            const canEdit = uid && (n.user_id === uid || isLeader);
            const nType = n.notice_type || "regular";
            const countdown = n.event_date ? getEventCountdown(n.event_date) : null;
            const safeMap = n.location_url ? parseSafeWebUrl(n.location_url) : null;

            let typeBadge = `<span class="notice-kind-badge is-regular">정기모임</span>`;
            if (nType === "flash") typeBadge = `<span class="notice-kind-badge is-flash">⚡ 번개</span>`;
            else if (nType === "notice") {
              typeBadge = n.is_mandatory
                ? `<span class="notice-kind-badge is-mandatory">필독 공지</span>`
                : `<span class="notice-kind-badge is-notice">공지</span>`;
            }

            const stripLeft = `
              ${n.is_pinned ? `<span class="home-notice-pin-pill">${ICON_PIN}고정</span>` : ""}
              ${typeBadge}
              ${countdown
                ? `<span class="home-notice-date-text">${ICON_CAL}${escapeHtml(countdown.fullDate)}${n.event_time ? ` · ${escapeHtml(n.event_time)}` : ""}</span>`
                : `<span class="home-notice-date-text is-muted">${escapeHtml(formatRelativeTime(n.created_at))}</span>`}
            `;
            const ddayPill = countdown
              ? `<span class="home-dday-pill${countdown.isSoon ? " is-soon" : countdown.isPast ? " is-past" : ""}">${escapeHtml(countdown.ddayLabel)}</span>`
              : "";

            const locLineHtml =
              n.location_name || safeMap
                ? `<div class="notice-loc-row">
                     ${n.location_name ? `<span class="notice-loc-text">${ICON_MAP_PIN}${escapeHtml(n.location_name)}</span>` : ""}
                     ${safeMap ? `<a href="${escapeHtml(safeMap.url)}" target="_blank" rel="noopener noreferrer" class="notice-map-link-btn">${ICON_MAP_PIN}<span>지도 ↗</span></a>` : ""}
                   </div>`
                : "";

            return `
              <article class="home-notice-editorial is-detail${n.is_pinned ? " is-pinned" : ""}">
                <div class="home-notice-top-strip">
                  <div class="home-notice-top-left">${stripLeft}</div>
                  ${ddayPill}
                </div>
                <h3 class="home-notice-heading is-full">${escapeHtml(n.title)}</h3>
                ${locLineHtml}
                ${n.content ? `
                  <div class="home-notice-divider" aria-hidden="true"></div>
                  <div class="home-notice-body-box">
                    <p class="home-notice-preview is-full">${escapeHtml(n.content)}</p>
                  </div>` : ""}
                ${renderNoticeRsvpHtml(n)}
                <div class="notice-card-foot">
                  <span class="notice-author">작성: ${escapeHtml(n.author_name)}</span>
                  <div class="notice-actions">
                    <button type="button" class="ops-share-btn" data-share-notice="${escapeHtml(n.id)}" title="카톡방 공유용 복사">
                      ${ICON_SHARE}<span>공유</span>
                    </button>
                    ${canEdit ? `
                      <button type="button" class="feed-edit-btn" data-edit-notice="${escapeHtml(n.id)}">수정</button>
                      <button type="button" class="feed-delete-btn" data-del-notice="${escapeHtml(n.id)}">삭제</button>` : ""}
                  </div>
                </div>
              </article>
            `;
          })
          .join("")
      : `
          <div class="paper-card sixbro-empty-card">
            <p class="sixbro-empty-title">등록된 일정 · 공지가 없어요</p>
            <p class="sixbro-empty-desc">위 ‘+ 일정 · 공지’ 버튼으로 정기모임, 번개, 공지를 올려보세요.</p>
          </div>
        `;

    noticesRoot.innerHTML = `
      <div class="tab-hero-banner is-notices">
        <div class="tab-hero-copy">
          <h2 class="tab-hero-title">일정 · 공지</h2>
          <p class="tab-hero-sub">정기모임·번개 일정과 필독 공지를 한눈에 봐요</p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openNoticeWriteBtn" class="tab-hero-cta is-gold">+ 일정 · 공지</button>
        </div>
      </div>

      <div class="sixbro-filter-wrap" role="tablist" aria-label="일정 공지 분류 필터">
        <button type="button" class="sixbro-filter-chip${activeNoticeFilter === "all" ? " is-active" : ""}" data-notice-filter="all">전체 (${notices.length})</button>
        <button type="button" class="sixbro-filter-chip${activeNoticeFilter === "regular" ? " is-active" : ""}" data-notice-filter="regular">정기모임</button>
        <button type="button" class="sixbro-filter-chip${activeNoticeFilter === "flash" ? " is-active" : ""}" data-notice-filter="flash">⚡ 번개</button>
        <button type="button" class="sixbro-filter-chip${activeNoticeFilter === "notice" ? " is-active" : ""}" data-notice-filter="notice">공지</button>
      </div>

      <div class="sixbro-feed-stack">${listHtml}</div>
    `;

    const openBtn = document.getElementById("openNoticeWriteBtn");
    if (openBtn) openBtn.addEventListener("click", () => openNoticeModal(null));

    noticesRoot.querySelectorAll("[data-notice-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeNoticeFilter = btn.dataset.noticeFilter || "all";
        renderNoticesView();
      });
    });

    noticesRoot.querySelectorAll("[data-share-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const n = notices.find((x) => x.id === btn.dataset.shareNotice);
        if (!n) return;
        const copied = await copyTextToClipboard(buildNoticeShareText(n));
        showToast(copied ? "카톡방 공유 문구를 복사했습니다" : "복사에 실패했습니다.");
      });
    });

    noticesRoot.querySelectorAll("[data-read-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!state.currentUser || !state.member) return;
        const noticeId = btn.dataset.readNotice;
        const n = notices.find((x) => x.id === noticeId);
        if (!n) return;
        const uidNow = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        if (!Array.isArray(n.reads)) n.reads = [];
        const idx = n.reads.findIndex((r) => r.user_id === uidNow);
        const hasRead = idx !== -1;
        if (hasRead) n.reads.splice(idx, 1);
        else n.reads.push({ notice_id: noticeId, user_id: uidNow, user_name: userName });
        renderNoticesView();

        const ok = await toggleNoticeRead({ noticeId, userId: uidNow, userName, hasRead });
        if (!ok) {
          showToast("확인 체크 저장에 실패했습니다.");
          notices = await fetchGroupNotices();
          renderNoticesView();
        } else if (typeof onNoticeChanged === "function") {
          onNoticeChanged();
        }
      });
    });

    noticesRoot.querySelectorAll("[data-rsvp-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!state.currentUser || !state.member) return;
        const noticeId = btn.dataset.rsvpNotice;
        const nextStatus = btn.dataset.rsvpStatus;
        const n = notices.find((x) => x.id === noticeId);
        if (!n) return;

        const uidNow = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        if (!Array.isArray(n.rsvps)) n.rsvps = [];
        const prevIdx = n.rsvps.findIndex((r) => r.user_id === uidNow);
        const currentStatus = prevIdx !== -1 ? n.rsvps[prevIdx].status : "";

        const cap = Number(n.max_capacity);
        const attendingCount = n.rsvps.filter((r) => r.status === "attending").length;
        if (
          nextStatus === "attending" &&
          currentStatus !== "attending" &&
          Number.isInteger(cap) &&
          cap > 0 &&
          attendingCount >= cap
        ) {
          showToast(`정원(${cap}명)이 마감되었습니다.`);
          return;
        }

        if (currentStatus === nextStatus) {
          n.rsvps.splice(prevIdx, 1);
        } else if (prevIdx !== -1) {
          n.rsvps[prevIdx].status = nextStatus;
          n.rsvps[prevIdx].user_name = userName;
        } else {
          n.rsvps.push({ notice_id: noticeId, user_id: uidNow, user_name: userName, status: nextStatus });
        }
        renderNoticesView();
        renderOverviewCards();

        const ok = await toggleNoticeRsvp({
          noticeId,
          userId: uidNow,
          userName,
          status: nextStatus,
          currentStatus
        });
        if (!ok) {
          showToast("참석 여부 저장에 실패했습니다.");
          notices = await fetchGroupNotices();
          renderNoticesView();
          renderOverviewCards();
        } else if (typeof onNoticeChanged === "function") {
          onNoticeChanged();
        }
      });
    });

    noticesRoot.querySelectorAll("[data-edit-notice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const n = notices.find((x) => x.id === btn.dataset.editNotice);
        if (n) openNoticeModal(n);
      });
    });

    noticesRoot.querySelectorAll("[data-del-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const confirmed = await showConfirmDialog({
          title: "공지 삭제",
          message: "이 공지사항을 삭제할까요?",
          confirmText: "삭제",
          danger: true
        });
        if (!confirmed) return;
        const ok = await deleteGroupNotice(btn.dataset.delNotice);
        if (ok) {
          notices = notices.filter((x) => x.id !== btn.dataset.delNotice);
          renderNoticesView();
          renderOverviewCards();
          showToast("공지를 삭제했습니다.");
          if (typeof onNoticeChanged === "function") onNoticeChanged();
        }
      });
    });
  }

  // ---------- Profile & Members (생일 포함) ----------

  function renderProfileView() {
    if (!profileRoot) return;
    const user = state.currentUser;
    const member = state.member;
    const displayName = getUserDisplayName(user, member);
    const userEmail = (user && user.email) || "";
    const avatarBg = (member && member.avatar_color) || "#1B2A4A";
    const isLeader = Boolean(member && member.role === "leader");
    const members = state.members || [];
    const curBMonth = (member && member.birthday_month) || "";
    const curBDay = (member && member.birthday_day) || "";

    const monthOpts = [`<option value="">월 선택</option>`];
    for (let m = 1; m <= 12; m += 1) {
      monthOpts.push(`<option value="${m}"${Number(curBMonth) === m ? " selected" : ""}>${m}월</option>`);
    }
    const dayOpts = [`<option value="">일 선택</option>`];
    for (let d = 1; d <= 31; d += 1) {
      dayOpts.push(`<option value="${d}"${Number(curBDay) === d ? " selected" : ""}>${d}일</option>`);
    }

    profileRoot.innerHTML = `
      <article class="paper-card profile-card">
        <p class="card-eyebrow">내 프로필</p>
        <div class="profile-header-row">
          <div class="profile-avatar" style="background:${escapeHtml(avatarBg)};" aria-hidden="true">${escapeHtml(getInitials(displayName))}</div>
          <div class="profile-user-meta">
            <div class="profile-name-row">
              <h3 class="profile-user-name">${escapeHtml(displayName)}</h3>
              <span class="profile-role-badge${isLeader ? " is-leader" : ""}">${isLeader ? "리더" : "멤버"}</span>
            </div>
            <p class="profile-user-email">${escapeHtml(userEmail)}</p>
          </div>
        </div>

        <form id="profileNameEditForm" class="profile-name-edit-form">
          <input type="text" id="profileNameEditInput" class="feed-comment-input" maxlength="30" value="${escapeHtml(displayName)}" aria-label="표시 이름 변경" />
          <button type="submit" class="feed-comment-submit">이름 변경</button>
        </form>

        <form id="profileBirthdayForm" class="profile-birthday-form">
          <span class="profile-birthday-label">내 생일 (선택 · 생일 주간 축하 안내)</span>
          <div class="profile-birthday-controls">
            <select id="profileBdayMonth" class="profile-bday-select" aria-label="생일 월">${monthOpts.join("")}</select>
            <select id="profileBdayDay" class="profile-bday-select" aria-label="생일 일">${dayOpts.join("")}</select>
            <button type="submit" class="feed-comment-submit">생일 저장</button>
          </div>
        </form>

        <button type="button" id="profileAuthActionBtn" class="profile-auth-btn is-logout">로그아웃</button>
      </article>

      <article class="paper-card profile-card">
        <div class="card-header-row">
          <p class="card-eyebrow" style="margin:0;">6bro 멤버</p>
          <span class="qt-ref-pill">${members.length}명</span>
        </div>
        <div class="members-list-grid">
          ${members.length ? members.map((m) => {
            const hasBday = m.birthday_month && m.birthday_day;
            return `
            <div class="member-list-item">
              <span class="member-avatar" style="background:${escapeHtml(m.avatar_color || "#1B2A4A")};" aria-hidden="true">${escapeHtml(getInitials(m.display_name))}</span>
              <div class="member-list-meta">
                <strong>${escapeHtml(m.display_name)}${m.role === "leader" ? " <span class=\"member-leader-dot\">리더</span>" : ""}</strong>
                <span>${escapeHtml(formatShortDate(m.joined_at))} 합류</span>
                ${hasBday ? `<span class="member-bday-sub">생일 ${Number(m.birthday_month)}월 ${Number(m.birthday_day)}일</span>` : ""}
              </div>
            </div>`;
          }).join("") : `<p class="card-note" style="margin:0;">아직 멤버 목록을 불러오는 중입니다.</p>`}
        </div>
      </article>

      <article class="paper-card profile-card">
        <p class="card-eyebrow" style="margin-bottom:8px;">앱 사용 안내</p>
        <button type="button" id="openInstallGuideFromProfileBtn" class="profile-install-guide-btn" style="margin-top:0;">
          <span class="profile-install-guide-left">
            <span class="profile-install-guide-icon" aria-hidden="true">${ICON_PHONE}</span>
            <span class="profile-install-guide-label">홈 화면 추가 방법 안내</span>
          </span>
          <span class="profile-install-guide-chevron" aria-hidden="true">›</span>
        </button>
      </article>
    `;

    const nameForm = document.getElementById("profileNameEditForm");
    if (nameForm) {
      nameForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("profileNameEditInput");
        const nextName = input ? input.value.trim() : "";
        if (!nextName) return;
        try {
          const updated = await updateMyDisplayName(nextName);
          state.member = updated;
          state.members = await fetchAllMembers();
          showToast(`이름이 '${updated.display_name}'(으)로 변경되었습니다.`);
          renderProfileView();
          renderOverviewCards();
          if (typeof onMemberNameUpdated === "function") onMemberNameUpdated();
        } catch {
          showToast("이름 변경 중 오류가 발생했습니다.");
        }
      });
    }

    const bdayForm = document.getElementById("profileBirthdayForm");
    if (bdayForm) {
      bdayForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const mSel = document.getElementById("profileBdayMonth");
        const dSel = document.getElementById("profileBdayDay");
        const mVal = mSel && mSel.value ? Number(mSel.value) : null;
        const dVal = dSel && dSel.value ? Number(dSel.value) : null;
        if ((mVal === null) !== (dVal === null)) {
          showToast("생일 월과 일을 함께 선택해 주세요.");
          return;
        }
        try {
          const updated = await updateMyBirthday(mVal, dVal);
          state.member = updated;
          state.members = await fetchAllMembers();
          showToast(mVal ? `생일(${mVal}월 ${dVal}일)을 저장했습니다.` : "생일 정보를 비웠습니다.");
          renderProfileView();
          renderOverviewCards();
          if (typeof onMemberNameUpdated === "function") onMemberNameUpdated();
        } catch {
          showToast("생일 저장 중 오류가 발생했습니다.");
        }
      });
    }

    const logoutBtn = document.getElementById("profileAuthActionBtn");
    if (logoutBtn) logoutBtn.addEventListener("click", () => { if (onSignOut) onSignOut(); });

    const installBtn = document.getElementById("openInstallGuideFromProfileBtn");
    if (installBtn && typeof onOpenInstallGuide === "function") {
      installBtn.addEventListener("click", onOpenInstallGuide);
    }
  }

  function renderNotesTab() {
    renderOverviewCards();
    applyVisibility();
    if (activeSection === "notices") renderNoticesView();
    else if (activeSection === "polls" && pollsModule) pollsModule.render();
    else if (activeSection === "album" && albumModule) albumModule.render();
    else if (activeSection === "profile") renderProfileView();
  }

  menuCards.forEach((card) => {
    card.addEventListener("click", () => setActiveSection(card.dataset.noteSection));
  });
  backBtns.forEach((btn) => {
    btn.addEventListener("click", () => setActiveSection("menu"));
  });

  if (noticeTypeChips) {
    noticeTypeChips.querySelectorAll("[data-notice-type-opt]").forEach((btn) => {
      btn.addEventListener("click", () => syncNoticeModalTypeUi(btn.dataset.noticeTypeOpt));
    });
  }

  if (noticeCancelBtn) noticeCancelBtn.addEventListener("click", closeNoticeModal);
  if (noticeModal) {
    noticeModal.addEventListener("click", (e) => {
      if (e.target === noticeModal) closeNoticeModal();
    });
  }
  if (noticeSubmitBtn) {
    noticeSubmitBtn.addEventListener("click", async () => {
      const isLeader = Boolean(state.member && state.member.role === "leader");
      const title = noticeTitleInput ? noticeTitleInput.value.trim() : "";
      const content = noticeContentInput ? noticeContentInput.value.trim() : "";
      const isNotice = modalNoticeType === "notice";
      const eventDate = !isNotice && noticeDateInput && noticeDateInput.value ? noticeDateInput.value : null;
      const eventTime = !isNotice && noticeTimeInput ? noticeTimeInput.value.trim() : "";
      const locationName = !isNotice && noticeLocationNameInput ? noticeLocationNameInput.value.trim() : "";
      const maxCapRaw = !isNotice && noticeMaxCapInput && noticeMaxCapInput.value ? Number(noticeMaxCapInput.value) : null;
      const maxCapacity = Number.isInteger(maxCapRaw) && maxCapRaw >= 2 ? maxCapRaw : null;
      const rawLoc = !isNotice && noticeLocationInput ? noticeLocationInput.value.trim() : "";
      const parsedLoc = rawLoc ? parseSafeWebUrl(rawLoc) : null;
      const rsvpEnabled = isNotice ? false : noticeRsvpChk ? Boolean(noticeRsvpChk.checked) : true;
      const isMandatory = isNotice && Boolean(noticeMandatoryChk && noticeMandatoryChk.checked);
      const isPinned = isLeader && Boolean(noticePinnedChk && noticePinnedChk.checked);

      if (!title || !content) {
        if (noticeError) {
          noticeError.textContent = "제목과 내용을 모두 입력해 주세요.";
          noticeError.hidden = false;
        }
        return;
      }
      if (rawLoc && !parsedLoc) {
        if (noticeError) {
          noticeError.textContent = "올바른 지도 웹 주소(https://...)를 입력해 주세요.";
          noticeError.hidden = false;
        }
        return;
      }

      const locationUrl = parsedLoc ? parsedLoc.url : "";
      noticeSubmitBtn.disabled = true;
      try {
        if (editingNoticeId) {
          const patch = {
            title,
            content,
            notice_type: modalNoticeType,
            is_mandatory: isMandatory,
            event_date: eventDate,
            event_time: eventTime,
            location_name: locationName,
            max_capacity: maxCapacity,
            location_url: locationUrl,
            rsvp_enabled: rsvpEnabled
          };
          if (isLeader) patch.is_pinned = isPinned;
          await updateGroupNotice(editingNoticeId, patch);
          showToast("일정 · 공지를 수정했습니다.");
        } else {
          await createGroupNotice({
            userId: state.currentUser.id,
            authorName: getUserDisplayName(state.currentUser, state.member),
            title,
            content,
            noticeType: modalNoticeType,
            isMandatory,
            eventDate,
            eventTime,
            locationName,
            maxCapacity,
            isPinned,
            locationUrl,
            rsvpEnabled
          });
          showToast("일정 · 공지를 올렸습니다.");
        }
        closeNoticeModal();
        notices = await fetchGroupNotices();
        renderNoticesView();
        renderOverviewCards();
        if (typeof onNoticeChanged === "function") onNoticeChanged();
      } catch (err) {
        if (noticeError) {
          noticeError.textContent = (err && err.message) || "공지 저장에 실패했습니다.";
          noticeError.hidden = false;
        }
      } finally {
        noticeSubmitBtn.disabled = false;
      }
    });
  }

  function isInDetailView() {
    return activeSection !== "menu";
  }

  return {
    renderNotesTab,
    showNotesMenu,
    openSection: (sec) => setActiveSection(sec),
    refreshHubData,
    renderOverviewCards,
    closeNoticeModal,
    isInDetailView
  };
}
