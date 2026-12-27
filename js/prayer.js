import {
  escapeHtml,
  formatRelativeTime,
  formatShortDate,
  getInitials,
  formatNamesSummary,
  showToast
} from "./utils.js?v=5";
import {
  getUserDisplayName,
  fetchPrayerRequests,
  createPrayerRequest,
  updatePrayerStatus,
  deletePrayerRequest,
  togglePrayerReaction,
  addPrayerComment,
  deletePrayerComment
} from "./supabaseSync.js?v=5";

export function createPrayerModule(state) {
  const rootEl = document.getElementById("prayerRoot");

  // Write modal
  const writeModal = document.getElementById("prayerWriteModal");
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

  let activeStatusFilter = "all"; // "all" | "praying" | "answered"
  let prayers = [];
  let isLoading = false;
  let editingAnswerPrayerId = null;
  const openCommentsIds = new Set();

  function getMemberColor(userId) {
    const m = (state.members || []).find((x) => x.user_id === userId);
    return (m && m.avatar_color) || "#1B2A4A";
  }

  function setError(el, msg) {
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function openWriteModal() {
    if (!writeModal) return;
    if (!state.currentUser || !state.member) {
      showToast("로그인 후 기도제목을 나눌 수 있어요.");
      return;
    }
    if (contentInput) contentInput.value = "";
    if (urgentChk) urgentChk.checked = false;
    setError(writeError, "");
    writeModal.hidden = false;
    if (contentInput) contentInput.focus();
  }

  function closeWriteModal() {
    if (writeModal) writeModal.hidden = true;
  }

  function openAnswerModal(prayer) {
    if (!answerModal || !prayer) return;
    editingAnswerPrayerId = prayer.id;
    if (answerNoteInput) answerNoteInput.value = prayer.answer_note || "";
    if (answerRevertBtn) answerRevertBtn.hidden = prayer.status !== "answered";
    setError(answerError, "");
    answerModal.hidden = false;
    if (answerNoteInput) answerNoteInput.focus();
  }

  function closeAnswerModal() {
    editingAnswerPrayerId = null;
    if (answerModal) answerModal.hidden = true;
  }

  async function refresh() {
    if (!state.currentUser || !state.member) {
      prayers = [];
      render();
      return;
    }
    isLoading = true;
    render();
    try {
      prayers = await fetchPrayerRequests({ status: "all" });
    } finally {
      isLoading = false;
      render();
    }
  }

  function getFilteredSortedPrayers() {
    const filtered = prayers.filter((p) => {
      if (activeStatusFilter === "praying") return p.status === "praying";
      if (activeStatusFilter === "answered") return p.status === "answered";
      return true;
    });
    // Sort urgent praying requests to top, then newest
    return [...filtered].sort((a, b) => {
      const aUrg = a.status === "praying" && a.is_urgent ? 1 : 0;
      const bUrg = b.status === "praying" && b.is_urgent ? 1 : 0;
      if (aUrg !== bUrg) return bUrg - aUrg;
      if (activeStatusFilter === "all" && a.status !== b.status) {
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
    if (isAnswered) {
      badgeHtml = `<span class="prayer-status-badge is-answered">🎉 응답됨</span>`;
    } else if (p.is_urgent) {
      badgeHtml = `<span class="prayer-status-badge is-urgent">🔥 긴급기도</span>`;
    }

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
          ${isMine ? `<button type="button" class="feed-delete-btn" data-del-prayer="${escapeHtml(p.id)}">삭제</button>` : ""}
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

  function render() {
    if (!rootEl) return;
    if (!state.authReady) {
      rootEl.innerHTML = `<div class="paper-card"><p class="card-body" style="margin:0;">기도나눔을 불러오고 있습니다...</p></div>`;
      return;
    }
    if (!state.currentUser || !state.member) {
      rootEl.innerHTML = `<div class="paper-card"><p class="card-body" style="margin:0;">6bro 멤버 로그인 후 기도나눔에 참여할 수 있어요.</p></div>`;
      return;
    }

    const prayingCount = prayers.filter((p) => p.status === "praying").length;
    const answeredCount = prayers.filter((p) => p.status === "answered").length;
    const list = getFilteredSortedPrayers();

    let bodyHtml = "";
    if (isLoading && !prayers.length) {
      bodyHtml = `<div class="paper-card"><p class="card-body" style="margin:0;">기도제목을 불러오고 있습니다...</p></div>`;
    } else if (!list.length) {
      bodyHtml = `
        <div class="paper-card sixbro-empty-card">
          <p class="sixbro-empty-icon" aria-hidden="true">${activeStatusFilter === "answered" ? "🎉" : "🙏"}</p>
          <p class="sixbro-empty-title">${activeStatusFilter === "answered" ? "아직 기록된 응답 간증이 없어요" : "아직 올라온 기도제목이 없어요"}</p>
          <p class="sixbro-empty-desc">${activeStatusFilter === "answered" ? "응답받은 기도가 있다면 ‘응답됨 기록’으로 함께 기뻐해요!" : "형제들과 함께 기도할 제목을 편하게 올려주세요."}</p>
        </div>
      `;
    } else {
      bodyHtml = list.map(renderPrayerCardHtml).join("");
    }

    rootEl.innerHTML = `
      <div class="paper-card sixbro-tab-hero">
        <div class="sixbro-tab-hero-text">
          <p class="card-eyebrow" style="margin-bottom:4px;">6bro 기도나눔</p>
          <p class="sixbro-tab-hero-sub">🙏 기도중 <strong>${prayingCount}건</strong> · 🎉 응답됨 <strong>${answeredCount}건</strong></p>
        </div>
        <button type="button" id="openPrayerWriteBtn" class="sixbro-primary-btn">+ 기도제목</button>
      </div>

      <div class="bible-mode-switch" role="group" aria-label="기도 상태 필터">
        <button type="button" class="bible-mode-btn${activeStatusFilter === "all" ? " is-active" : ""}" data-prayer-filter="all">전체</button>
        <button type="button" class="bible-mode-btn${activeStatusFilter === "praying" ? " is-active" : ""}" data-prayer-filter="praying">🙏 기도중 (${prayingCount})</button>
        <button type="button" class="bible-mode-btn${activeStatusFilter === "answered" ? " is-active" : ""}" data-prayer-filter="answered">🎉 응답됨 (${answeredCount})</button>
      </div>

      <div class="sixbro-feed-stack">${bodyHtml}</div>
    `;

    bindEvents();
  }

  function bindEvents() {
    const openBtn = document.getElementById("openPrayerWriteBtn");
    if (openBtn) openBtn.addEventListener("click", openWriteModal);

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

    rootEl.querySelectorAll("[data-del-prayer]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prayerId = btn.dataset.delPrayer;
        if (!window.confirm("이 기도제목을 삭제할까요?")) return;
        const ok = await deletePrayerRequest(prayerId);
        if (ok) {
          prayers = prayers.filter((x) => x.id !== prayerId);
          render();
          showToast("기도제목을 삭제했습니다.");
        } else {
          showToast("삭제에 실패했습니다.");
        }
      });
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
        await createPrayerRequest({
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          content,
          isUrgent: Boolean(urgentChk && urgentChk.checked)
        });
        closeWriteModal();
        showToast("기도제목을 올렸습니다. 함께 기도하겠습니다! 🙏");
        await refresh();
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
      }
    });
  }

  return { render, refresh };
}
