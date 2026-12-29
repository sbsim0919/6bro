import {
  escapeHtml,
  formatKoreanDate,
  formatShortDate,
  formatRelativeTime,
  getDdayLabel,
  getInitials,
  getTodayLocalIso,
  showToast,
  calcStreakDays
} from "./utils.js?v=10";
import {
  getRecord,
  hasAnyRecordActivity,
  persistRecords,
  saveQtReminder
} from "./storage.js?v=10";
import {
  deleteQtRecordFromDb,
  getUserDisplayName,
  fetchMonthQtCheckins,
  fetchSharedQtPostsByDate,
  fetchGroupNotices,
  createGroupNotice,
  updateGroupNotice,
  deleteGroupNotice,
  updateMyDisplayName,
  fetchAllMembers,
  upsertPushSubscriptionInDb,
  updateReminderTimeInDb
} from "./supabaseSync.js?v=10";
import { VAPID_PUBLIC_KEY } from "./pushConfig.js?v=10";

function formatKoreanTimeOption(timeStr) {
  const safe = typeof timeStr === "string" && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : "07:00";
  const [hStr, mStr] = safe.split(":");
  const h = Number(hStr);
  const period = h < 12 ? "오전" : "오후";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${period} ${h12}:${mStr}`;
}

function buildReminderTimeOptions() {
  const options = [];
  for (let h = 5; h <= 23; h += 1) {
    for (const m of [0, 30]) {
      const val = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      options.push({ value: val, label: formatKoreanTimeOption(val) });
    }
  }
  return options;
}

const REMINDER_TIME_OPTIONS = buildReminderTimeOptions();

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export function createNotesModule(state, onOpenQtDate, onDataChanged, callbacks = {}) {
  const {
    onSignOut = null,
    onOpenInstallGuide = null,
    albumModule = null,
    onMemberNameUpdated = null,
    onNavigateForward = null
  } = callbacks;

  const menuSection = document.getElementById("myNoteMenuSection");
  const menuCards = document.querySelectorAll(".mynote-hub-card[data-note-section]");
  const backBtns = document.querySelectorAll('[data-notes-back="menu"]');

  const overviewCalMetric = document.getElementById("overviewCalMetric");
  const overviewCalSub = document.getElementById("overviewCalSub");
  const overviewCalFill = document.getElementById("overviewCalProgressFill");
  const overviewNoticeMetric = document.getElementById("overviewNoticeMetric");
  const overviewNoticeSub = document.getElementById("overviewNoticeSub");
  const overviewAlbumMetric = document.getElementById("overviewAlbumMetric");
  const overviewAlbumSub = document.getElementById("overviewAlbumSub");
  const overviewAlbumThumbs = document.getElementById("overviewAlbumThumbs");
  const overviewProfileMetric = document.getElementById("overviewProfileMetric");
  const overviewProfileSub = document.getElementById("overviewProfileSub");
  const notesHeroMembersStat = document.getElementById("notesHeroMembersStat");
  const notesHeroCheckinsStat = document.getElementById("notesHeroCheckinsStat");
  const notesHeroAlbumStat = document.getElementById("notesHeroAlbumStat");

  const calView = document.getElementById("myNoteQtView");
  const noticesView = document.getElementById("myNoteNoticesView");
  const albumView = document.getElementById("myNoteAlbumView");
  const profileView = document.getElementById("myNoteProfileView");

  const noticesRoot = document.getElementById("myNoteNoticesRoot");
  const profileRoot = document.getElementById("myNoteProfileRoot");

  const notesSummaryGrid = document.getElementById("notesSummaryGrid");
  const prevMonthBtn = document.getElementById("prevMonthBtn");
  const nextMonthBtn = document.getElementById("nextMonthBtn");
  const calendarMonthTitle = document.getElementById("calendarMonthTitle");
  const calendarGrid = document.getElementById("calendarGrid");
  const notesCalendarCard = document.getElementById("notesCalendarCard");
  const notesDetailCard = document.getElementById("notesDetailCard");
  const notesArchiveListWrap = document.getElementById("notesArchiveListWrap");
  const notesViewCalBtn = document.getElementById("notesViewCalBtn");
  const notesViewListBtn = document.getElementById("notesViewListBtn");
  const notesMonthProgressLabel = document.getElementById("notesMonthProgressLabel");
  const notesMonthProgressPct = document.getElementById("notesMonthProgressPct");
  const notesMonthProgressFill = document.getElementById("notesMonthProgressFill");

  // Notice modal
  const noticeModal = document.getElementById("noticeWriteModal");
  const noticeModalTitle = document.getElementById("noticeModalTitle");
  const noticeTitleInput = document.getElementById("noticeTitleInput");
  const noticeDateInput = document.getElementById("noticeDateInput");
  const noticeContentInput = document.getElementById("noticeContentInput");
  const noticePinnedChk = document.getElementById("noticePinnedChk");
  const noticeError = document.getElementById("noticeWriteError");
  const noticeCancelBtn = document.getElementById("noticeWriteCancelBtn");
  const noticeSubmitBtn = document.getElementById("noticeWriteSubmitBtn");

  let activeSection = "menu"; // "menu" | "calendar" | "notices" | "album" | "profile"
  let notesViewMode = "calendar"; // "calendar" | "list"
  let monthCheckins = []; // [{user_id, qt_date, display_name}]
  let selectedDateSharedPosts = [];
  let notices = [];
  let editingNoticeId = null;

  function getAvailableMonths() {
    const set = new Set(state.qtEntries.map((e) => String(e.date || "").slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)));
    if (!set.size) return ["2026-11", "2026-12"];
    return [...set].sort();
  }

  function getCurrentYm() {
    const months = getAvailableMonths();
    if (state.calendarMonthIndex < 0) state.calendarMonthIndex = 0;
    if (state.calendarMonthIndex >= months.length) state.calendarMonthIndex = months.length - 1;
    return months[state.calendarMonthIndex];
  }

  function getMonthQtStats() {
    const ym = getCurrentYm();
    const monthEntries = state.qtEntries.filter((e) => e.date.startsWith(ym));
    let completedCount = 0;
    let copyDoneCount = 0;
    let noteCount = 0;
    monthEntries.forEach((e) => {
      const rec = state.qtRecords[e.date];
      if (!rec) return;
      if (rec.completed) completedCount += 1;
      if (rec.copyDone) copyDoneCount += 1;
      if ((rec.noteText && rec.noteText.trim()) || (rec.sermonNoteText && rec.sermonNoteText.trim())) {
        noteCount += 1;
      }
    });
    const totalMonthDays = monthEntries.length || 1;
    const monthPct = Math.round((completedCount / totalMonthDays) * 100);
    return { ym, monthEntries, completedCount, copyDoneCount, noteCount, totalMonthDays, monthPct };
  }

  async function refreshHubData() {
    if (!state.currentUser || !state.member) return;
    const ym = getCurrentYm();
    const [checkins, fetchedNotices, members] = await Promise.all([
      fetchMonthQtCheckins(ym),
      fetchGroupNotices(),
      fetchAllMembers()
    ]);
    monthCheckins = checkins;
    notices = fetchedNotices;
    state.members = members;
    if (albumModule) {
      await albumModule.refreshSummaryOnly();
    }
    renderOverviewCards();
    if (activeSection === "calendar") {
      selectedDateSharedPosts = await fetchSharedQtPostsByDate(state.selectedCalendarDate);
      renderCalendarView();
    } else if (activeSection === "notices") {
      renderNoticesView();
    } else if (activeSection === "album" && albumModule) {
      albumModule.render();
    } else if (activeSection === "profile") {
      renderProfileView();
    }
  }

  function renderOverviewCards() {
    const { completedCount, monthPct } = getMonthQtStats();
    const streakDays = calcStreakDays(state.qtRecords);
    const totalCheckinCount = monthCheckins.length;

    if (overviewCalMetric) overviewCalMetric.textContent = `연속 ${streakDays}일`;
    if (overviewCalSub) {
      overviewCalSub.textContent = totalCheckinCount > 0
        ? `우리 반 이번 달 ${totalCheckinCount}회 묵상 · 내 완료 ${completedCount}일`
        : completedCount > 0
          ? `내 이번 달 ${completedCount}일 묵상 완료`
          : "함께 매일 한구절 묵상을 체크해 보세요";
    }
    if (overviewCalFill) overviewCalFill.style.width = `${Math.min(100, Math.max(0, monthPct))}%`;

    if (overviewNoticeMetric) {
      overviewNoticeMetric.textContent = `${notices.length}건`;
    }
    if (overviewNoticeSub) {
      const top = notices[0];
      overviewNoticeSub.textContent = top
        ? `${top.is_pinned ? "📌 " : ""}${top.title}`
        : "모임 일정과 안내사항을 올려보세요";
    }

    const albumSum = albumModule ? albumModule.getCachedSummary() : { totalCount: 0, previewUrls: [] };
    if (overviewAlbumMetric) overviewAlbumMetric.textContent = `${albumSum.totalCount}개`;
    if (overviewAlbumSub) {
      overviewAlbumSub.textContent = albumSum.totalCount > 0
        ? "사진 · 동영상 · 은혜 나눔 모아보기"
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

    const reminder = state.qtReminder || { enabled: false, time: "07:00" };
    const memberCount = (state.members || []).length;
    if (notesHeroMembersStat) notesHeroMembersStat.textContent = `멤버 ${memberCount}명`;
    if (notesHeroCheckinsStat) notesHeroCheckinsStat.textContent = `이달 묵상 ${totalCheckinCount}회`;
    if (notesHeroAlbumStat) notesHeroAlbumStat.textContent = `추억 ${albumSum.totalCount}개`;
    if (overviewProfileMetric) {
      overviewProfileMetric.textContent = reminder.enabled
        ? `알림 ${formatKoreanTimeOption(reminder.time)}`
        : memberCount > 0
          ? `멤버 ${memberCount}명`
          : "알림 꺼짐";
    }
    if (overviewProfileSub) {
      const name = getUserDisplayName(state.currentUser, state.member);
      overviewProfileSub.textContent = state.currentUser
        ? `${name}님 · 26년 남자반 · 알림 관리`
        : "로그인하고 함께 시작하기";
    }
  }

  function applyVisibility() {
    if (menuSection) menuSection.hidden = activeSection !== "menu";
    if (calView) calView.hidden = activeSection !== "calendar";
    if (noticesView) noticesView.hidden = activeSection !== "notices";
    if (albumView) albumView.hidden = activeSection !== "album";
    if (profileView) profileView.hidden = activeSection !== "profile";
  }

  async function setActiveSection(section, { scrollTop = true } = {}) {
    if (!["menu", "calendar", "notices", "album", "profile"].includes(section)) return;
    const wasMenu = activeSection === "menu";
    activeSection = section;
    if (wasMenu && section !== "menu" && typeof onNavigateForward === "function") {
      onNavigateForward("notes-detail");
    }
    applyVisibility();
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });

    if (section === "menu") {
      renderOverviewCards();
    } else if (section === "calendar") {
      const ym = getCurrentYm();
      const todayIso = getTodayLocalIso();
      if (!state.selectedCalendarDate.startsWith(ym)) {
        state.selectedCalendarDate = todayIso.startsWith(ym) ? todayIso : `${ym}-01`;
      }
      renderCalendarView();
      if (state.currentUser && state.member) {
        const [checkins, shared] = await Promise.all([
          fetchMonthQtCheckins(ym),
          fetchSharedQtPostsByDate(state.selectedCalendarDate)
        ]);
        monthCheckins = checkins;
        selectedDateSharedPosts = shared;
        renderCalendarView();
      }
    } else if (section === "notices") {
      renderNoticesView();
      if (state.currentUser && state.member) {
        notices = await fetchGroupNotices();
        renderNoticesView();
        renderOverviewCards();
      }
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

  async function handleDeleteQtRecord(dateStr) {
    if (!window.confirm(`${dateStr} 날짜의 묵상 기록(필사·빈칸·묵상노트)을 삭제할까요?`)) return;
    delete state.qtRecords[dateStr];
    persistRecords(state.qtRecords);
    if (state.currentUser) {
      await deleteQtRecordFromDb(state.currentUser.id, dateStr);
    }
    monthCheckins = monthCheckins.filter(
      (c) => !(c.user_id === (state.currentUser && state.currentUser.id) && c.qt_date === dateStr)
    );
    renderNotesTab();
    if (typeof onDataChanged === "function") onDataChanged();
    showToast("묵상 기록을 삭제했습니다.");
  }

  function renderArchiveList(entryMap) {
    if (!notesArchiveListWrap) return;
    const savedDates = Object.keys(state.qtRecords)
      .filter((d) => hasAnyRecordActivity(state.qtRecords[d]))
      .sort((a, b) => (a < b ? 1 : -1));

    if (!savedDates.length) {
      notesArchiveListWrap.innerHTML = `<article class="paper-card"><p class="card-body" style="margin:0;">아직 저장된 내 묵상 기록이 없어요.</p></article>`;
      return;
    }

    notesArchiveListWrap.innerHTML = savedDates
      .map((dateStr) => {
        const entry = entryMap.get(dateStr) || { date: dateStr, day_of_week: "", title: "묵상 기록", passage_ref: "" };
        const rec = getRecord(state.qtRecords, dateStr);
        const label = entry.day_of_week ? formatKoreanDate(entry) : dateStr;
        return `
          <article class="paper-card">
            <div class="qt-hero-top">
              <span class="qt-day-badge${entry.is_sunday ? " is-sunday" : ""}">${escapeHtml(label)}</span>
              <span class="qt-ref-pill">${escapeHtml(entry.passage_ref || "")}</span>
            </div>
            <h3 class="card-title">${escapeHtml(entry.title || "묵상 기록")}</h3>
            <div class="detail-badges-row">
              <span class="detail-badge${rec.completed ? " is-done" : ""}">${rec.completed ? "묵상 완료 ✓" : "묵상 미완료"}</span>
              ${rec.copyDone ? `<span class="detail-badge is-done">필사 완료 ✓</span>` : ""}
            </div>
            ${rec.noteText.trim() ? `<div class="detail-block"><p class="detail-block-label">묵상노트</p><p class="detail-block-text">${escapeHtml(rec.noteText)}</p></div>` : ""}
            ${rec.sermonNoteText.trim() ? `<div class="detail-block"><p class="detail-block-label">주일 말씀 노트</p><p class="detail-block-text">${escapeHtml(rec.sermonNoteText)}</p></div>` : ""}
            <div class="detail-actions-row">
              <button type="button" class="open-qt-btn archive-edit-btn" data-archive-date="${dateStr}">수정하기</button>
              <button type="button" class="delete-qt-record-btn archive-del-btn" data-archive-date="${dateStr}">삭제</button>
            </div>
          </article>
        `;
      })
      .join("");

    notesArchiveListWrap.querySelectorAll(".archive-edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => onOpenQtDate(btn.dataset.archiveDate));
    });
    notesArchiveListWrap.querySelectorAll(".archive-del-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleDeleteQtRecord(btn.dataset.archiveDate));
    });
  }

  function renderCalendarView() {
    if (!calendarGrid || !notesDetailCard) return;

    const months = getAvailableMonths();
    const { ym, completedCount, copyDoneCount, noteCount, totalMonthDays, monthPct } = getMonthQtStats();
    const [year, month] = ym.split("-").map(Number);

    if (calendarMonthTitle) calendarMonthTitle.textContent = `${year}년 ${month}월`;
    if (prevMonthBtn) prevMonthBtn.disabled = state.calendarMonthIndex <= 0;
    if (nextMonthBtn) nextMonthBtn.disabled = state.calendarMonthIndex >= months.length - 1;

    const streakDays = calcStreakDays(state.qtRecords);
    const streakBadge = document.getElementById("notesStreakBadge");
    if (streakBadge) {
      streakBadge.textContent = streakDays > 0 ? `연속 묵상 🌱 ${streakDays}일째` : "오늘 묵상 시작 🌱";
    }
    if (notesMonthProgressLabel) notesMonthProgressLabel.textContent = `${month}월 내 묵상 달성률 (${completedCount}/${totalMonthDays}일)`;
    if (notesMonthProgressPct) notesMonthProgressPct.textContent = `${monthPct}%`;
    if (notesMonthProgressFill) notesMonthProgressFill.style.width = `${Math.min(100, monthPct)}%`;
    if (notesSummaryGrid) {
      notesSummaryGrid.innerHTML = `
        <span class="notes-inline-stat">우리 반 체크 <strong>${monthCheckins.length}회</strong></span>
        <span class="notes-inline-dot" aria-hidden="true">·</span>
        <span class="notes-inline-stat">필사 <strong>${copyDoneCount}회</strong></span>
        <span class="notes-inline-dot" aria-hidden="true">·</span>
        <span class="notes-inline-stat">노트 <strong>${noteCount}개</strong></span>
      `;
    }

    const isCal = notesViewMode === "calendar";
    if (notesViewCalBtn) {
      notesViewCalBtn.classList.toggle("is-active", isCal);
      notesViewCalBtn.setAttribute("aria-pressed", String(isCal));
    }
    if (notesViewListBtn) {
      notesViewListBtn.classList.toggle("is-active", !isCal);
      notesViewListBtn.setAttribute("aria-pressed", String(!isCal));
    }
    if (notesCalendarCard) notesCalendarCard.hidden = !isCal;
    if (notesDetailCard) notesDetailCard.hidden = !isCal;
    if (notesArchiveListWrap) notesArchiveListWrap.hidden = isCal;

    const entryMap = new Map(state.qtEntries.map((e) => [e.date, e]));
    if (!isCal) {
      renderArchiveList(entryMap);
      return;
    }

    // Group check-ins by date
    const checkinByDate = new Map();
    monthCheckins.forEach((c) => {
      if (!checkinByDate.has(c.qt_date)) checkinByDate.set(c.qt_date, []);
      checkinByDate.get(c.qt_date).push(c);
    });

    const firstWeekday = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const todayIso = getTodayLocalIso();

    let gridHtml = "";
    for (let i = 0; i < firstWeekday; i += 1) {
      gridHtml += `<div class="calendar-cell-empty" aria-hidden="true"></div>`;
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${ym}-${String(day).padStart(2, "0")}`;
      const hasEntry = entryMap.has(dateStr);
      const rec = state.qtRecords[dateStr];
      const isCompleted = Boolean(rec && rec.completed);
      const hasActivity = hasAnyRecordActivity(rec);
      const dayCheckins = checkinByDate.get(dateStr) || [];
      const isSelected = dateStr === state.selectedCalendarDate;
      const isToday = dateStr === todayIso;

      const classes = [
        "calendar-day",
        isCompleted ? "is-completed" : "",
        !isCompleted && hasActivity ? "has-activity" : "",
        dayCheckins.length ? "has-bro-checkins" : "",
        isSelected ? "is-selected" : "",
        isToday ? "is-today" : ""
      ].filter(Boolean).join(" ");

      gridHtml += `
        <button type="button" class="${classes}" data-cal-date="${dateStr}" ${hasEntry ? "" : "disabled"} aria-label="${month}월 ${day}일${dayCheckins.length ? ` ${dayCheckins.length}명 완료` : ""}">
          <span class="calendar-day-num">${day}</span>
          ${dayCheckins.length ? `<span class="calendar-bro-count">${dayCheckins.length}명</span>` : `<span class="calendar-day-dot" aria-hidden="true"></span>`}
        </button>
      `;
    }
    calendarGrid.innerHTML = gridHtml;
    calendarGrid.querySelectorAll(".calendar-day[data-cal-date]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.selectedCalendarDate = btn.dataset.calDate;
        selectedDateSharedPosts = await fetchSharedQtPostsByDate(state.selectedCalendarDate);
        renderCalendarView();
      });
    });

    const entry = entryMap.get(state.selectedCalendarDate);
    if (!entry) {
      notesDetailCard.innerHTML = `<p class="card-body">선택한 날짜의 묵상 데이터를 찾을 수 없습니다.</p>`;
      return;
    }

    const dayCheckins = checkinByDate.get(entry.date) || [];
    const rec = getRecord(state.qtRecords, entry.date);
    const hasNotes = Boolean(rec.noteText.trim() || rec.sermonNoteText.trim() || rec.copyText.trim());

    notesDetailCard.innerHTML = `
      <div class="qt-hero-top">
        <span class="qt-day-badge${entry.is_sunday ? " is-sunday" : ""}">${escapeHtml(formatKoreanDate(entry))}</span>
        <span class="qt-ref-pill">${escapeHtml(entry.passage_ref || "")}</span>
      </div>
      <h3 class="card-title">${escapeHtml(entry.title || "")}</h3>

      <div class="detail-block shared-checkin-block">
        <p class="detail-block-label">함께 묵상한 형제들 (${dayCheckins.length}명)</p>
        ${dayCheckins.length ? `
          <div class="bro-checkin-chips">
            ${dayCheckins
              .map((c) => `<span class="bro-checkin-chip">✓ ${escapeHtml(c.display_name)}</span>`)
              .join("")}
          </div>` : `<p class="detail-muted-line">아직 이 날 완료한 형제가 없어요. 첫 완료자가 되어보세요!</p>`}
      </div>

      ${selectedDateSharedPosts.length ? `
        <div class="detail-block">
          <p class="detail-block-label">이 날 공유된 묵상 은혜 (${selectedDateSharedPosts.length}건)</p>
          <div class="shared-qt-mini-list">
            ${selectedDateSharedPosts
              .map((sp) => `
                <div class="shared-qt-mini-card">
                  <strong>${escapeHtml(sp.author_name)}</strong>
                  <p>${escapeHtml(sp.content)}</p>
                </div>`)
              .join("")}
          </div>
        </div>` : ""}

      <div class="detail-block my-private-block">
        <p class="detail-block-label">나의 묵상 기록 (나만 보기)</p>
        <div class="detail-badges-row" style="margin-bottom:8px;">
          <span class="detail-badge${rec.completed ? " is-done" : ""}">${rec.completed ? "묵상 완료 ✓" : "묵상 미완료"}</span>
          ${!entry.is_sunday ? `<span class="detail-badge${rec.copyDone ? " is-done" : ""}">${rec.copyDone ? "필사 완료 ✓" : "필사 전"}</span>` : ""}
        </div>
        ${rec.noteText.trim() ? `<p class="detail-block-text">${escapeHtml(rec.noteText)}</p>` : `<p class="detail-muted-line">비공개 개인 메모가 아직 없어요.</p>`}
      </div>

      <div class="detail-actions-row">
        <button type="button" id="openQtDateBtn" class="open-qt-btn">${hasNotes || rec.completed ? "내 묵상 수정하기" : "이 날 묵상 열기"}</button>
        ${hasNotes || rec.completed ? `<button type="button" id="deleteQtDateBtn" class="delete-qt-record-btn">삭제</button>` : ""}
      </div>
    `;

    const openBtn = document.getElementById("openQtDateBtn");
    if (openBtn) openBtn.addEventListener("click", () => onOpenQtDate(entry.date));
    const delBtn = document.getElementById("deleteQtDateBtn");
    if (delBtn) delBtn.addEventListener("click", () => handleDeleteQtRecord(entry.date));
  }

  // ---------- Notices (공지·안내사항) ----------

  function openNoticeModal(notice = null) {
    if (!noticeModal) return;
    editingNoticeId = notice ? notice.id : null;
    if (noticeModalTitle) noticeModalTitle.textContent = notice ? "공지 수정하기" : "공지 · 안내사항 올리기";
    if (noticeTitleInput) noticeTitleInput.value = notice ? notice.title : "";
    if (noticeDateInput) noticeDateInput.value = notice && notice.event_date ? notice.event_date : "";
    if (noticeContentInput) noticeContentInput.value = notice ? notice.content : "";
    if (noticePinnedChk) noticePinnedChk.checked = Boolean(notice && notice.is_pinned);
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

  function renderNoticesView() {
    if (!noticesRoot) return;
    const uid = state.currentUser && state.currentUser.id;
    const isLeader = Boolean(state.member && state.member.role === "leader");

    const listHtml = notices.length
      ? notices
          .map((n) => {
            const canEdit = uid && (n.user_id === uid || isLeader);
            const dday = n.event_date ? getDdayLabel(n.event_date) : "";
            return `
              <article class="paper-card notice-item-card${n.is_pinned ? " is-pinned" : ""}">
                <div class="notice-card-head">
                  <div class="notice-badges">
                    ${n.is_pinned ? `<span class="notice-pin-badge">📌 고정</span>` : ""}
                    ${n.event_date ? `<span class="notice-date-badge">${escapeHtml(dday)} · ${escapeHtml(formatShortDate(n.event_date))}</span>` : ""}
                  </div>
                  <span class="feed-time">${escapeHtml(formatRelativeTime(n.created_at))}</span>
                </div>
                <h3 class="notice-card-title">${escapeHtml(n.title)}</h3>
                <p class="feed-body-text">${escapeHtml(n.content)}</p>
                <div class="notice-card-foot">
                  <span class="notice-author">작성: ${escapeHtml(n.author_name)}</span>
                  ${canEdit ? `
                    <div class="notice-actions">
                      <button type="button" class="feed-comment-del-btn" data-edit-notice="${escapeHtml(n.id)}">수정</button>
                      <button type="button" class="feed-comment-del-btn is-danger" data-del-notice="${escapeHtml(n.id)}">삭제</button>
                    </div>` : ""}
                </div>
              </article>
            `;
          })
          .join("")
      : `
          <div class="paper-card sixbro-empty-card">
            <p class="sixbro-empty-icon" aria-hidden="true">📢</p>
            <p class="sixbro-empty-title">아직 등록된 공지사항이 없어요</p>
            <p class="sixbro-empty-desc">모임 일정, 장소, 식사 안내 등을<br />형제님 누구나 편하게 올려주세요.</p>
            <button type="button" class="empty-cta-btn" data-open-notice-write="1">+ 첫 공지 올리기</button>
          </div>
        `;

    noticesRoot.innerHTML = `
      <div class="tab-hero-banner is-notices">
        <div class="tab-hero-copy">
          <span class="tab-hero-kicker">6bro 안내 게시판</span>
          <h2 class="tab-hero-title">공지 · 안내사항</h2>
          <p class="tab-hero-sub">멤버 누구나 일정과 안내를 올릴 수 있어요</p>
        </div>
        <div class="tab-hero-action-single">
          <button type="button" id="openNoticeWriteBtn" class="tab-hero-cta is-gold">+ 공지 올리기</button>
        </div>
      </div>
      <div class="sixbro-feed-stack">${listHtml}</div>
    `;

    const openBtn = document.getElementById("openNoticeWriteBtn");
    if (openBtn) openBtn.addEventListener("click", () => openNoticeModal(null));
    noticesRoot.querySelectorAll("[data-open-notice-write]").forEach((btn) => {
      btn.addEventListener("click", () => openNoticeModal(null));
    });

    noticesRoot.querySelectorAll("[data-edit-notice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const n = notices.find((x) => x.id === btn.dataset.editNotice);
        if (n) openNoticeModal(n);
      });
    });

    noticesRoot.querySelectorAll("[data-del-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("이 공지사항을 삭제할까요?")) return;
        const ok = await deleteGroupNotice(btn.dataset.delNotice);
        if (ok) {
          notices = notices.filter((x) => x.id !== btn.dataset.delNotice);
          renderNoticesView();
          renderOverviewCards();
          showToast("공지를 삭제했습니다.");
        }
      });
    });
  }

  // ---------- Profile & Members & Reminder ----------

  async function subscribeWebPush(reminderTime) {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return { ok: false, reason: "unsupported" };
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      const subJson = sub && typeof sub.toJSON === "function" ? sub.toJSON() : null;
      const endpoint = subJson && subJson.endpoint;
      const p256dh = subJson && subJson.keys && subJson.keys.p256dh;
      const authKey = subJson && subJson.keys && subJson.keys.auth;
      if (!endpoint || !p256dh || !authKey) return { ok: false, reason: "invalid" };
      if (state.currentUser) {
        const saved = await upsertPushSubscriptionInDb(state.currentUser.id, {
          endpoint, p256dh, authKey, reminderTime, isEnabled: true
        });
        return { ok: saved };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "error" };
    }
  }

  function renderProfileView() {
    if (!profileRoot) return;
    const user = state.currentUser;
    const member = state.member;
    const displayName = getUserDisplayName(user, member);
    const userEmail = (user && user.email) || "";
    const avatarBg = (member && member.avatar_color) || "#1B2A4A";
    const isLeader = Boolean(member && member.role === "leader");
    const reminder = state.qtReminder || { enabled: false, time: "07:00" };
    const members = state.members || [];

    const optionsHtml = REMINDER_TIME_OPTIONS.map(
      (opt) => `<option value="${opt.value}"${opt.value === reminder.time ? " selected" : ""}>${escapeHtml(opt.label)}</option>`
    ).join("");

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

        <button type="button" id="profileAuthActionBtn" class="profile-auth-btn is-logout">로그아웃</button>
      </article>

      <article class="paper-card profile-card">
        <div class="card-header-row">
          <p class="card-eyebrow" style="margin:0;">6bro 26년 남자반 멤버</p>
          <span class="qt-ref-pill">${members.length}명</span>
        </div>
        <div class="members-list-grid">
          ${members.length ? members.map((m) => `
            <div class="member-list-item">
              <span class="member-avatar" style="background:${escapeHtml(m.avatar_color || "#1B2A4A")};" aria-hidden="true">${escapeHtml(getInitials(m.display_name))}</span>
              <div class="member-list-meta">
                <strong>${escapeHtml(m.display_name)}${m.role === "leader" ? " <span class=\"member-leader-dot\">리더</span>" : ""}</strong>
                <span>${escapeHtml(formatShortDate(m.joined_at))} 합류</span>
              </div>
            </div>`).join("") : `<p class="card-note" style="margin:0;">아직 멤버 목록을 불러오는 중입니다.</p>`}
        </div>
      </article>

      <article class="paper-card profile-card">
        <div class="reminder-header-row">
          <div class="reminder-title-wrap">
            <p class="card-eyebrow" style="margin-bottom:4px;">한구절 묵상 매일 알림</p>
            <p class="reminder-subtitle">원하는 시간에 오늘의 말씀을 받아보세요</p>
          </div>
          <label class="reminder-toggle-switch" aria-label="한구절 묵상 매일 알림 켜기/끄기">
            <input type="checkbox" id="qtReminderToggle"${reminder.enabled ? " checked" : ""} />
            <span class="reminder-toggle-slider" aria-hidden="true"></span>
          </label>
        </div>

        <div class="reminder-time-row">
          <label class="reminder-time-label" for="qtReminderTimeSelect">알림 받을 시간</label>
          <select id="qtReminderTimeSelect" class="reminder-time-select">${optionsHtml}</select>
        </div>

        <button type="button" id="openInstallGuideFromProfileBtn" class="profile-install-guide-btn">
          <span class="profile-install-guide-left">
            <span class="profile-install-guide-icon" aria-hidden="true">📱</span>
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

    const logoutBtn = document.getElementById("profileAuthActionBtn");
    if (logoutBtn) logoutBtn.addEventListener("click", () => { if (onSignOut) onSignOut(); });

    const reminderToggle = document.getElementById("qtReminderToggle");
    if (reminderToggle) {
      reminderToggle.addEventListener("change", async () => {
        const curTime = (state.qtReminder && state.qtReminder.time) || "07:00";
        const nextEnabled = reminderToggle.checked;
        if (!nextEnabled) {
          state.qtReminder = { enabled: false, time: curTime };
          saveQtReminder(state.qtReminder);
          renderOverviewCards();
          if (state.currentUser) await updateReminderTimeInDb(state.currentUser.id, { reminderTime: curTime, isEnabled: false });
          showToast("알림을 껐습니다.");
          return;
        }
        if ("Notification" in window) {
          let perm = Notification.permission;
          if (perm === "default") {
            try { perm = await Notification.requestPermission(); } catch { perm = "denied"; }
          }
          if (perm !== "granted") {
            reminderToggle.checked = false;
            showToast("브라우저 설정에서 알림 권한을 허용해 주세요.");
            return;
          }
        }
        state.qtReminder = { enabled: true, time: curTime };
        saveQtReminder(state.qtReminder);
        renderOverviewCards();
        await subscribeWebPush(curTime);
        showToast(`매일 ${formatKoreanTimeOption(curTime)} 알림 시간을 저장했습니다.`);
      });
    }

    const timeSelect = document.getElementById("qtReminderTimeSelect");
    if (timeSelect) {
      timeSelect.addEventListener("change", async () => {
        const safeTime = timeSelect.value || "07:00";
        const enabled = Boolean(state.qtReminder && state.qtReminder.enabled);
        state.qtReminder = { enabled, time: safeTime };
        saveQtReminder(state.qtReminder);
        renderOverviewCards();
        if (state.currentUser) await updateReminderTimeInDb(state.currentUser.id, { reminderTime: safeTime, isEnabled: enabled });
        showToast(`알림 시간을 ${formatKoreanTimeOption(safeTime)}으로 변경했습니다.`);
      });
    }

    const installBtn = document.getElementById("openInstallGuideFromProfileBtn");
    if (installBtn && typeof onOpenInstallGuide === "function") {
      installBtn.addEventListener("click", onOpenInstallGuide);
    }
  }

  function renderNotesTab() {
    renderOverviewCards();
    applyVisibility();
    if (activeSection === "calendar") renderCalendarView();
    else if (activeSection === "notices") renderNoticesView();
    else if (activeSection === "album" && albumModule) albumModule.render();
    else if (activeSection === "profile") renderProfileView();
  }

  // Event bindings
  menuCards.forEach((card) => {
    card.addEventListener("click", () => setActiveSection(card.dataset.noteSection));
  });
  backBtns.forEach((btn) => {
    btn.addEventListener("click", () => setActiveSection("menu"));
  });

  if (notesViewCalBtn) {
    notesViewCalBtn.addEventListener("click", () => {
      notesViewMode = "calendar";
      renderCalendarView();
    });
  }
  if (notesViewListBtn) {
    notesViewListBtn.addEventListener("click", () => {
      notesViewMode = "list";
      renderCalendarView();
    });
  }
  if (prevMonthBtn) {
    prevMonthBtn.addEventListener("click", async () => {
      if (state.calendarMonthIndex > 0) {
        state.calendarMonthIndex -= 1;
        const ym = getCurrentYm();
        state.selectedCalendarDate = `${ym}-01`;
        monthCheckins = state.currentUser && state.member ? await fetchMonthQtCheckins(ym) : [];
        selectedDateSharedPosts = state.currentUser && state.member ? await fetchSharedQtPostsByDate(state.selectedCalendarDate) : [];
        renderOverviewCards();
        renderCalendarView();
      }
    });
  }
  if (nextMonthBtn) {
    nextMonthBtn.addEventListener("click", async () => {
      const months = getAvailableMonths();
      if (state.calendarMonthIndex < months.length - 1) {
        state.calendarMonthIndex += 1;
        const ym = getCurrentYm();
        state.selectedCalendarDate = `${ym}-01`;
        monthCheckins = state.currentUser && state.member ? await fetchMonthQtCheckins(ym) : [];
        selectedDateSharedPosts = state.currentUser && state.member ? await fetchSharedQtPostsByDate(state.selectedCalendarDate) : [];
        renderOverviewCards();
        renderCalendarView();
      }
    });
  }

  // Notice modal bindings
  if (noticeCancelBtn) noticeCancelBtn.addEventListener("click", closeNoticeModal);
  if (noticeModal) {
    noticeModal.addEventListener("click", (e) => {
      if (e.target === noticeModal) closeNoticeModal();
    });
  }
  if (noticeSubmitBtn) {
    noticeSubmitBtn.addEventListener("click", async () => {
      const title = noticeTitleInput ? noticeTitleInput.value.trim() : "";
      const content = noticeContentInput ? noticeContentInput.value.trim() : "";
      const eventDate = (noticeDateInput && noticeDateInput.value) || null;
      const isPinned = Boolean(noticePinnedChk && noticePinnedChk.checked);
      if (!title || !content) {
        if (noticeError) {
          noticeError.textContent = "제목과 내용을 모두 입력해 주세요.";
          noticeError.hidden = false;
        }
        return;
      }
      noticeSubmitBtn.disabled = true;
      try {
        if (editingNoticeId) {
          await updateGroupNotice(editingNoticeId, { title, content, event_date: eventDate, is_pinned: isPinned });
          showToast("공지를 수정했습니다.");
        } else {
          await createGroupNotice({
            userId: state.currentUser.id,
            authorName: getUserDisplayName(state.currentUser, state.member),
            title, content, eventDate, isPinned
          });
          showToast("공지를 올렸습니다! 📢");
        }
        closeNoticeModal();
        notices = await fetchGroupNotices();
        renderNoticesView();
        renderOverviewCards();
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

  return { renderNotesTab, showNotesMenu, refreshHubData, renderOverviewCards, closeNoticeModal, isInDetailView };
}
