import {
  escapeHtml,
  formatRelativeTime,
  formatShortDate,
  getInitials,
  formatNamesSummary,
  showToast,
  showConfirmDialog
} from "./utils.js?v=24";
import {
  getUserDisplayName,
  fetchAllMembers,
  fetchPinnedPrayers,
  upsertMyPinnedPrayer,
  togglePinnedPrayerReaction,
  fetchPrayerRequests,
  createPrayerRequest,
  updatePrayerRequest,
  updatePrayerStatus,
  deletePrayerRequest,
  togglePrayerReaction,
  addPrayerComment,
  deletePrayerComment
} from "./supabaseSync.js?v=24";

const ICON_EMPTY_PRAYER = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>`;
const ICON_EMPTY_ANSWERED = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;

export function createPrayerModule(state, callbacks = {}) {
  const { onNavigateForward = null, onPrayerChanged = null } = callbacks;
  const rootEl = document.getElementById("prayerRoot");

  // Pinned personal prayer modal
  const pinnedModal = document.getElementById("pinnedPrayerModal");
  const pinnedInput = document.getElementById("pinnedPrayerInput");
  const pinnedError = document.getElementById("pinnedPrayerError");
  const pinnedCancelBtn = document.getElementById("pinnedPrayerCancelBtn");
  const pinnedSubmitBtn = document.getElementById("pinnedPrayerSubmitBtn");

  // Write modal
  const writeModal = document.getElementById("prayerWriteModal");
  const writeTitleEl = document.getElementById("prayerWriteTitle");
  const contentInput = document.getElementById("prayerContentInput");
  const urgentChk = document.getElementById("prayerUrgentChk");
  const writeError = document.getElementById("prayerWriteError");
  const writeCancelBtn = document.getElementById("prayerWriteCancelBtn");
  const writeSubmitBtn = document.getElementById("prayerWriteSubmitBtn");

  // Answer testimony modal
  const answerModal = document.getElementById("prayerAnswerModal");
  const answerNoteInput = document.getElementById("prayerAnswerNoteInput");
  const answerError = document.getElementById("prayerAnswerError");
  const answerRevertBtn = document.getElementById("prayerAnswerRevertBtn");
  const answerCancelBtn = document.getElementById("prayerAnswerCancelBtn");
  const answerSubmitBtn = document.getElementById("prayerAnswerSubmitBtn");

  let selectedMemberId = null; // null = main view (brother cards + live feed), string = member PrayerView
  let activeStatusFilter = "all"; // "all" | "praying" | "answered"
  let pinnedPrayers = [];
  let prayers = [];
  let isLoading = false;
  let editingPrayerId = null;
  let editingAnswerPrayerId = null;
  const openCommentsIds = new Set();

  function setError(el, msg) {
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function getOrderedMembers() {
    const uid = state.currentUser && state.currentUser.id;
    const list = Array.isArray(state.members) ? [...state.members] : [];
    // Ensure current member appears even if list not fetched yet
    if (uid && state.member && !list.some((m) => m.user_id === uid)) {
      list.unshift(state.member);
    }
    return list.sort((a, b) => {
      const aMe = a.user_id === uid ? 1 : 0;
      const bMe = b.user_id === uid ? 1 : 0;
      if (aMe !== bMe) return bMe - aMe;
      return String(a.joined_at || "").localeCompare(String(b.joined_at || ""));
    });
  }

  function getMemberColor(userId) {
    const m = (state.members || []).find((x) => x.user_id === userId);
    return (m && m.avatar_color) || "#1B2A4A";
  }

  function getPinnedByUser(userId) {
    return pinnedPrayers.find((p) => p.user_id === userId) || null;
  }

  function openPinnedModal() {
    if (!pinnedModal) return;
    if (!state.currentUser || !state.member) {
      showToast("로그인 후 고정 기도제목을 등록할 수 있어요.");
      return;
    }
    const mine = getPinnedByUser(state.currentUser.id);
    if (pinnedInput) pinnedInput.value = (mine && mine.content) || "";
    setError(pinnedError, "");
    pinnedModal.hidden = false;
    if (typeof onNavigateForward === "function") onNavigateForward("modal");
    if (pinnedInput) pinnedInput.focus();
  }

  function closePinnedModal() {
    if (pinnedModal) pinnedModal.hidden = true;
  }

  function openWriteModal() {
    if (!writeModal) return;
    if (!state.currentUser || !state.member) {
      showToast("로그인 후 기도제목을 나눌 수 있어요.");
      return;
    }
    editingPrayerId = null;
    if (writeTitleEl) writeTitleEl.textContent = "새 기도제목 나누기";
    if (writeSubmitBtn) writeSubmitBtn.textContent = "기도제목 올리기";
    if (contentInput) contentInput.value = "";
    if (urgentChk) urgentChk.checked = false;
    setError(writeError, "");
    writeModal.hidden = false;
    if (typeof onNavigateForward === "function") onNavigateForward("modal");
    if (contentInput) contentInput.focus();
  }

  function openEditPrayerModal(prayer) {
    if (!writeModal || !prayer) return;
    if (!state.currentUser || !state.member) return;
    editingPrayerId = prayer.id;
    if (writeTitleEl) writeTitleEl.textContent = "기도제목 수정";
    if (writeSubmitBtn) writeSubmitBtn.textContent = "수정 저장";
    if (contentInput) contentInput.value = prayer.content || "";
    if (urgentChk) urgentChk.checked = Boolean(prayer.is_urgent);
    setError(writeError, "");
    writeModal.hidden = false;
    if (typeof onNavigateForward === "function") onNavigateForward("modal");
    if (contentInput) contentInput.focus();
  }

  function closeWriteModal() {
    editingPrayerId = null;
    if (writeModal) writeModal.hidden = true;
  }

  function openAnswerModal(prayer) {
    if (!answerModal || !prayer) return;
    editingAnswerPrayerId = prayer.id;
    if (answerNoteInput) answerNoteInput.value = prayer.answer_note || "";
    if (answerRevertBtn) answerRevertBtn.hidden = prayer.status !== "answered";
    setError(answerError, "");
    answerModal.hidden = false;
    if (typeof onNavigateForward === "function") onNavigateForward("modal");
    if (answerNoteInput) answerNoteInput.focus();
  }

  function closeAnswerModal() {
    editingAnswerPrayerId = null;
    if (answerModal) answerModal.hidden = true;
  }

  function showMainView() {
    selectedMemberId = null;
    render();
  }

  async function refresh() {
    if (!state.currentUser || !state.member) {
      prayers = [];
      pinnedPrayers = [];
      render();
      return;
    }
    isLoading = true;
    render();
    try {
      const [members, fetchedPinned, fetchedPrayers] = await Promise.all([
        fetchAllMembers(),
        fetchPinnedPrayers(),
        fetchPrayerRequests({ status: "all" })
      ]);
      if (Array.isArray(members) && members.length) state.members = members;
      pinnedPrayers = fetchedPinned;
      prayers = fetchedPrayers;
    } finally {
      isLoading = false;
      render();
    }
  }

  function sortPrayersList(arr, prioritizePraying = true) {
    return [...arr].sort((a, b) => {
      const aUrg = a.status === "praying" && a.is_urgent ? 1 : 0;
      const bUrg = b.status === "praying" && b.is_urgent ? 1 : 0;
      if (aUrg !== bUrg) return bUrg - aUrg;
      if (prioritizePraying && a.status !== b.status) {
        return a.status === "praying" ? -1 : 1;
      }
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });
  }

  function renderPrayerCardHtml(p) {
    const uid = state.currentUser && state.currentUser.id;
    const isMine = uid && p.user_id === uid;
    const isAnswered = p.status === "answered";
    const reactions = p.reactions || [];
    const comments = p.comments || [];
    const hasReacted = uid && reactions.some((r) => r.user_id === uid);
    const isCommentsOpen = openCommentsIds.has(p.id);
    const avatarBg = getMemberColor(p.user_id);

    const prayingNames = reactions.map((r) => r.user_name).filter(Boolean);
    const prayingSummary = prayingNames.length
      ? formatNamesSummary(prayingNames, "함께 기도했어요")
      : "";

    let badgeHtml = `<span class="prayer-status-badge is-praying">🙏 기도중</span>`;
    if (isAnswered) badgeHtml = `<span class="prayer-status-badge is-answered">🎉 응답됨</span>`;
    else if (p.is_urgent) badgeHtml = `<span class="prayer-status-badge is-urgent">🔥 긴급기도</span>`;

    return `
      <article class="paper-card sixbro-feed-card prayer-card${isAnswered ? " is-answered" : p.is_urgent ? " is-urgent" : ""}" data-prayer-id="${escapeHtml(p.id)}">
        <div class="feed-card-head">
          <div class="feed-author-row">
            <span class="member-avatar" style="background:${escapeHtml(avatarBg)};" aria-hidden="true">${escapeHtml(getInitials(p.author_name))}</span>
            <div class="feed-author-meta">
              <strong class="feed-author-name">${escapeHtml(p.author_name)}</strong>
              <span class="feed-time">${escapeHtml(formatRelativeTime(p.created_at))}</span>
            </div>
          </div>
          ${badgeHtml}
        </div>

        <p class="feed-body-text">${escapeHtml(p.content)}</p>

        ${isAnswered ? `
          <div class="prayer-answer-box">
            <div class="prayer-answer-head">
              <strong>🎉 하나님께서 응답하셨어요</strong>
              ${p.answered_at ? `<span>${escapeHtml(formatShortDate(p.answered_at))}</span>` : ""}
            </div>
            ${p.answer_note ? `<p class="prayer-answer-text">${escapeHtml(p.answer_note)}</p>` : `<p class="prayer-answer-text is-muted">기도해 주신 형제님들께 감사드립니다.</p>`}
          </div>` : ""}

        <div class="prayer-action-strip">
          <button type="button" class="prayer-pray-btn${hasReacted ? " is-active" : ""}" data-pray-toggle="${escapeHtml(p.id)}" aria-pressed="${Boolean(hasReacted)}">
            <span>🙏</span>
            <span>${hasReacted ? "함께 기도중" : "함께 기도해요"}</span>
            <strong>${reactions.length}</strong>
          </button>

          ${isMine ? `
            <button type="button" class="prayer-status-action-btn" data-open-answer="${escapeHtml(p.id)}">
              ${isAnswered ? "간증 수정" : "응답됨 기록 🎉"}
            </button>` : ""}
        </div>

        ${prayingSummary ? `<p class="feed-reactor-summary">${escapeHtml(prayingSummary)}</p>` : ""}

        <div class="feed-footer-bar">
          <button type="button" class="feed-comment-toggle-btn" data-prayer-comments="${escapeHtml(p.id)}" aria-expanded="${isCommentsOpen}">
            💬 응원·중보 댓글 ${comments.length}
          </button>
          ${isMine ? `
            <div class="feed-owner-actions">
              <button type="button" class="feed-edit-btn" data-edit-prayer="${escapeHtml(p.id)}">수정</button>
              <button type="button" class="feed-delete-btn" data-del-prayer="${escapeHtml(p.id)}">삭제</button>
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
                        ${canDel ? `<button type="button" class="feed-comment-del-btn" data-del-pcomment="${escapeHtml(c.id)}" data-pcomment-prayer="${escapeHtml(p.id)}" aria-label="댓글 삭제">삭제</button>` : ""}
                      </li>`;
                  })
                  .join("")}
              </ul>` : `<p class="feed-comments-empty">함께 기도한다는 짧은 격려 한 마디를 남겨보세요.</p>`}
            <form class="feed-comment-form" data-pcomment-form="${escapeHtml(p.id)}">
              <input type="text" class="feed-comment-input" placeholder="함께 기도하겠습니다 🙏" maxlength="300" aria-label="기도 댓글 입력" />
              <button type="submit" class="feed-comment-submit">등록</button>
            </form>
          </div>` : ""}
      </article>
    `;
  }

  function renderMemberCardsHtml(orderedMembers) {
    const uid = state.currentUser && state.currentUser.id;
    if (!orderedMembers.length) return "";

    return `
      <div class="prayer-section-head">
        <span class="prayer-section-label">형제별 기도 카드</span>
        <span class="prayer-section-count">${orderedMembers.length}명</span>
      </div>
      <div class="prayer-member-grid" role="list" aria-label="형제별 기도 카드 목록">
        ${orderedMembers
          .map((m) => {
            const isMe = m.user_id === uid;
            const pinned = getPinnedByUser(m.user_id);
            const hasPinned = Boolean(pinned && pinned.content && pinned.content.trim());
            const activeCount = prayers.filter(
              (p) => p.user_id === m.user_id && p.status === "praying"
            ).length;
            const hasUrgent = prayers.some(
              (p) => p.user_id === m.user_id && p.status === "praying" && p.is_urgent
            );
            const prayedPinned = Boolean(
              pinned && uid && (pinned.reactions || []).some((r) => r.user_id === uid)
            );
            const prayedAnyActive = prayers.some(
              (p) =>
                p.user_id === m.user_id &&
                p.status === "praying" &&
                (p.reactions || []).some((r) => r.user_id === uid)
            );
            const hasPrayedForBrother = prayedPinned || prayedAnyActive;
            const previewText = hasPinned
              ? pinned.content.trim().replace(/\n+/g, " ")
              : isMe
                ? "고정 기도제목 미등록"
                : "아직 고정 기도제목이 없어요";

            return `
              <button type="button" class="prayer-member-card${isMe ? " is-me" : ""}${hasUrgent ? " is-urgent" : ""}${hasPrayedForBrother ? " is-prayed" : ""}" data-open-member="${escapeHtml(m.user_id)}" role="listitem" aria-label="${escapeHtml(m.display_name)} 형제 기도제목 보기">
                <div class="pmc-top">
                  <span class="member-avatar pmc-avatar" style="background:${escapeHtml(m.avatar_color || "#1B2A4A")};" aria-hidden="true">${escapeHtml(getInitials(m.display_name))}</span>
                  <div class="pmc-name-wrap">
                    <strong class="pmc-name">${escapeHtml(m.display_name)}</strong>
                  </div>
                  ${hasPrayedForBrother ? `<span class="pmc-prayed-badge" title="내가 함께 기도 중">🙏</span>` : ""}
                </div>
                <p class="pmc-preview${hasPinned ? "" : " is-empty"}">${escapeHtml(previewText)}</p>
                <div class="pmc-foot">
                  <span class="pmc-count">${isMe ? `<span class="pmc-me-badge">나</span> ` : ""}기도중 ${activeCount}건</span>
                  ${hasUrgent ? `<span class="pmc-urgent-dot">🔥 긴급</span>` : hasPinned ? `<span class="pmc-pin-dot">📌 고정</span>` : ""}
                </div>
              </button>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderMemberDetailView(orderedMembers) {
    const uid = state.currentUser && state.currentUser.id;
    const idx = orderedMembers.findIndex((m) => m.user_id === selectedMemberId);
    if (idx === -1) {
      selectedMemberId = null;
      return renderMainView(orderedMembers);
    }

    const member = orderedMembers[idx];
    const isMe = member.user_id === uid;
    const pinned = getPinnedByUser(member.user_id);
    const hasPinned = Boolean(pinned && pinned.content && pinned.content.trim());
    const pinnedReactions = (pinned && pinned.reactions) || [];
    const hasReactedPinned = Boolean(uid && pinnedReactions.some((r) => r.user_id === uid));
    const pinnedPrayNames = pinnedReactions.map((r) => r.user_name).filter(Boolean);
    const pinnedPraySummary = pinnedPrayNames.length
      ? formatNamesSummary(pinnedPrayNames, "함께 기도했어요")
      : "";

    const memberPrayers = sortPrayersList(
      prayers.filter((p) => p.user_id === member.user_id),
      true
    );

    const prevMember = orderedMembers[(idx - 1 + orderedMembers.length) % orderedMembers.length];
    const nextMember = orderedMembers[(idx + 1) % orderedMembers.length];

    const pinnedCardHtml = `
      <article class="paper-card pinned-prayer-card">
        <div class="pinned-card-head">
          <div class="feed-author-row">
            <span class="member-avatar" style="background:${escapeHtml(member.avatar_color || "#1B2A4A")};" aria-hidden="true">${escapeHtml(getInitials(member.display_name))}</span>
            <div class="feed-author-meta">
              <strong class="feed-author-name">📌 ${escapeHtml(member.display_name)} 형제의 고정 기도제목</strong>
              <span class="feed-time">${hasPinned && pinned.updated_at ? `최근 수정 · ${escapeHtml(formatRelativeTime(pinned.updated_at))}` : "항상 품고 기도할 상시 제목"}</span>
            </div>
          </div>
          ${isMe ? `<button type="button" id="editPinnedInDetailBtn" class="pinned-edit-btn">${hasPinned ? "수정하기" : "등록하기"}</button>` : ""}
        </div>

        ${hasPinned ? `
          <p class="feed-body-text pinned-prayer-body">${escapeHtml(pinned.content)}</p>
          <div class="prayer-action-strip">
            <button type="button" id="togglePinnedPrayBtn" class="prayer-pray-btn${hasReactedPinned ? " is-active" : ""}" data-pinned-target="${escapeHtml(member.user_id)}" aria-pressed="${hasReactedPinned}">
              <span>🙏</span>
              <span>${hasReactedPinned ? "함께 기도중" : "함께 기도해요"}</span>
              <strong>${pinnedReactions.length}</strong>
            </button>
          </div>
          ${pinnedPraySummary ? `<p class="feed-reactor-summary">${escapeHtml(pinnedPraySummary)}</p>` : ""}
        ` : `
          <p class="pinned-empty-text">
            ${isMe
              ? "아직 등록한 고정 기도제목이 없어요. 위 ‘등록하기’를 눌러 형제들이 항상 함께 기도할 수 있는 제목을 적어보세요!"
              : `${escapeHtml(member.display_name)} 형제님이 아직 고정 기도제목을 등록하지 않았어요.`}
          </p>
        `}
      </article>
    `;

    const listHtml = memberPrayers.length
      ? memberPrayers.map(renderPrayerCardHtml).join("")
      : `
          <div class="paper-card sixbro-empty-card">
            <div class="sixbro-empty-icon-svg" aria-hidden="true">${ICON_EMPTY_PRAYER}</div>
            <p class="sixbro-empty-title">아직 수시 기도제목이 없어요</p>
            <p class="sixbro-empty-desc">${isMe ? "이번 주나 긴급하게 함께 기도할 제목이 있다면 올려보세요." : "고정 기도제목으로 계속 함께 기도해 주세요!"}</p>
          </div>
        `;

    const navHtml = orderedMembers.length > 1
      ? `
          <nav class="prayer-view-nav" aria-label="형제별 기도뷰 넘기기">
            <button type="button" class="prayer-view-nav-btn" data-open-member="${escapeHtml(prevMember.user_id)}">‹ ${escapeHtml(prevMember.display_name)}</button>
            <span class="prayer-view-nav-pos">${idx + 1} / ${orderedMembers.length}</span>
            <button type="button" class="prayer-view-nav-btn" data-open-member="${escapeHtml(nextMember.user_id)}">${escapeHtml(nextMember.display_name)} ›</button>
          </nav>
        `
      : "";

    return `
      <div class="bible-subview-bar">
        <button type="button" id="backToPrayerMembersBtn" class="bible-back-btn">← 형제 목록으로</button>
        <span class="bible-subview-label">${escapeHtml(member.display_name)} 형제의 기도</span>
      </div>

      ${pinnedCardHtml}

      <div class="prayer-section-head">
        <span class="prayer-section-label">${escapeHtml(member.display_name)} 형제의 수시 기도제목</span>
        <div class="prayer-section-right">
          <span class="prayer-section-count">${memberPrayers.length}건</span>
          ${isMe ? `<button type="button" id="openPrayerWriteFromDetailBtn" class="prayer-inline-add-btn">+ 추가</button>` : ""}
        </div>
      </div>

      <div class="sixbro-feed-stack">${listHtml}</div>

      ${navHtml}
    `;
  }

  function renderMainView(orderedMembers) {
    const prayingCount = prayers.filter((p) => p.status === "praying").length;
    const answeredCount = prayers.filter((p) => p.status === "answered").length;

    const filtered = prayers.filter((p) => {
      if (activeStatusFilter === "praying") return p.status === "praying";
      if (activeStatusFilter === "answered") return p.status === "answered";
      return true;
    });
    const list = sortPrayersList(filtered, activeStatusFilter === "all");

    let bodyHtml = "";
    if (isLoading && !prayers.length && !pinnedPrayers.length) {
      bodyHtml = `<div class="paper-card skel-card" aria-busy="true"><div class="skel-line is-short"></div><div class="skel-line is-full"></div><div class="skel-line is-med"></div></div>`;
    } else if (!list.length) {
      bodyHtml = `
        <div class="paper-card sixbro-empty-card">
          <div class="sixbro-empty-icon-svg" aria-hidden="true">${activeStatusFilter === "answered" ? ICON_EMPTY_ANSWERED : ICON_EMPTY_PRAYER}</div>
          <p class="sixbro-empty-title">${activeStatusFilter === "answered" ? "아직 기록된 응답 간증이 없어요" : "아직 올라온 기도제목이 없어요"}</p>
          <p class="sixbro-empty-desc">${activeStatusFilter === "answered" ? "응답받은 기도가 있다면 ‘응답됨 기록’으로 함께 기뻐해요!" : "위 ‘+ 기도제목’ 버튼으로 함께 기도할 제목을 나눠주세요."}</p>
        </div>
      `;
    } else {
      bodyHtml = list.map(renderPrayerCardHtml).join("");
    }

    return `
      <div class="tab-hero-banner is-prayer">
        <div class="tab-hero-copy">
          <h2 class="tab-hero-title">기도 나눔</h2>
          <p class="tab-hero-sub">서로의 삶을 품고 함께 기도해요</p>
        </div>
        <div class="tab-hero-actions-grid">
          <button type="button" id="openPinnedPrayerBtn" class="tab-hero-cta is-glass">📌 내 고정기도</button>
          <button type="button" id="openPrayerWriteBtn" class="tab-hero-cta is-gold">+ 기도제목</button>
        </div>
      </div>

      ${renderMemberCardsHtml(orderedMembers)}

      <div class="prayer-section-head">
        <span class="prayer-section-label">실시간 기도 피드</span>
        <span class="prayer-section-count">전체 ${prayers.length}건</span>
      </div>

      <div class="bible-mode-switch" role="group" aria-label="기도 상태 필터">
        <button type="button" class="bible-mode-btn${activeStatusFilter === "all" ? " is-active" : ""}" data-prayer-filter="all">전체</button>
        <button type="button" class="bible-mode-btn${activeStatusFilter === "praying" ? " is-active" : ""}" data-prayer-filter="praying">🙏 기도중 (${prayingCount})</button>
        <button type="button" class="bible-mode-btn${activeStatusFilter === "answered" ? " is-active" : ""}" data-prayer-filter="answered">🎉 응답됨 (${answeredCount})</button>
      </div>

      <div class="sixbro-feed-stack">${bodyHtml}</div>
    `;
  }

  function render() {
    if (!rootEl) return;
    if (!state.authReady) {
      rootEl.innerHTML = `<div class="paper-card skel-card" aria-busy="true"><div class="skel-line is-short"></div><div class="skel-line is-full"></div><div class="skel-line is-med"></div></div>`;
      return;
    }
    if (!state.currentUser || !state.member) {
      rootEl.innerHTML = `<div class="paper-card"><p class="card-body" style="margin:0;">6bro 멤버 로그인 후 기도 나눔에 참여할 수 있어요.</p></div>`;
      return;
    }

    const orderedMembers = getOrderedMembers();
    rootEl.innerHTML = selectedMemberId
      ? renderMemberDetailView(orderedMembers)
      : renderMainView(orderedMembers);

    bindEvents();
  }

  function bindEvents() {
    const openPinnedBtn = document.getElementById("openPinnedPrayerBtn");
    if (openPinnedBtn) openPinnedBtn.addEventListener("click", openPinnedModal);

    const editPinnedBtn = document.getElementById("editPinnedInDetailBtn");
    if (editPinnedBtn) editPinnedBtn.addEventListener("click", openPinnedModal);

    const openWriteBtn = document.getElementById("openPrayerWriteBtn");
    if (openWriteBtn) openWriteBtn.addEventListener("click", openWriteModal);

    const openWriteDetailBtn = document.getElementById("openPrayerWriteFromDetailBtn");
    if (openWriteDetailBtn) openWriteDetailBtn.addEventListener("click", openWriteModal);

    const backBtn = document.getElementById("backToPrayerMembersBtn");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        selectedMemberId = null;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    rootEl.querySelectorAll("[data-open-member]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const wasMain = !selectedMemberId;
        selectedMemberId = btn.dataset.openMember;
        if (wasMain && typeof onNavigateForward === "function") {
          onNavigateForward("prayer-detail");
        }
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    const togglePinnedPrayBtn = document.getElementById("togglePinnedPrayBtn");
    if (togglePinnedPrayBtn) {
      togglePinnedPrayBtn.addEventListener("click", async () => {
        const targetUserId = togglePinnedPrayBtn.dataset.pinnedTarget;
        const target = getPinnedByUser(targetUserId);
        if (!target || !state.currentUser) return;
        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        if (!Array.isArray(target.reactions)) target.reactions = [];
        const idx = target.reactions.findIndex((r) => r.user_id === uid);
        const hasReacted = idx !== -1;

        if (hasReacted) target.reactions.splice(idx, 1);
        else target.reactions.push({ target_user_id: targetUserId, user_id: uid, user_name: userName });
        render();

        const ok = await togglePinnedPrayerReaction({ targetUserId, userId: uid, userName, hasReacted });
        if (!ok) {
          await refresh();
          showToast("기도 표시 처리 중 오류가 발생했습니다.");
        } else if (typeof onPrayerChanged === "function") {
          onPrayerChanged();
        }
      });
    }

    rootEl.querySelectorAll("[data-prayer-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeStatusFilter = btn.dataset.prayerFilter;
        render();
      });
    });

    rootEl.querySelectorAll("[data-pray-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prayerId = btn.dataset.prayToggle;
        const p = prayers.find((x) => x.id === prayerId);
        if (!p || !state.currentUser) return;
        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        const idx = p.reactions.findIndex((r) => r.user_id === uid);
        const hasReacted = idx !== -1;

        if (hasReacted) p.reactions.splice(idx, 1);
        else p.reactions.push({ prayer_id: prayerId, user_id: uid, user_name: userName });
        render();

        const ok = await togglePrayerReaction({ prayerId, userId: uid, userName, hasReacted });
        if (!ok) {
          await refresh();
          showToast("기도 표시 처리 중 오류가 발생했습니다.");
        } else if (typeof onPrayerChanged === "function") {
          onPrayerChanged();
        }
      });
    });

    rootEl.querySelectorAll("[data-open-answer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = prayers.find((x) => x.id === btn.dataset.openAnswer);
        if (p) openAnswerModal(p);
      });
    });

    rootEl.querySelectorAll("[data-prayer-comments]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.prayerComments;
        if (openCommentsIds.has(id)) openCommentsIds.delete(id);
        else openCommentsIds.add(id);
        render();
      });
    });

    rootEl.querySelectorAll("[data-pcomment-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const prayerId = form.dataset.pcommentForm;
        const input = form.querySelector(".feed-comment-input");
        const content = input ? input.value.trim() : "";
        if (!content || !state.currentUser) return;
        const submit = form.querySelector(".feed-comment-submit");
        if (submit) submit.disabled = true;
        const created = await addPrayerComment({
          prayerId,
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          content
        });
        if (submit) submit.disabled = false;
        if (created) {
          const p = prayers.find((x) => x.id === prayerId);
          if (p) p.comments = [...(p.comments || []), created];
          render();
        } else {
          showToast("댓글 등록에 실패했습니다.");
        }
      });
    });

    rootEl.querySelectorAll("[data-del-pcomment]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const commentId = btn.dataset.delPcomment;
        const prayerId = btn.dataset.pcommentPrayer;
        const ok = await deletePrayerComment(commentId);
        if (ok) {
          const p = prayers.find((x) => x.id === prayerId);
          if (p) p.comments = (p.comments || []).filter((c) => c.id !== commentId);
          render();
        }
      });
    });

    rootEl.querySelectorAll("[data-edit-prayer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = prayers.find((x) => x.id === btn.dataset.editPrayer);
        if (p) openEditPrayerModal(p);
      });
    });

    rootEl.querySelectorAll("[data-del-prayer]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prayerId = btn.dataset.delPrayer;
        const confirmed = await showConfirmDialog({
          title: "기도제목 삭제",
          message: "이 기도제목을 삭제할까요?",
          confirmText: "삭제",
          danger: true
        });
        if (!confirmed) return;
        const ok = await deletePrayerRequest(prayerId);
        if (ok) {
          prayers = prayers.filter((x) => x.id !== prayerId);
          render();
          showToast("기도제목을 삭제했습니다.");
          if (typeof onPrayerChanged === "function") onPrayerChanged();
        } else {
          showToast("삭제에 실패했습니다.");
        }
      });
    });
  }

  // Pinned prayer modal bindings
  if (pinnedCancelBtn) pinnedCancelBtn.addEventListener("click", closePinnedModal);
  if (pinnedModal) {
    pinnedModal.addEventListener("click", (e) => {
      if (e.target === pinnedModal) closePinnedModal();
    });
  }
  if (pinnedSubmitBtn) {
    pinnedSubmitBtn.addEventListener("click", async () => {
      const content = pinnedInput ? pinnedInput.value.trim() : "";
      if (!content) {
        setError(pinnedError, "고정 기도제목을 입력해 주세요.");
        return;
      }
      if (!state.currentUser || !state.member) return;
      pinnedSubmitBtn.disabled = true;
      setError(pinnedError, "");
      try {
        await upsertMyPinnedPrayer({
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          content
        });
        closePinnedModal();
        showToast("나의 고정 기도제목을 저장했습니다! 📌");
        await refresh();
        if (typeof onPrayerChanged === "function") onPrayerChanged();
      } catch (err) {
        setError(pinnedError, (err && err.message) || "저장 중 오류가 발생했습니다.");
      } finally {
        pinnedSubmitBtn.disabled = false;
      }
    });
  }

  // Write modal bindings
  if (writeCancelBtn) writeCancelBtn.addEventListener("click", closeWriteModal);
  if (writeModal) {
    writeModal.addEventListener("click", (e) => {
      if (e.target === writeModal) closeWriteModal();
    });
  }
  if (writeSubmitBtn) {
    writeSubmitBtn.addEventListener("click", async () => {
      const content = contentInput ? contentInput.value.trim() : "";
      if (!content) {
        setError(writeError, "기도제목을 입력해 주세요.");
        return;
      }
      if (!state.currentUser || !state.member) return;
      writeSubmitBtn.disabled = true;
      setError(writeError, "");
      try {
        const wasEdit = Boolean(editingPrayerId);
        if (wasEdit) {
          await updatePrayerRequest(editingPrayerId, {
            content,
            isUrgent: Boolean(urgentChk && urgentChk.checked)
          });
        } else {
          await createPrayerRequest({
            userId: state.currentUser.id,
            authorName: getUserDisplayName(state.currentUser, state.member),
            content,
            isUrgent: Boolean(urgentChk && urgentChk.checked)
          });
        }
        closeWriteModal();
        showToast(wasEdit ? "기도제목을 수정했습니다." : "기도제목을 올렸습니다. 함께 기도하겠습니다! 🙏");
        await refresh();
        if (typeof onPrayerChanged === "function") onPrayerChanged();
      } catch (err) {
        setError(writeError, (err && err.message) || "등록 중 오류가 발생했습니다.");
      } finally {
        writeSubmitBtn.disabled = false;
      }
    });
  }

  // Answer modal bindings
  if (answerCancelBtn) answerCancelBtn.addEventListener("click", closeAnswerModal);
  if (answerModal) {
    answerModal.addEventListener("click", (e) => {
      if (e.target === answerModal) closeAnswerModal();
    });
  }
  if (answerSubmitBtn) {
    answerSubmitBtn.addEventListener("click", async () => {
      if (!editingAnswerPrayerId) return;
      answerSubmitBtn.disabled = true;
      const ok = await updatePrayerStatus(editingAnswerPrayerId, {
        status: "answered",
        answerNote: answerNoteInput ? answerNoteInput.value.trim() : ""
      });
      answerSubmitBtn.disabled = false;
      if (ok) {
        closeAnswerModal();
        showToast("응답 간증을 기록했습니다! 함께 기뻐합니다 🎉");
        await refresh();
        if (typeof onPrayerChanged === "function") onPrayerChanged();
      } else {
        setError(answerError, "저장 중 오류가 발생했습니다.");
      }
    });
  }
  if (answerRevertBtn) {
    answerRevertBtn.addEventListener("click", async () => {
      if (!editingAnswerPrayerId) return;
      answerRevertBtn.disabled = true;
      const ok = await updatePrayerStatus(editingAnswerPrayerId, {
        status: "praying",
        answerNote: ""
      });
      answerRevertBtn.disabled = false;
      if (ok) {
        closeAnswerModal();
        showToast("기도중 상태로 되돌렸습니다.");
        await refresh();
        if (typeof onPrayerChanged === "function") onPrayerChanged();
      }
    });
  }

  function closeAllModals() {
    let closed = false;
    if (pinnedModal && !pinnedModal.hidden) { closePinnedModal(); closed = true; }
    if (writeModal && !writeModal.hidden) { closeWriteModal(); closed = true; }
    if (answerModal && !answerModal.hidden) { closeAnswerModal(); closed = true; }
    return closed;
  }

  function isInDetailView() {
    return Boolean(selectedMemberId);
  }

  return { render, refresh, showMainView, openWriteModal, closeAllModals, isInDetailView };
}
