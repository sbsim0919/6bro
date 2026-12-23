import { escapeHtml, showToast } from "./utils.js?v=44";
import {
  getUserDisplayName,
  fetchMySmallGroups,
  createDarakbangRoom,
  joinDarakbangByCode,
  updateDarakbangNotice,
  leaveDarakbang,
  fetchDarakbangFeed,
  fetchSharedQtDates,
  createDarakbangPrayerPost,
  createSmallGroupSharingPost,
  deleteDarakbangPost,
  togglePostPrayReaction,
  addPostComment,
  deletePostComment
} from "./supabaseSync.js?v=44";

const PRAYER_GROUP_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSfRG_-drLKFAGJDs0uTczoHQVcTGZI0vXKD7PU2Mc2T2twh9w/viewform";

export function createDarakbangModule(state, callbacks = {}) {
  const rootEl = document.getElementById("darakbangRoot");

  // 모달 요소들
  const createModal = document.getElementById("darakbangCreateModal");
  const createTitleEl = document.getElementById("darakbangCreateTitle");
  const createDescEl = document.getElementById("darakbangCreateDesc");
  const createNameLabelEl = document.getElementById("darakbangNameLabel");
  const createNameInput = document.getElementById("darakbangNameInput");
  const createNoticeInput = document.getElementById("darakbangNoticeInput");
  const createErrorEl = document.getElementById("darakbangCreateError");
  const createCancelBtn = document.getElementById("darakbangCreateCancelBtn");
  const createSubmitBtn = document.getElementById("darakbangCreateSubmitBtn");

  const joinModal = document.getElementById("darakbangJoinModal");
  const joinTitleEl = document.getElementById("darakbangJoinTitle");
  const joinDescEl = document.getElementById("darakbangJoinDesc");
  const joinCodeInput = document.getElementById("darakbangJoinCodeInput");
  const joinErrorEl = document.getElementById("darakbangJoinError");
  const joinCancelBtn = document.getElementById("darakbangJoinCancelBtn");
  const joinSubmitBtn = document.getElementById("darakbangJoinSubmitBtn");

  const prayerModal = document.getElementById("darakbangPrayerModal");
  const prayerTitleEl = document.getElementById("darakbangPrayerTitle");
  const prayerDescEl = document.getElementById("darakbangPrayerDesc");
  const prayerLabelEl = document.getElementById("darakbangPrayerLabel");
  const prayerContentInput = document.getElementById("darakbangPrayerInput");
  const prayerErrorEl = document.getElementById("darakbangPrayerError");
  const prayerCancelBtn = document.getElementById("darakbangPrayerCancelBtn");
  const prayerSubmitBtn = document.getElementById("darakbangPrayerSubmitBtn");

  let activeView = "menu"; // "menu" | "darakbang" | "prayer_group"
  let activeSubTab = "qt"; // "qt" | "prayer"
  let hasExplicitSubTab = false;
  let modalRoomType = "darakbang"; // "darakbang" | "prayer_group"
  let postModalType = "prayer"; // "prayer" | "sharing"
  let feedPosts = [];
  let isLoadingRoom = false;
  let isLoadingFeed = false;
  let isEditingNotice = false;
  let isNoticeExpanded = false;
  let isMembersOpen = false;
  const openCommentsPostIds = new Set();

  function getActiveRoomInfo() {
    if (activeView === "prayer_group") return state.prayerGroup || null;
    if (activeView === "darakbang") return state.darakbang || null;
    return null;
  }

  function isPrayerGroupView() {
    return activeView === "prayer_group";
  }

  function formatPostDateTime(isoStr, qtDate) {
    if (qtDate) {
      const parts = String(qtDate).split("-").map(Number);
      if (parts.length === 3) {
        return `${parts[1]}월 ${parts[2]}일 묵상`;
      }
    }
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${m}월 ${day}일 ${hh}:${mm}`;
  }

  function shouldClampNotice(text) {
    const raw = String(text || "").trim();
    if (!raw) return false;
    const lineCount = raw.split("\n").length;
    return lineCount > 3 || raw.length >= 120;
  }

  function setModalError(el, msg) {
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function openCreateModal(roomType = "darakbang") {
    if (!createModal) return;
    modalRoomType = roomType === "prayer_group" ? "prayer_group" : "darakbang";
    const isPrayer = modalRoomType === "prayer_group";

    if (createTitleEl) {
      createTitleEl.textContent = isPrayer ? "기도모임 만들기 (리더용)" : "다락방 만들기 (순장님용)";
    }
    if (createDescEl) {
      createDescEl.textContent = isPrayer
        ? "기도모임 이름을 입력하시면 함께할 성도님들이 입장할 수 있는 6자리 초대코드가 자동으로 발급됩니다."
        : "다락방 이름을 입력하시면 순원들이 입장할 수 있는 6자리 초대코드가 자동으로 발급됩니다.";
    }
    if (createNameLabelEl) {
      createNameLabelEl.textContent = isPrayer ? "기도모임 이름" : "다락방 이름";
    }
    if (createNameInput) {
      createNameInput.value = "";
      createNameInput.placeholder = isPrayer ? "예: 삼겹줄 1조 기도모임" : "예: 사랑 다락방";
    }
    if (createNoticeInput) {
      createNoticeInput.value = "";
      createNoticeInput.placeholder = isPrayer
        ? "예: 매주 수요일 오후 7시 조이홀 3층에서 함께 기도합니다"
        : "예: 매주 모임 시간이나 함께 나눌 공지사항을 자유롭게 적어주세요";
    }
    setModalError(createErrorEl, "");
    createModal.hidden = false;
    if (createNameInput) createNameInput.focus();
  }

  function closeCreateModal() {
    if (createModal) createModal.hidden = true;
  }

  function openJoinModal(roomType = "darakbang") {
    if (!joinModal) return;
    modalRoomType = roomType === "prayer_group" ? "prayer_group" : "darakbang";
    const isPrayer = modalRoomType === "prayer_group";

    if (joinTitleEl) {
      joinTitleEl.textContent = isPrayer ? "기도모임 입장하기 (초대코드)" : "다락방 입장하기 (순원용)";
    }
    if (joinDescEl) {
      joinDescEl.textContent = isPrayer
        ? "기도모임 리더에게 받은 영문·숫자 6자리 초대코드를 입력해 주세요."
        : "순장님께 받은 영문·숫자 6자리 초대코드를 입력해 주세요.";
    }
    if (joinCodeInput) joinCodeInput.value = "";
    setModalError(joinErrorEl, "");
    joinModal.hidden = false;
    if (joinCodeInput) joinCodeInput.focus();
  }

  function closeJoinModal() {
    if (joinModal) joinModal.hidden = true;
  }

  function openPostModal(type = "prayer") {
    if (!prayerModal) return;
    postModalType = type === "sharing" ? "sharing" : "prayer";
    const isPrayerRoom = isPrayerGroupView();

    if (postModalType === "sharing") {
      if (prayerTitleEl) prayerTitleEl.textContent = "말씀·감사 나눔 올리기";
      if (prayerDescEl) {
        prayerDescEl.textContent = "기도모임 지체들과 오늘 받은 은혜나 감사 제목을 자유롭게 나눠주세요.";
      }
      if (prayerLabelEl) prayerLabelEl.textContent = "말씀·감사 나눔";
      if (prayerContentInput) {
        prayerContentInput.value = "";
        prayerContentInput.placeholder = "예: 오늘 기도 중에 받은 은혜와 감사 제목을 함께 나눕니다.";
      }
      if (prayerSubmitBtn) prayerSubmitBtn.textContent = "나눔 올리기";
    } else {
      if (prayerTitleEl) prayerTitleEl.textContent = "새 기도제목 나누기";
      if (prayerDescEl) {
        prayerDescEl.textContent = isPrayerRoom
          ? "기도의 삼겹줄 지체들과 함께 기도할 제목을 나눠주세요."
          : "우리 다락방 순원들과 함께 기도할 제목을 나눠주세요.";
      }
      if (prayerLabelEl) prayerLabelEl.textContent = "기도제목";
      if (prayerContentInput) {
        prayerContentInput.value = "";
        prayerContentInput.placeholder = "예: 이번 주 가족의 건강과 평안을 위해 함께 기도해 주세요.";
      }
      if (prayerSubmitBtn) prayerSubmitBtn.textContent = "기도제목 올리기";
    }

    setModalError(prayerErrorEl, "");
    prayerModal.hidden = false;
    if (prayerContentInput) prayerContentInput.focus();
  }

  function closePrayerModal() {
    if (prayerModal) prayerModal.hidden = true;
  }

  function showSmallGroupMenu({ scrollTop = true } = {}) {
    activeView = "menu";
    hasExplicitSubTab = false;
    isEditingNotice = false;
    isNoticeExpanded = false;
    isMembersOpen = false;
    render();
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function openSmallGroupView(viewName) {
    if (viewName === "menu") {
      showSmallGroupMenu();
      return;
    }
    if (viewName !== "darakbang" && viewName !== "prayer_group") return;
    activeView = viewName;
    activeSubTab = viewName === "prayer_group" ? "prayer" : "qt";
    hasExplicitSubTab = false;
    isEditingNotice = false;
    isNoticeExpanded = false;
    isMembersOpen = false;
    feedPosts = [];
    window.scrollTo({ top: 0, behavior: "smooth" });

    const roomInfo = getActiveRoomInfo();
    if (state.currentUser && roomInfo && roomInfo.room) {
      await refreshFeed();
    } else {
      render();
    }
  }

  async function refreshFeed() {
    const roomInfo = getActiveRoomInfo();
    if (!state.currentUser || !roomInfo || !roomInfo.room) {
      feedPosts = [];
      render();
      return;
    }
    isLoadingFeed = true;
    render();
    try {
      feedPosts = await fetchDarakbangFeed(
        roomInfo.room.id,
        activeSubTab,
        state.currentUser.id
      );
    } finally {
      isLoadingFeed = false;
      render();
    }
  }

  async function loadUserDarakbang({ notify = true } = {}) {
    if (!state.currentUser) {
      state.darakbang = null;
      state.prayerGroup = null;
      state.sharedQtDates = new Set();
      state.sharedPrayerQtDates = new Set();
      feedPosts = [];
      isEditingNotice = false;
      isNoticeExpanded = false;
      isMembersOpen = false;
      render();
      if (notify && callbacks.onDarakbangChanged) callbacks.onDarakbangChanged();
      return;
    }

    isLoadingRoom = true;
    render();
    try {
      const groups = await fetchMySmallGroups(state.currentUser.id);
      state.darakbang = groups.darakbang || null;
      state.prayerGroup = groups.prayerGroup || null;
      const [darakbangShared, prayerShared] = await Promise.all([
        state.darakbang && state.darakbang.room
          ? fetchSharedQtDates(state.darakbang.room.id, state.currentUser.id)
          : Promise.resolve(new Set()),
        state.prayerGroup && state.prayerGroup.room
          ? fetchSharedQtDates(state.prayerGroup.room.id, state.currentUser.id)
          : Promise.resolve(new Set())
      ]);
      state.sharedQtDates = darakbangShared;
      state.sharedPrayerQtDates = prayerShared;
      if (activeView === "prayer_group" && !hasExplicitSubTab) {
        activeSubTab = "prayer";
      }
    } finally {
      isLoadingRoom = false;
    }

    if (notify && callbacks.onDarakbangChanged) callbacks.onDarakbangChanged();

    const activeInfo = getActiveRoomInfo();
    if (activeView !== "menu" && activeInfo && activeInfo.room) {
      await refreshFeed();
    } else {
      feedPosts = [];
      render();
    }
  }

  function renderSmallGroupMenu() {
    const darakbangRoom = state.darakbang && state.darakbang.room ? state.darakbang.room : null;
    const darakbangCount = (state.darakbang && state.darakbang.memberCount) || 0;
    const prayerRoom = state.prayerGroup && state.prayerGroup.room ? state.prayerGroup.room : null;
    const prayerCount = (state.prayerGroup && state.prayerGroup.memberCount) || 0;

    const darakbangStatusHtml = isLoadingRoom
      ? `<span class="bible-menu-status-pill is-loading"><i class="bible-menu-status-dot" aria-hidden="true"></i>확인 중...</span>`
      : darakbangRoom
        ? `<span class="bible-menu-status-pill is-active"><i class="bible-menu-status-dot" aria-hidden="true"></i>참여 중</span>`
        : "";
    const darakbangSubtitleHtml = isLoadingRoom
      ? "순원들과 말씀 묵상과 기도제목을 나누는 소그룹"
      : darakbangRoom
        ? `<strong>${escapeHtml(darakbangRoom.name)}</strong> · ${darakbangCount}명과 함께 나눔 중`
        : "순원들과 말씀 묵상과 기도제목을 나누는 소그룹";
    const darakbangCta = !isLoadingRoom && darakbangRoom ? "우리 다락방 들어가기 →" : "다락방 시작하기 →";
    const darakbangAria = isLoadingRoom
      ? "다락방, 참여 여부 확인 중"
      : darakbangRoom
        ? `다락방, 참여 중, ${darakbangRoom.name} ${darakbangCount}명과 함께 나눔 중, ${darakbangCta.replace(" →", "")}`
        : "다락방, 순원들과 말씀 묵상과 기도제목을 나누는 소그룹, 다락방 시작하기";

    const prayerStatusHtml = isLoadingRoom
      ? `<span class="bible-menu-status-pill is-loading"><i class="bible-menu-status-dot" aria-hidden="true"></i>확인 중...</span>`
      : prayerRoom
        ? `<span class="bible-menu-status-pill is-active"><i class="bible-menu-status-dot" aria-hidden="true"></i>참여 중</span>`
        : `<span class="bible-menu-status-pill is-active"><i class="bible-menu-status-dot" aria-hidden="true"></i>신청 중</span>`;
    const prayerSubtitleHtml = isLoadingRoom
      ? "2027 BUILD UP 기도 모임"
      : prayerRoom
        ? `<strong>${escapeHtml(prayerRoom.name)}</strong> · ${prayerCount}명과 함께 기도 중`
        : "2027 BUILD UP 기도 모임";
    const prayerCta = !isLoadingRoom && prayerRoom ? "우리 기도방 들어가기 →" : "기도 모임 보기 →";
    const prayerAria = isLoadingRoom
      ? "기도 모임, 참여 여부 확인 중"
      : prayerRoom
        ? `기도 모임, 참여 중, ${prayerRoom.name} ${prayerCount}명과 함께 기도 중, ${prayerCta.replace(" →", "")}`
        : "기도 모임, 신청 중, 2027 BUILD UP 기도 모임, 기도 모임 보기";

    return `
      <div class="bible-menu-stack smallgroup-menu-stack" aria-label="소모임 메뉴 선택">
        <button
          type="button"
          id="smallGroupCardDarakbang"
          class="bible-menu-card is-darakbang"
          data-smallgroup-view="darakbang"
          aria-label="${escapeHtml(darakbangAria)}"
        >
          <div class="bible-menu-media">
            <img
              src="./assets/smallgroup-hero-darakbang.jpg?v=44"
              alt=""
              class="bible-menu-banner-img"
              width="960"
              height="540"
              loading="lazy"
              decoding="async"
            />
          </div>
          <div class="bible-menu-body">
            <div class="bible-menu-head">
              <h2 class="bible-menu-title">다락방</h2>
              ${darakbangStatusHtml}
            </div>
            <p class="bible-menu-subtitle">${darakbangSubtitleHtml}</p>
            <div class="bible-menu-chips">
              <span class="bible-menu-chip">다락방 공지</span>
              <span class="bible-menu-chip">묵상·기도 나눔</span>
            </div>
            <span class="bible-menu-cta">${darakbangCta}</span>
          </div>
        </button>

        <button
          type="button"
          id="smallGroupCardPrayer"
          class="bible-menu-card is-prayer-group"
          data-smallgroup-view="prayer_group"
          aria-label="${escapeHtml(prayerAria)}"
        >
          <div class="bible-menu-media">
            <img
              src="./assets/smallgroup-hero-prayer.jpg?v=44"
              alt=""
              class="bible-menu-banner-img"
              width="960"
              height="540"
              loading="lazy"
              decoding="async"
            />
          </div>
          <div class="bible-menu-body">
            <div class="bible-menu-head">
              <h2 class="bible-menu-title">기도 모임</h2>
              ${prayerStatusHtml}
            </div>
            <p class="bible-menu-subtitle">${prayerSubtitleHtml}</p>
            <div class="bible-menu-chips">
              <span class="bible-menu-chip">기도 나눔</span>
              <span class="bible-menu-chip">중보 기도</span>
            </div>
            <span class="bible-menu-cta">${prayerCta}</span>
          </div>
        </button>
      </div>
    `;
  }

  function renderSubViewBar(label) {
    return `
      <div class="bible-subview-bar">
        <button type="button" class="bible-back-btn" data-smallgroup-back="menu">← 소모임 메뉴로</button>
        <span class="bible-subview-label">${escapeHtml(label)}</span>
      </div>
    `;
  }

  function renderDarakbangGuestState() {
    return `
      ${renderSubViewBar("다락방")}
      <article class="paper-card darakbang-hero-card">
        <p class="card-kicker">다락방</p>
        <h2 class="card-title">소속 다락방 순원들과 묵상과 기도를 나눠요</h2>
        <p class="card-body">다락방 기능은 로그인한 성도님만 안전하게 이용할 수 있습니다. 같은 다락방 순장님과 순원들끼리만 글이 보입니다.</p>
        <button type="button" id="darakbangLoginBtn" class="auth-submit-btn">로그인 / 회원가입하기</button>
      </article>
    `;
  }

  function renderDarakbangOnboardingState() {
    const userName = getUserDisplayName(state.currentUser);
    return `
      ${renderSubViewBar("다락방")}
      <article class="paper-card darakbang-hero-card">
        <p class="card-kicker">다락방</p>
        <h2 class="card-title">${escapeHtml(userName)}님, 아직 소속된 다락방이 없어요</h2>
        <p class="card-body">순장님이시라면 다락방을 새로 만들고, 순원이시라면 순장님께 받은 6자리 초대코드로 바로 입장해 보세요.</p>

        <div class="darakbang-onboard-actions">
          <button type="button" id="openCreateDarakbangBtn" class="darakbang-entry-card is-leader">
            <span class="darakbang-entry-badge">순장님용</span>
            <strong class="darakbang-entry-title">다락방 만들기</strong>
            <span class="darakbang-entry-desc">방 이름을 정하면 6자리 초대코드가 자동으로 발급됩니다.</span>
          </button>

          <button type="button" id="openJoinDarakbangBtn" class="darakbang-entry-card is-member">
            <span class="darakbang-entry-badge">순원용</span>
            <strong class="darakbang-entry-title">다락방 입장하기</strong>
            <span class="darakbang-entry-desc">순장님께 받은 6자리 초대코드를 입력해 바로 가입합니다.</span>
          </button>
        </div>
      </article>
    `;
  }

  function renderPrayerGroupOnboardingOrGuestState() {
    const isLoggedIn = Boolean(state.currentUser);
    const userName = isLoggedIn ? getUserDisplayName(state.currentUser) : "";

    return `
      ${renderSubViewBar("기도 모임")}

      <article class="paper-card prayer-group-hero-card">
        <div class="prayer-hero-badges">
          <span class="prayer-campaign-badge">2027 BUILD UP 21 DAYS</span>
          <span class="werye-status-badge is-open">
            <span class="werye-status-dot" aria-hidden="true"></span>
            <span>신청 중</span>
          </span>
        </div>
        <h2 class="prayer-hero-title">기도의 삼겹줄</h2>

        <blockquote class="prayer-scripture-quote">
          <p class="prayer-scripture-text">“한 사람이면 패하겠거니와 두 사람이면 맞설 수 있나니 <span class="nowrap-phrase">세&nbsp;겹&nbsp;줄은</span> 쉽게 끊어지지 아니하느니라”</p>
          <footer class="prayer-scripture-ref">전도서 4:12</footer>
        </blockquote>

        <div class="prayer-info-summary">
          <div class="prayer-info-row">
            <span class="prayer-info-label">일정</span>
            <span class="prayer-info-value">1월 6일 · 13일 · 20일 <span class="nowrap-phrase">(매주 수요일)</span></span>
          </div>
          <div class="prayer-info-row">
            <span class="prayer-info-label">시간</span>
            <div class="prayer-time-chips">
              <span class="prayer-time-chip">오후 7:00~8:00</span>
              <span class="prayer-time-chip">오후 9:30~10:30</span>
              <span class="prayer-time-choice">중 선택</span>
            </div>
          </div>
          <div class="prayer-info-row">
            <span class="prayer-info-label">장소</span>
            <span class="prayer-info-value">위례교회 조이홀 3층</span>
          </div>
        </div>

        <details class="prayer-guide-details">
          <summary class="prayer-guide-summary">기도의 삼겹줄 안내 보기</summary>
          <div class="prayer-guide-body">
            <ol class="prayer-guide-steps">
              <li class="prayer-guide-step">
                <span class="prayer-step-num" aria-hidden="true">1</span>
                <span class="prayer-step-text"><strong>세 사람이 한 조로</strong> — 21일 동안 서로의 기도제목을 품고 매일 함께 기도합니다.</span>
              </li>
              <li class="prayer-guide-step">
                <span class="prayer-step-num" aria-hidden="true">2</span>
                <span class="prayer-step-text"><strong>매주 수요일 현장 기도회</strong> — 조이홀 3층에서 오후 7시 또는 9시 30분 중 편한 시간에 함께합니다.</span>
              </li>
              <li class="prayer-guide-step">
                <span class="prayer-step-num" aria-hidden="true">3</span>
                <span class="prayer-step-text"><strong>매일 기도방 나눔</strong> — 소모임 기도방에 말씀·감사와 기도제목을 올리고 ‘아멘’으로 응원합니다.</span>
              </li>
            </ol>
            <p class="prayer-guide-solo-note"><strong>혼자 신청하셔도 괜찮습니다.</strong> 교회에서 함께 기도할 조를 정성껏 연결해 드립니다.</p>
          </div>
        </details>

        <a
          href="${PRAYER_GROUP_FORM_URL}"
          target="_blank"
          rel="noopener noreferrer"
          class="prayer-apply-link-btn"
        >
          기도의 삼겹줄 참여 신청하기 ↗
        </a>
      </article>

      <article class="paper-card prayer-group-start-card is-prayer-group">
        ${
          isLoggedIn
            ? `
              <p class="card-kicker">기도모임 시작하기</p>
              <h3 class="card-title">${escapeHtml(userName)}님, 삼겹줄 기도방에 함께해 보세요</h3>
              <p class="card-body">조 리더시라면 기도모임을 만들고, 초대코드를 받으셨다면 바로 입장해 기도제목을 나눌 수 있어요.</p>
              <div class="darakbang-onboard-actions">
                <button type="button" id="openCreatePrayerGroupBtn" class="darakbang-entry-card is-leader is-prayer-entry">
                  <span class="darakbang-entry-badge">리더용</span>
                  <strong class="darakbang-entry-title">기도모임 만들기</strong>
                  <span class="darakbang-entry-desc">기도모임 이름을 정하면 6자리 초대코드가 자동으로 발급됩니다.</span>
                </button>

                <button type="button" id="openJoinPrayerGroupBtn" class="darakbang-entry-card is-member is-prayer-entry">
                  <span class="darakbang-entry-badge">참여자용</span>
                  <strong class="darakbang-entry-title">기도모임 입장하기</strong>
                  <span class="darakbang-entry-desc">리더에게 받은 6자리 초대코드를 입력해 바로 입장합니다.</span>
                </button>
              </div>
            `
            : `
              <p class="card-kicker">기도모임 시작하기</p>
              <h3 class="card-title">로그인하고 삼겹줄 기도모임에 참여하세요</h3>
              <p class="card-body">기도모임 방 만들기와 초대코드 입장은 로그인한 성도님만 안전하게 이용할 수 있습니다.</p>
              <button type="button" id="darakbangLoginBtn" class="auth-submit-btn is-prayer-solid-btn">로그인 / 회원가입하기</button>
            `
        }
      </article>
    `;
  }

  function renderPostCard(post) {
    const isMine = state.currentUser && post.user_id === state.currentUser.id;
    const isCommentsOpen = openCommentsPostIds.has(post.id) || (post.comments && post.comments.length > 0);
    const dateLabel = formatPostDateTime(post.created_at, post.post_type === "qt" ? post.qt_date : null);

    return `
      <article class="paper-card darakbang-post-card" data-post-id="${escapeHtml(post.id)}">
        <div class="darakbang-post-head">
          <div class="darakbang-author-group">
            <span class="darakbang-author-avatar" aria-hidden="true">${escapeHtml((post.author_name || "성").slice(0, 1))}</span>
            <div>
              <strong class="darakbang-author-name">${escapeHtml(post.author_name || "성도")}</strong>
              <span class="darakbang-post-time">${escapeHtml(dateLabel)}</span>
            </div>
          </div>
          ${isMine ? `<button type="button" class="darakbang-post-del-btn" data-delete-post="${escapeHtml(post.id)}" aria-label="글 삭제">삭제</button>` : ""}
        </div>

        ${post.post_type === "qt" && (post.verse_ref || post.verse_text) ? `
          <div class="darakbang-verse-quote">
            ${post.verse_ref ? `<span class="darakbang-verse-ref">${escapeHtml(post.verse_ref)}</span>` : ""}
            ${post.verse_text ? `<p class="darakbang-verse-text">${escapeHtml(post.verse_text)}</p>` : ""}
          </div>
        ` : ""}

        <p class="darakbang-post-body">${escapeHtml(post.content || "")}</p>

        <div class="darakbang-post-actions">
          <button
            type="button"
            class="darakbang-pray-btn${post.userPrayed ? " is-active" : ""}"
            data-pray-post="${escapeHtml(post.id)}"
            data-prayed="${post.userPrayed ? "1" : "0"}"
            aria-pressed="${post.userPrayed ? "true" : "false"}"
          >
            🙏 함께 기도해요 / 아멘 <strong>${post.prayCount || 0}</strong>
          </button>

          <button
            type="button"
            class="darakbang-comment-toggle-btn"
            data-toggle-comments="${escapeHtml(post.id)}"
          >
            💬 댓글 <strong>${(post.comments && post.comments.length) || 0}</strong>
          </button>
        </div>

        <div class="darakbang-comments-wrap" data-comments-wrap="${escapeHtml(post.id)}"${isCommentsOpen ? "" : " hidden"}>
          ${post.comments && post.comments.length ? `
            <ul class="darakbang-comment-list">
              ${post.comments.map((c) => {
                const isMyComment = state.currentUser && c.user_id === state.currentUser.id;
                return `
                  <li class="darakbang-comment-item">
                    <div class="darakbang-comment-body">
                      <strong class="darakbang-comment-author">${escapeHtml(c.author_name || "성도")}</strong>
                      <span class="darakbang-comment-text">${escapeHtml(c.content || "")}</span>
                    </div>
                    ${isMyComment ? `<button type="button" class="darakbang-comment-del-btn" data-delete-comment="${escapeHtml(c.id)}" aria-label="댓글 삭제">×</button>` : ""}
                  </li>
                `;
              }).join("")}
            </ul>
          ` : ""}

          <form class="darakbang-comment-form" data-comment-form="${escapeHtml(post.id)}">
            <input
              type="text"
              class="darakbang-comment-input"
              maxlength="120"
              placeholder="짧은 응원이나 아멘을 남겨보세요"
              aria-label="응원 댓글 입력"
              required
            />
            <button type="submit" class="darakbang-comment-submit-btn">등록</button>
          </form>
        </div>
      </article>
    `;
  }

  function renderRoomState() {
    const roomInfo = getActiveRoomInfo();
    if (!roomInfo || !roomInfo.room) return renderSmallGroupMenu();

    const { room, membership, memberCount, members = [] } = roomInfo;
    const isPrayer = isPrayerGroupView();
    const isLeader = Boolean(
      (membership && membership.role === "leader") ||
        (state.currentUser && room.leader_id === state.currentUser.id)
    );
    const leaderRoleLabel = isPrayer ? "리더" : "순장";
    const memberRoleLabel = isPrayer ? "참여자" : "순원";
    const groupTypeLabel = isPrayer ? "기도모임" : "우리 다락방";
    const subViewTitle = room.name || (isPrayer ? "기도 모임" : "다락방");

    const rawNotice = room.notice && room.notice.trim() ? room.notice.trim() : "";
    const noticeText = rawNotice || "아직 등록된 공지사항이 없습니다.";
    const canExpandNotice = shouldClampNotice(rawNotice);
    const isClamped = canExpandNotice && !isNoticeExpanded;

    const firstTabLabel = isPrayer ? "말씀·감사 나눔" : "묵상 나눔";
    const themeClass = isPrayer ? " is-prayer-group" : "";

    const membersChipsHtml = members.length
      ? members
          .map((m) => {
            const mIsLeader = m.role === "leader" || m.user_id === room.leader_id;
            const mName = m.display_name || "성도";
            return `
              <span class="member-chip${mIsLeader ? " is-leader" : ""}">
                ${mIsLeader ? `<span class="member-chip-crown" aria-hidden="true">👑</span>` : ""}
                <span class="member-chip-name">${escapeHtml(mName)}</span>
                ${mIsLeader ? `<span class="member-chip-role">· ${leaderRoleLabel}</span>` : ""}
              </span>
            `;
          })
          .join("")
      : `<span class="member-chip-empty">참여 멤버 정보를 불러오는 중입니다.</span>`;

    return `
      ${renderSubViewBar(subViewTitle)}

      <div class="smallgroup-room-wrap${themeClass}">
        <article class="paper-card darakbang-hero-card${themeClass}">
          <div class="darakbang-room-top">
            <div class="darakbang-room-head-main">
              <div class="darakbang-room-badges">
                <h2 class="darakbang-room-title">${escapeHtml(room.name)}</h2>
                ${
                  isLeader
                    ? `<span class="darakbang-role-pill">${leaderRoleLabel}</span>`
                    : `<span class="darakbang-role-pill is-member">${memberRoleLabel}</span>`
                }
              </div>
              <button
                type="button"
                id="toggleMembersListBtn"
                class="members-toggle-btn"
                aria-expanded="${isMembersOpen}"
                aria-controls="smallGroupMembersPanel"
              >
                <span>${groupTypeLabel} <strong>${memberCount}명</strong> 함께하는 중</span>
                <span class="members-toggle-caret" aria-hidden="true">${isMembersOpen ? "▴" : "▾"}</span>
              </button>
            </div>
            <button type="button" id="leaveDarakbangBtn" class="darakbang-leave-btn">나가기</button>
          </div>

          <div id="smallGroupMembersPanel" class="members-list-panel"${isMembersOpen ? "" : " hidden"}>
            <div class="members-chip-grid">
              ${membersChipsHtml}
            </div>
          </div>

          ${isLeader ? `
            <div class="darakbang-invite-row">
              <span class="darakbang-invite-label">초대코드 <strong>${escapeHtml(room.invite_code)}</strong></span>
              <button type="button" id="copyInviteCodeBtn" class="darakbang-copy-code-btn">초대코드 복사</button>
            </div>
          ` : ""}

          <div class="darakbang-notice-box">
            <div class="darakbang-notice-head">
              <span class="darakbang-notice-tag">📌 공지사항</span>
              ${isLeader && !isEditingNotice ? `<button type="button" id="editNoticeBtn" class="darakbang-notice-edit-btn">수정</button>` : ""}
            </div>
            ${isEditingNotice ? `
              <form id="noticeEditForm" class="darakbang-notice-form">
                <textarea
                  id="noticeEditInput"
                  class="qt-textarea darakbang-notice-textarea"
                  rows="4"
                  placeholder="모임 일정, 장소, 함께 나눌 공지사항을 자유롭게 여러 줄로 적어주세요"
                >${escapeHtml(room.notice || "")}</textarea>
                <div class="darakbang-notice-actions">
                  <button type="button" id="cancelNoticeEditBtn" class="darakbang-notice-cancel-btn">취소</button>
                  <button type="submit" class="darakbang-notice-save-btn">저장</button>
                </div>
              </form>
            ` : `
              <p class="darakbang-notice-text${isClamped ? " is-clamped" : ""}">${escapeHtml(noticeText)}</p>
              ${canExpandNotice ? `
                <button type="button" id="toggleNoticeExpandBtn" class="notice-expand-btn" aria-expanded="${isNoticeExpanded}">
                  ${isNoticeExpanded ? "접기 ▴" : "더보기 ▾"}
                </button>
              ` : ""}
            `}
          </div>

          <div class="bible-mode-switch" role="group" aria-label="${escapeHtml(room.name)} 게시판 선택">
            ${
              isPrayer
                ? `
                  <button type="button" id="darakbangTabPrayerBtn" class="bible-mode-btn${activeSubTab === "prayer" ? " is-active" : ""}" aria-pressed="${activeSubTab === "prayer"}">기도제목</button>
                  <button type="button" id="darakbangTabQtBtn" class="bible-mode-btn${activeSubTab === "qt" ? " is-active" : ""}" aria-pressed="${activeSubTab === "qt"}">${firstTabLabel}</button>
                `
                : `
                  <button type="button" id="darakbangTabQtBtn" class="bible-mode-btn${activeSubTab === "qt" ? " is-active" : ""}" aria-pressed="${activeSubTab === "qt"}">${firstTabLabel}</button>
                  <button type="button" id="darakbangTabPrayerBtn" class="bible-mode-btn${activeSubTab === "prayer" ? " is-active" : ""}" aria-pressed="${activeSubTab === "prayer"}">기도제목</button>
                `
            }
          </div>
        </article>

        ${
          activeSubTab === "prayer"
            ? `<button type="button" id="openNewPrayerBtn" class="darakbang-new-prayer-btn${themeClass}">+ 새 기도제목 나누기</button>`
            : isPrayer
              ? `<button type="button" id="openNewSharingBtn" class="darakbang-new-prayer-btn${themeClass}">+ 새 나눔 올리기</button>`
              : ""
        }

        <div class="darakbang-feed-stack">
          ${isLoadingFeed ? `
            <div class="paper-card"><p class="card-body" style="margin:0;">나눔 글을 불러오고 있습니다...</p></div>
          ` : feedPosts.length ? (
            feedPosts.map(renderPostCard).join("")
          ) : activeSubTab === "qt" ? (
            isPrayer ? `
              <div class="paper-card darakbang-empty-card">
                <p class="darakbang-empty-title">아직 올라온 말씀·감사 나눔이 없어요</p>
                <p class="darakbang-empty-desc">위의 <strong>+ 새 나눔 올리기</strong> 버튼을 눌러 은혜와 감사를 나누거나, <strong>한구절 묵상</strong> 탭에서 <strong>[${escapeHtml(room.name)}에도 함께 나누기]</strong>를 켜면 이곳에 자동으로 올라옵니다.</p>
              </div>
            ` : `
              <div class="paper-card darakbang-empty-card">
                <p class="darakbang-empty-title">아직 나눈 묵상이 없어요</p>
                <p class="darakbang-empty-desc"><strong>한구절 묵상</strong> 탭에서 묵상노트를 작성할 때 <strong>[내 다락방에도 함께 나누기]</strong>를 켜면 이곳에 자동으로 올라옵니다.</p>
              </div>
            `
          ) : `
            <div class="paper-card darakbang-empty-card">
              <p class="darakbang-empty-title">아직 올라온 기도제목이 없어요</p>
              <p class="darakbang-empty-desc">위의 <strong>+ 새 기도제목 나누기</strong> 버튼을 눌러 함께 기도할 제목을 나눠보세요.</p>
            </div>
          `}
        </div>
      </div>
    `;
  }

  function bindEvents() {
    if (!rootEl) return;

    // 1단계 허브 카드 클릭
    rootEl.querySelectorAll("[data-smallgroup-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openSmallGroupView(btn.dataset.smallgroupView);
      });
    });

    // 2단계 뒤로가기 버튼
    rootEl.querySelectorAll('[data-smallgroup-back="menu"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        showSmallGroupMenu();
      });
    });

    const loginBtn = document.getElementById("darakbangLoginBtn");
    if (loginBtn && callbacks.onRequestLogin) {
      loginBtn.addEventListener("click", () => callbacks.onRequestLogin());
    }

    const openCreateDarakbangBtn = document.getElementById("openCreateDarakbangBtn");
    if (openCreateDarakbangBtn) {
      openCreateDarakbangBtn.addEventListener("click", () => openCreateModal("darakbang"));
    }

    const openJoinDarakbangBtn = document.getElementById("openJoinDarakbangBtn");
    if (openJoinDarakbangBtn) {
      openJoinDarakbangBtn.addEventListener("click", () => openJoinModal("darakbang"));
    }

    const openCreatePrayerGroupBtn = document.getElementById("openCreatePrayerGroupBtn");
    if (openCreatePrayerGroupBtn) {
      openCreatePrayerGroupBtn.addEventListener("click", () => openCreateModal("prayer_group"));
    }

    const openJoinPrayerGroupBtn = document.getElementById("openJoinPrayerGroupBtn");
    if (openJoinPrayerGroupBtn) {
      openJoinPrayerGroupBtn.addEventListener("click", () => openJoinModal("prayer_group"));
    }

    const toggleMembersBtn = document.getElementById("toggleMembersListBtn");
    if (toggleMembersBtn) {
      toggleMembersBtn.addEventListener("click", () => {
        isMembersOpen = !isMembersOpen;
        toggleMembersBtn.setAttribute("aria-expanded", String(isMembersOpen));
        const caret = toggleMembersBtn.querySelector(".members-toggle-caret");
        if (caret) caret.textContent = isMembersOpen ? "▴" : "▾";
        const panel = document.getElementById("smallGroupMembersPanel");
        if (panel) panel.hidden = !isMembersOpen;
      });
    }

    const toggleNoticeExpandBtn = document.getElementById("toggleNoticeExpandBtn");
    if (toggleNoticeExpandBtn) {
      toggleNoticeExpandBtn.addEventListener("click", () => {
        isNoticeExpanded = !isNoticeExpanded;
        toggleNoticeExpandBtn.setAttribute("aria-expanded", String(isNoticeExpanded));
        toggleNoticeExpandBtn.textContent = isNoticeExpanded ? "접기 ▴" : "더보기 ▾";
        const noticeTextEl = rootEl.querySelector(".darakbang-notice-text");
        if (noticeTextEl) noticeTextEl.classList.toggle("is-clamped", !isNoticeExpanded);
      });
    }

    const activeInfo = getActiveRoomInfo();

    const copyInviteBtn = document.getElementById("copyInviteCodeBtn");
    if (copyInviteBtn && activeInfo && activeInfo.room) {
      copyInviteBtn.addEventListener("click", async () => {
        const { name, invite_code } = activeInfo.room;
        const typeText = isPrayerGroupView() ? "기도모임" : "다락방";
        const shareMsg = `[위례교회 한구절 묵상] '${name}' ${typeText} 초대코드: ${invite_code}`;
        try {
          await navigator.clipboard.writeText(invite_code);
          showToast(`초대코드(${invite_code})를 복사했습니다!`);
        } catch {
          showToast(shareMsg);
        }
      });
    }

    const editNoticeBtn = document.getElementById("editNoticeBtn");
    if (editNoticeBtn) {
      editNoticeBtn.addEventListener("click", () => {
        isEditingNotice = true;
        render();
        const input = document.getElementById("noticeEditInput");
        if (input) input.focus();
      });
    }

    const cancelNoticeBtn = document.getElementById("cancelNoticeEditBtn");
    if (cancelNoticeBtn) {
      cancelNoticeBtn.addEventListener("click", () => {
        isEditingNotice = false;
        render();
      });
    }

    const noticeForm = document.getElementById("noticeEditForm");
    if (noticeForm && activeInfo && activeInfo.room) {
      noticeForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("noticeEditInput");
        const nextNotice = input ? input.value.trim() : "";
        const ok = await updateDarakbangNotice(activeInfo.room.id, nextNotice);
        if (ok) {
          activeInfo.room.notice = nextNotice;
          isEditingNotice = false;
          showToast("공지사항이 저장되었습니다.");
          render();
        } else {
          showToast("공지사항 저장에 실패했습니다.");
        }
      });
    }

    const leaveBtn = document.getElementById("leaveDarakbangBtn");
    if (leaveBtn && activeInfo && activeInfo.room && state.currentUser) {
      leaveBtn.addEventListener("click", async () => {
        const typeText = isPrayerGroupView() ? "기도모임" : "다락방";
        const confirmed = window.confirm(
          `'${activeInfo.room.name}' ${typeText}에서 나가시겠습니까? 다시 입장하려면 초대코드가 필요합니다.`
        );
        if (!confirmed) return;
        const ok = await leaveDarakbang(activeInfo.room.id, state.currentUser.id);
        if (ok) {
          showToast(`${typeText}에서 나왔습니다.`);
          if (isPrayerGroupView()) {
            state.sharedPrayerQtDates = new Set();
          } else {
            state.sharedQtDates = new Set();
          }
          isMembersOpen = false;
          isEditingNotice = false;
          await loadUserDarakbang();
        } else {
          showToast(`${typeText} 나가기에 실패했습니다.`);
        }
      });
    }

    const tabQtBtn = document.getElementById("darakbangTabQtBtn");
    if (tabQtBtn) {
      tabQtBtn.addEventListener("click", () => {
        if (activeSubTab === "qt") return;
        activeSubTab = "qt";
        hasExplicitSubTab = true;
        refreshFeed();
      });
    }

    const tabPrayerBtn = document.getElementById("darakbangTabPrayerBtn");
    if (tabPrayerBtn) {
      tabPrayerBtn.addEventListener("click", () => {
        if (activeSubTab === "prayer") return;
        activeSubTab = "prayer";
        hasExplicitSubTab = true;
        refreshFeed();
      });
    }

    const openNewPrayerBtn = document.getElementById("openNewPrayerBtn");
    if (openNewPrayerBtn) {
      openNewPrayerBtn.addEventListener("click", () => openPostModal("prayer"));
    }

    const openNewSharingBtn = document.getElementById("openNewSharingBtn");
    if (openNewSharingBtn) {
      openNewSharingBtn.addEventListener("click", () => openPostModal("sharing"));
    }

    // 🙏 함께 기도해요 / 아멘 토글
    rootEl.querySelectorAll("[data-pray-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const currentInfo = getActiveRoomInfo();
        if (!state.currentUser || !currentInfo || !currentInfo.room) return;
        const postId = btn.dataset.prayPost;
        const currentlyPrayed = btn.dataset.prayed === "1";
        btn.disabled = true;
        const ok = await togglePostPrayReaction({
          postId,
          darakbangId: currentInfo.room.id,
          userId: state.currentUser.id,
          currentlyPrayed
        });
        btn.disabled = false;
        if (ok) {
          const target = feedPosts.find((p) => p.id === postId);
          if (target) {
            const nextPrayed = !currentlyPrayed;
            target.userPrayed = nextPrayed;
            target.prayCount = Math.max(0, (target.prayCount || 0) + (currentlyPrayed ? -1 : 1));
            btn.classList.toggle("is-active", nextPrayed);
            btn.dataset.prayed = nextPrayed ? "1" : "0";
            btn.setAttribute("aria-pressed", String(nextPrayed));
            const countEl = btn.querySelector("strong");
            if (countEl) countEl.textContent = String(target.prayCount);
          }
        }
      });
    });

    // 댓글 영역 펼치기/접기
    rootEl.querySelectorAll("[data-toggle-comments]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const postId = btn.dataset.toggleComments;
        const wrap = rootEl.querySelector(`[data-comments-wrap="${postId}"]`);
        if (!wrap) return;
        const nextHidden = !wrap.hidden;
        wrap.hidden = nextHidden;
        if (nextHidden) {
          openCommentsPostIds.delete(postId);
        } else {
          openCommentsPostIds.add(postId);
          const input = wrap.querySelector(".darakbang-comment-input");
          if (input) input.focus();
        }
      });
    });

    // 짧은 응원 댓글 등록
    rootEl.querySelectorAll("[data-comment-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const currentInfo = getActiveRoomInfo();
        if (!state.currentUser || !currentInfo || !currentInfo.room) return;
        const postId = form.dataset.commentForm;
        const input = form.querySelector(".darakbang-comment-input");
        const content = input ? input.value.trim() : "";
        if (!content) return;

        const submitBtn = form.querySelector("button[type='submit']");
        if (submitBtn) submitBtn.disabled = true;
        const { error } = await addPostComment({
          postId,
          darakbangId: currentInfo.room.id,
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser),
          content
        });
        if (submitBtn) submitBtn.disabled = false;

        if (!error) {
          openCommentsPostIds.add(postId);
          await refreshFeed();
        } else {
          showToast("댓글 등록에 실패했습니다.");
        }
      });
    });

    // 본인 댓글 삭제
    rootEl.querySelectorAll("[data-delete-comment]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const commentId = btn.dataset.deleteComment;
        const ok = await deletePostComment(commentId);
        if (ok) {
          await refreshFeed();
        }
      });
    });

    // 본인 게시글 삭제
    rootEl.querySelectorAll("[data-delete-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const postId = btn.dataset.deletePost;
        if (!window.confirm("이 나눔 글을 삭제하시겠습니까?")) return;
        const ok = await deleteDarakbangPost(postId);
        if (ok) {
          showToast("글이 삭제되었습니다.");
          if (isPrayerGroupView() && state.prayerGroup && state.prayerGroup.room && state.currentUser) {
            state.sharedPrayerQtDates = await fetchSharedQtDates(state.prayerGroup.room.id, state.currentUser.id);
            if (callbacks.onDarakbangChanged) callbacks.onDarakbangChanged();
          } else if (!isPrayerGroupView() && state.darakbang && state.darakbang.room && state.currentUser) {
            state.sharedQtDates = await fetchSharedQtDates(state.darakbang.room.id, state.currentUser.id);
            if (callbacks.onDarakbangChanged) callbacks.onDarakbangChanged();
          }
          await refreshFeed();
        }
      });
    });
  }

  function render() {
    if (!rootEl) return;

    if (activeView === "menu") {
      rootEl.innerHTML = renderSmallGroupMenu();
      bindEvents();
      return;
    }

    if (isLoadingRoom) {
      const label = isPrayerGroupView() ? "기도 모임" : "다락방";
      rootEl.innerHTML = `
        ${renderSubViewBar(label)}
        <div class="paper-card"><p class="card-body" style="margin:0;">소모임 정보를 불러오고 있습니다...</p></div>
      `;
      bindEvents();
      return;
    }

    if (activeView === "prayer_group") {
      if (!state.currentUser || !state.prayerGroup || !state.prayerGroup.room) {
        rootEl.innerHTML = renderPrayerGroupOnboardingOrGuestState();
      } else {
        rootEl.innerHTML = renderRoomState();
      }
      bindEvents();
      return;
    }

    // activeView === "darakbang"
    if (!state.currentUser) {
      rootEl.innerHTML = renderDarakbangGuestState();
    } else if (!state.darakbang || !state.darakbang.room) {
      rootEl.innerHTML = renderDarakbangOnboardingState();
    } else {
      rootEl.innerHTML = renderRoomState();
    }
    bindEvents();
  }

  // 모달 이벤트 바인딩
  if (createCancelBtn) createCancelBtn.addEventListener("click", closeCreateModal);
  if (createModal) {
    createModal.addEventListener("click", (e) => {
      if (e.target === createModal) closeCreateModal();
    });
  }
  if (createSubmitBtn) {
    createSubmitBtn.addEventListener("click", async () => {
      if (!state.currentUser) return;
      const isPrayer = modalRoomType === "prayer_group";
      const typeText = isPrayer ? "기도모임" : "다락방";
      const name = createNameInput ? createNameInput.value.trim() : "";
      const notice = createNoticeInput ? createNoticeInput.value.trim() : "";
      if (!name) {
        setModalError(createErrorEl, `${typeText} 이름을 입력해 주세요.`);
        return;
      }
      setModalError(createErrorEl, "");
      createSubmitBtn.disabled = true;
      try {
        const room = await createDarakbangRoom({
          name,
          notice,
          displayName: getUserDisplayName(state.currentUser),
          roomType: modalRoomType
        });
        closeCreateModal();
        showToast(`'${room.name}' ${typeText}이 만들어졌습니다! (초대코드: ${room.invite_code})`);
        activeView = modalRoomType;
        activeSubTab = modalRoomType === "prayer_group" ? "prayer" : "qt";
        hasExplicitSubTab = false;
        await loadUserDarakbang();
      } catch {
        setModalError(createErrorEl, `${typeText} 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.`);
      } finally {
        createSubmitBtn.disabled = false;
      }
    });
  }

  if (joinCancelBtn) joinCancelBtn.addEventListener("click", closeJoinModal);
  if (joinModal) {
    joinModal.addEventListener("click", (e) => {
      if (e.target === joinModal) closeJoinModal();
    });
  }
  if (joinSubmitBtn) {
    joinSubmitBtn.addEventListener("click", async () => {
      if (!state.currentUser) return;
      const isPrayer = modalRoomType === "prayer_group";
      const typeText = isPrayer ? "기도모임" : "다락방";
      const code = joinCodeInput ? joinCodeInput.value.trim().toUpperCase() : "";
      if (code.length < 4) {
        setModalError(joinErrorEl, "전달받은 6자리 초대코드를 입력해 주세요.");
        return;
      }
      setModalError(joinErrorEl, "");
      joinSubmitBtn.disabled = true;
      try {
        const room = await joinDarakbangByCode({
          inviteCode: code,
          displayName: getUserDisplayName(state.currentUser),
          expectedRoomType: modalRoomType
        });
        closeJoinModal();
        showToast(`'${room.name}' ${typeText}에 입장했습니다!`);
        activeView = modalRoomType;
        activeSubTab = modalRoomType === "prayer_group" ? "prayer" : "qt";
        hasExplicitSubTab = false;
        await loadUserDarakbang();
      } catch (err) {
        const msg = String((err && err.message) || "");
        if (msg.includes("WRONG_ROOM_TYPE:prayer_group")) {
          setModalError(
            joinErrorEl,
            "이 코드는 '기도모임' 초대코드예요. 소모임 메뉴에서 [기도 모임]으로 들어가 입력해 주세요."
          );
        } else if (msg.includes("WRONG_ROOM_TYPE:darakbang")) {
          setModalError(
            joinErrorEl,
            "이 코드는 '다락방' 초대코드예요. 소모임 메뉴에서 [다락방]으로 들어가 입력해 주세요."
          );
        } else if (msg.includes("INVALID_INVITE_CODE")) {
          setModalError(joinErrorEl, "일치하는 초대코드가 없습니다. 영문/숫자 6자리를 다시 확인해 주세요.");
        } else {
          setModalError(joinErrorEl, `${typeText} 입장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.`);
        }
      } finally {
        joinSubmitBtn.disabled = false;
      }
    });
  }

  if (prayerCancelBtn) prayerCancelBtn.addEventListener("click", closePrayerModal);
  if (prayerModal) {
    prayerModal.addEventListener("click", (e) => {
      if (e.target === prayerModal) closePrayerModal();
    });
  }
  if (prayerSubmitBtn) {
    prayerSubmitBtn.addEventListener("click", async () => {
      const activeInfo = getActiveRoomInfo();
      if (!state.currentUser || !activeInfo || !activeInfo.room) return;
      const content = prayerContentInput ? prayerContentInput.value.trim() : "";
      const isSharing = postModalType === "sharing";
      if (!content) {
        setModalError(
          prayerErrorEl,
          isSharing ? "나눌 말씀이나 감사 내용을 입력해 주세요." : "함께 기도할 제목을 입력해 주세요."
        );
        return;
      }
      setModalError(prayerErrorEl, "");
      prayerSubmitBtn.disabled = true;
      try {
        const res = isSharing
          ? await createSmallGroupSharingPost({
              darakbangId: activeInfo.room.id,
              userId: state.currentUser.id,
              authorName: getUserDisplayName(state.currentUser),
              content
            })
          : await createDarakbangPrayerPost({
              darakbangId: activeInfo.room.id,
              userId: state.currentUser.id,
              authorName: getUserDisplayName(state.currentUser),
              content
            });
        if (res && res.error) throw res.error;
        closePrayerModal();
        activeSubTab = isSharing ? "qt" : "prayer";
        hasExplicitSubTab = true;
        showToast(isSharing ? "말씀·감사 나눔이 올라갔습니다." : "기도제목이 올라갔습니다.");
        await refreshFeed();
      } catch {
        setModalError(
          prayerErrorEl,
          isSharing ? "나눔 저장 중 오류가 발생했습니다." : "기도제목 저장 중 오류가 발생했습니다."
        );
      } finally {
        prayerSubmitBtn.disabled = false;
      }
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (createModal && !createModal.hidden) closeCreateModal();
    if (joinModal && !joinModal.hidden) closeJoinModal();
    if (prayerModal && !prayerModal.hidden) closePrayerModal();
  });

  render();

  return {
    loadUserDarakbang,
    showSmallGroupMenu,
    openSmallGroupView,
    refreshFeed,
    render
  };
}
