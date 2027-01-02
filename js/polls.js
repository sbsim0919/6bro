import {
  escapeHtml,
  formatRelativeTime,
  copyTextToClipboard,
  showToast,
  showConfirmDialog
} from "./utils.js?v=24";
import {
  getUserDisplayName,
  fetchGroupPolls,
  createGroupPoll,
  updateGroupPollClosed,
  deleteGroupPoll,
  submitPollVotes
} from "./supabaseSync.js?v=24";

const ICON_POLL = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"></rect><line x1="8" y1="15" x2="8" y2="11"></line><line x1="12" y1="15" x2="12" y2="8"></line><line x1="16" y1="15" x2="16" y2="12"></line></svg>`;
const ICON_SHARE = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

function isPollEffectivelyClosed(poll) {
  if (!poll) return true;
  if (poll.is_closed) return true;
  if (poll.closes_at) {
    const t = new Date(poll.closes_at).getTime();
    if (Number.isFinite(t) && Date.now() >= t) return true;
  }
  return false;
}

function formatCloseAtLabel(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${m}/${day} ${hh}:${mm} 마감`;
}

export function createPollsModule(state, callbacks = {}) {
  const { onPollChanged = null, onModalOpened = null } = callbacks;

  const rootEl = document.getElementById("myNotePollsRoot");
  const modal = document.getElementById("pollWriteModal");
  const titleInput = document.getElementById("pollTitleInput");
  const descInput = document.getElementById("pollDescInput");
  const optionsListEl = document.getElementById("pollOptionsList");
  const addOptionBtn = document.getElementById("pollAddOptionBtn");
  const multiChk = document.getElementById("pollMultiChk");
  const anonChk = document.getElementById("pollAnonChk");
  const closeAtInput = document.getElementById("pollCloseAtInput");
  const errorBox = document.getElementById("pollWriteError");
  const cancelBtn = document.getElementById("pollWriteCancelBtn");
  const submitBtn = document.getElementById("pollWriteSubmitBtn");

  let polls = [];
  let activeFilter = "all"; // "all" | "open" | "closed"
  let isLoading = false;
  let isSubmitting = false;
  let draftOptions = ["", ""];

  function setError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg || "";
    errorBox.hidden = !msg;
  }

  function renderDraftOptions() {
    if (!optionsListEl) return;
    optionsListEl.innerHTML = draftOptions
      .map(
        (val, idx) => `
          <div class="poll-draft-opt-row">
            <input
              type="text"
              class="plan-title-input poll-draft-opt-input"
              data-draft-opt-idx="${idx}"
              value="${escapeHtml(val)}"
              maxlength="60"
              placeholder="선택지 ${idx + 1}"
            />
            ${draftOptions.length > 2
              ? `<button type="button" class="poll-draft-opt-rm" data-rm-opt-idx="${idx}" aria-label="선택지 삭제">✕</button>`
              : ""}
          </div>
        `
      )
      .join("");

    optionsListEl.querySelectorAll("[data-draft-opt-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        draftOptions[Number(inp.dataset.draftOptIdx)] = inp.value;
      });
    });
    optionsListEl.querySelectorAll("[data-rm-opt-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (draftOptions.length <= 2) return;
        draftOptions.splice(Number(btn.dataset.rmOptIdx), 1);
        renderDraftOptions();
      });
    });
    if (addOptionBtn) addOptionBtn.hidden = draftOptions.length >= 8;
  }

  function openCreateModal() {
    if (!modal) return;
    if (!state.currentUser || !state.member) {
      showToast("로그인 후 투표를 만들 수 있어요.");
      return;
    }
    setError("");
    draftOptions = ["", ""];
    if (titleInput) titleInput.value = "";
    if (descInput) descInput.value = "";
    if (multiChk) multiChk.checked = false;
    if (anonChk) anonChk.checked = false;
    if (closeAtInput) closeAtInput.value = "";
    renderDraftOptions();
    modal.hidden = false;
    if (typeof onModalOpened === "function") onModalOpened();
    if (titleInput) titleInput.focus();
  }

  function closeCreateModal() {
    if (!modal || isSubmitting) return;
    modal.hidden = true;
  }

  async function refresh() {
    if (!state.currentUser || !state.member) {
      polls = [];
      render();
      return polls;
    }
    isLoading = true;
    render();
    try {
      polls = await fetchGroupPolls();
    } finally {
      isLoading = false;
      render();
    }
    return polls;
  }

  function getCachedSummary() {
    const active = polls.filter((p) => !isPollEffectivelyClosed(p));
    return {
      totalCount: polls.length,
      activeCount: active.length,
      latestActiveTitle: active[0] ? active[0].title : ""
    };
  }

  function getActivePolls() {
    return polls.filter((p) => !isPollEffectivelyClosed(p));
  }

  function buildShareText(poll) {
    const opts = (poll.options || []).map((o, i) => `${i + 1}. ${o.label}`).join("\n");
    const closeLine = poll.closes_at ? `\n마감: ${formatCloseAtLabel(poll.closes_at)}` : "";
    return `[6bro 투표] ${poll.title}${closeLine}\n${opts}\n\n참여하기 👉 https://6bro.vercel.app`;
  }

  function renderPollCardHtml(poll) {
    const uid = state.currentUser && state.currentUser.id;
    const isLeader = Boolean(state.member && state.member.role === "leader");
    const canManage = Boolean(uid && (poll.user_id === uid || isLeader));
    const closed = isPollEffectivelyClosed(poll);
    const votes = Array.isArray(poll.votes) ? poll.votes : [];
    const options = Array.isArray(poll.options) ? poll.options : [];

    const distinctVoters = new Set(votes.map((v) => v.user_id));
    const totalVoterCount = distinctVoters.size;
    const myOptionIds = new Set(
      uid ? votes.filter((v) => v.user_id === uid).map((v) => v.option_id) : []
    );

    const members = state.members || [];
    const nonVoters = !poll.is_anonymous && !closed && members.length > 0
      ? members.filter((m) => !distinctVoters.has(m.user_id)).map((m) => m.display_name)
      : [];

    const badges = [
      `<span class="poll-status-badge${closed ? " is-closed" : " is-open"}">${closed ? "마감됨" : "진행 중"}</span>`,
      poll.allow_multiple ? `<span class="poll-meta-tag">복수선택</span>` : "",
      poll.is_anonymous ? `<span class="poll-meta-tag">익명</span>` : "",
      poll.closes_at ? `<span class="poll-meta-tag">${escapeHtml(formatCloseAtLabel(poll.closes_at))}</span>` : ""
    ].filter(Boolean).join("");

    const optionsHtml = options
      .map((opt) => {
        const optVotes = votes.filter((v) => v.option_id === opt.id);
        const count = optVotes.length;
        const pct = totalVoterCount > 0 ? Math.round((count / totalVoterCount) * 100) : 0;
        const isPicked = myOptionIds.has(opt.id);
        const voterNames = !poll.is_anonymous && optVotes.length
          ? optVotes.map((v) => v.user_name).filter(Boolean).join(", ")
          : "";

        return `
          <button
            type="button"
            class="poll-opt-btn${isPicked ? " is-picked" : ""}${closed ? " is-closed" : ""}"
            data-vote-poll="${escapeHtml(poll.id)}"
            data-vote-opt="${escapeHtml(opt.id)}"
            ${closed ? "disabled" : ""}
            aria-pressed="${isPicked}"
          >
            <span class="poll-opt-fill" style="width:${pct}%" aria-hidden="true"></span>
            <span class="poll-opt-main">
              <span class="poll-opt-check" aria-hidden="true">${isPicked ? ICON_CHECK : ""}</span>
              <span class="poll-opt-label">${escapeHtml(opt.label)}</span>
              <span class="poll-opt-stat"><strong>${count}표</strong>${totalVoterCount > 0 ? ` (${pct}%)` : ""}</span>
            </span>
            ${voterNames ? `<span class="poll-opt-voters">${escapeHtml(voterNames)}</span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <article class="paper-card poll-card${closed ? " is-closed" : ""}">
        <div class="poll-card-top">
          <div class="poll-badge-row">${badges}</div>
          <span class="poll-voter-total">${totalVoterCount}명 참여</span>
        </div>

        <h3 class="poll-card-title">${escapeHtml(poll.title)}</h3>
        ${poll.description ? `<p class="poll-card-desc">${escapeHtml(poll.description)}</p>` : ""}

        <div class="poll-options-stack">${optionsHtml}</div>

        ${nonVoters.length
          ? `<p class="ops-non-responders">미투표 (${nonVoters.length}명): ${escapeHtml(nonVoters.join(", "))}</p>`
          : ""}

        <div class="notice-card-foot">
          <span class="notice-author">${escapeHtml(poll.author_name)} · ${escapeHtml(formatRelativeTime(poll.created_at))}</span>
          <div class="notice-actions">
            <button type="button" class="ops-share-btn" data-share-poll="${escapeHtml(poll.id)}" title="카톡방 공유용 복사">
              ${ICON_SHARE}<span>공유</span>
            </button>
            ${canManage
              ? `<button type="button" class="feed-edit-btn" data-toggle-close-poll="${escapeHtml(poll.id)}">${poll.is_closed ? "다시 열기" : "마감"}</button>
                 <button type="button" class="feed-delete-btn" data-del-poll="${escapeHtml(poll.id)}">삭제</button>`
              : ""}
          </div>
        </div>
      </article>
    `;
  }

  function render() {
    if (!rootEl) return;

    const filtered = polls.filter((p) => {
      const closed = isPollEffectivelyClosed(p);
      if (activeFilter === "open") return !closed;
      if (activeFilter === "closed") return closed;
      return true;
    });

    const openCount = polls.filter((p) => !isPollEffectivelyClosed(p)).length;
    const closedCount = polls.length - openCount;

    let bodyHtml = "";
    if (isLoading && !polls.length) {
      bodyHtml = `<div class="paper-card skel-card" aria-busy="true"><div class="skel-line is-short"></div><div class="skel-line is-title"></div><div class="skel-line is-full"></div></div>`;
    } else if (!filtered.length) {
      bodyHtml = `
        <div class="paper-card sixbro-empty-card">
          <div class="sixbro-empty-icon-svg" aria-hidden="true">${ICON_POLL}</div>
          <p class="sixbro-empty-title">${activeFilter === "closed" ? "마감된 투표가 없어요" : "진행 중인 투표가 없어요"}</p>
          <p class="sixbro-empty-desc">모임 날짜·식당·메뉴 등을 정할 때<br />위 ‘+ 투표 만들기’로 간편하게 의견을 모아보세요.</p>
        </div>
      `;
    } else {
      bodyHtml = filtered.map(renderPollCardHtml).join("");
    }

    rootEl.innerHTML = `
      <div class="tab-hero-banner is-polls">
        <div class="tab-hero-copy">
          <h2 class="tab-hero-title">6bro 투표</h2>
          <p class="tab-hero-sub">날짜·장소·메뉴 등 형제들 의견을 빠르게 모아요</p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openPollWriteBtn" class="tab-hero-cta is-gold">+ 투표 만들기</button>
        </div>
      </div>

      <div class="bible-mode-switch" role="group" aria-label="투표 상태 필터">
        <button type="button" class="bible-mode-btn${activeFilter === "all" ? " is-active" : ""}" data-poll-filter="all">전체 (${polls.length})</button>
        <button type="button" class="bible-mode-btn${activeFilter === "open" ? " is-active" : ""}" data-poll-filter="open">진행 중 (${openCount})</button>
        <button type="button" class="bible-mode-btn${activeFilter === "closed" ? " is-active" : ""}" data-poll-filter="closed">마감 (${closedCount})</button>
      </div>

      <div class="sixbro-feed-stack">${bodyHtml}</div>
    `;

    bindEvents();
  }

  function bindEvents() {
    if (!rootEl) return;

    const openBtn = document.getElementById("openPollWriteBtn");
    if (openBtn) openBtn.addEventListener("click", openCreateModal);

    rootEl.querySelectorAll("[data-poll-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.pollFilter || "all";
        render();
      });
    });

    rootEl.querySelectorAll("[data-vote-poll]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!state.currentUser || !state.member) {
          showToast("로그인 후 투표할 수 있어요.");
          return;
        }
        const pollId = btn.dataset.votePoll;
        const optId = btn.dataset.voteOpt;
        const poll = polls.find((p) => p.id === pollId);
        if (!poll || isPollEffectivelyClosed(poll)) return;

        const uid = state.currentUser.id;
        const userName = getUserDisplayName(state.currentUser, state.member);
        const curMine = (poll.votes || []).filter((v) => v.user_id === uid).map((v) => v.option_id);

        let nextIds = [];
        if (poll.allow_multiple) {
          nextIds = curMine.includes(optId)
            ? curMine.filter((id) => id !== optId)
            : [...curMine, optId];
        } else {
          nextIds = curMine.includes(optId) ? [] : [optId];
        }

        const otherVotes = (poll.votes || []).filter((v) => v.user_id !== uid);
        poll.votes = [
          ...otherVotes,
          ...nextIds.map((oid) => ({ poll_id: pollId, option_id: oid, user_id: uid, user_name: userName }))
        ];
        render();

        const ok = await submitPollVotes({
          pollId,
          userId: uid,
          userName,
          selectedOptionIds: nextIds
        });
        if (!ok) {
          showToast("투표 저장에 실패했습니다.");
          await refresh();
        } else if (typeof onPollChanged === "function") {
          onPollChanged();
        }
      });
    });

    rootEl.querySelectorAll("[data-share-poll]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const poll = polls.find((p) => p.id === btn.dataset.sharePoll);
        if (!poll) return;
        const copied = await copyTextToClipboard(buildShareText(poll));
        showToast(copied ? "카톡방 공유 문구를 복사했습니다" : "복사에 실패했습니다.");
      });
    });

    rootEl.querySelectorAll("[data-toggle-close-poll]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const poll = polls.find((p) => p.id === btn.dataset.toggleClosePoll);
        if (!poll) return;
        const nextClosed = !poll.is_closed;
        const ok = await updateGroupPollClosed(poll.id, nextClosed);
        if (ok) {
          poll.is_closed = nextClosed;
          render();
          showToast(nextClosed ? "투표를 마감했습니다." : "투표를 다시 열었습니다.");
          if (typeof onPollChanged === "function") onPollChanged();
        } else {
          showToast("상태 변경에 실패했습니다.");
        }
      });
    });

    rootEl.querySelectorAll("[data-del-poll]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pollId = btn.dataset.delPoll;
        const confirmed = await showConfirmDialog({
          title: "투표 삭제",
          message: "이 투표를 삭제할까요? 참여 기록도 함께 삭제됩니다.",
          confirmText: "삭제",
          danger: true
        });
        if (!confirmed) return;
        const ok = await deleteGroupPoll(pollId);
        if (ok) {
          polls = polls.filter((p) => p.id !== pollId);
          render();
          showToast("투표를 삭제했습니다.");
          if (typeof onPollChanged === "function") onPollChanged();
        } else {
          showToast("삭제에 실패했습니다.");
        }
      });
    });
  }

  if (addOptionBtn) {
    addOptionBtn.addEventListener("click", () => {
      if (draftOptions.length >= 8) return;
      draftOptions.push("");
      renderDraftOptions();
    });
  }
  if (cancelBtn) cancelBtn.addEventListener("click", closeCreateModal);
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeCreateModal();
    });
  }
  if (submitBtn) {
    submitBtn.addEventListener("click", async () => {
      if (isSubmitting) return;
      if (!state.currentUser || !state.member) {
        setError("로그인이 필요합니다.");
        return;
      }
      const title = titleInput ? titleInput.value.trim() : "";
      const description = descInput ? descInput.value.trim() : "";
      const cleanedOpts = draftOptions
        .map((s) => String(s || "").trim())
        .filter(Boolean)
        .map((label, idx) => ({ id: `opt_${idx + 1}`, label }));

      if (!title) {
        setError("투표 제목을 입력해 주세요.");
        return;
      }
      if (cleanedOpts.length < 2) {
        setError("선택지를 최소 2개 이상 입력해 주세요.");
        return;
      }

      const closesAtRaw = closeAtInput && closeAtInput.value ? closeAtInput.value : "";
      const closesAt = closesAtRaw ? new Date(closesAtRaw).toISOString() : null;

      isSubmitting = true;
      submitBtn.disabled = true;
      setError("");
      try {
        const created = await createGroupPoll({
          userId: state.currentUser.id,
          authorName: getUserDisplayName(state.currentUser, state.member),
          title,
          description,
          options: cleanedOpts,
          allowMultiple: Boolean(multiChk && multiChk.checked),
          isAnonymous: Boolean(anonChk && anonChk.checked),
          closesAt
        });
        polls = [created, ...polls];
        modal.hidden = true;
        activeFilter = "all";
        render();
        showToast("투표를 등록했습니다.");
        if (typeof onPollChanged === "function") onPollChanged();
      } catch (err) {
        setError((err && err.message) || "투표 등록 중 오류가 발생했습니다.");
      } finally {
        isSubmitting = false;
        submitBtn.disabled = false;
      }
    });
  }

  return {
    refresh,
    render,
    openCreateModal,
    closeCreateModal,
    getCachedSummary,
    getActivePolls
  };
}
