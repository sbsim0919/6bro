import { getTodayLocalIso, getInitials, showToast } from "./utils.js?v=12";
import {
  STORAGE_KEYS,
  readStorage,
  writeStorage,
  loadAllRecords,
  loadQtReminder,
  saveQtReminder
} from "./storage.js?v=12";
import { createQtModule } from "./qt.js?v=12";
import { createGraceModule } from "./grace.js?v=12";
import { createPrayerModule } from "./prayer.js?v=12";
import { createAlbumModule, createLightboxController } from "./album.js?v=12";
import { createNotesModule } from "./notes.js?v=12";
import { createAuthModule } from "./auth.js?v=12";
import {
  getUserDisplayName,
  fetchUserQtRecords,
  fetchSharedQtDates,
  fetchAllMembers,
  fetchUserReminderSetting
} from "./supabaseSync.js?v=12";

const VALID_THEMES = ["light", "dark"];
const VALID_FONT_SIZES = ["sm", "md", "ml", "lg", "xl"];
const VALID_TABS = ["qt", "grace", "prayer", "notes"];

const htmlEl = document.documentElement;
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const brandHomeBtn = document.getElementById("brandHomeBtn");
const fontPopoverBtn = document.getElementById("fontPopoverBtn");
const fontPopoverMenu = document.getElementById("fontPopoverMenu");
const fontChoiceBtns = document.querySelectorAll(".font-choice-btn[data-font-choice]");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const topProfileBtn = document.getElementById("topProfileBtn");
const topProfileInitial = document.getElementById("topProfileInitial");
const navTabs = document.querySelectorAll(".nav-tab");
const tabPanels = document.querySelectorAll(".tab-panel");
const authOverlayEl = document.getElementById("authScreenOverlay");

const state = {
  authReady: false,
  currentUser: null,
  member: null,
  members: [],
  sharedQtDates: new Set(),
  qtEntries: [],
  currentDateIndex: 0,
  qtRecords: loadAllRecords(),
  calendarMonthIndex: 1,
  selectedCalendarDate: getTodayLocalIso(),
  qtReminder: loadQtReminder()
};

let currentTab = "qt";
let tabHistory = ["qt"];
let lastRootBackAt = 0;

function pushNavEntry(kind = "nav") {
  try {
    history.pushState({ sixbro: true, guard: "step", kind, t: Date.now() }, "");
  } catch {
    // ignore history API restriction
  }
}

function ensureHistoryGuard() {
  try {
    if (!history.state || history.state.guard !== "active") {
      history.pushState({ sixbro: true, guard: "active" }, "");
    }
  } catch {
    // ignore history API restriction
  }
}

function initBackNavigationGuard() {
  try {
    history.replaceState({ sixbro: true, guard: "base" }, "");
    history.pushState({ sixbro: true, guard: "active" }, "");
  } catch {
    // ignore
  }
}

const lightbox = createLightboxController(state, {
  onOpened: () => pushNavEntry("modal")
});

const albumModule = createAlbumModule(state, {
  onOpenLightbox: (opts) => lightbox.open(opts),
  onAlbumSummaryChanged: () => notesModule.renderOverviewCards(),
  onModalOpened: () => pushNavEntry("modal")
});

const graceModule = createGraceModule(state, {
  onOpenLightbox: (opts) => lightbox.open(opts),
  onGraceChanged: () => {
    qtModule.renderCurrentQt();
    notesModule.renderOverviewCards();
  },
  onModalOpened: () => pushNavEntry("modal")
});

const prayerModule = createPrayerModule(state, {
  onNavigateForward: (kind) => pushNavEntry(kind || "detail")
});

const qtModule = createQtModule(state, {
  onQtUpdated: () => {
    notesModule.refreshHubData();
  }
});

const notesModule = createNotesModule(
  state,
  (dateStr) => {
    qtModule.openDate(dateStr);
    applyTab("qt");
  },
  () => {
    qtModule.renderCurrentQt();
  },
  {
    albumModule,
    onSignOut: () => authModule.signOut(),
    onOpenInstallGuide: () => openInstallGuideModal(),
    onMemberNameUpdated: () => {
      updateTopProfileAvatar();
      graceModule.refresh();
      prayerModule.refresh();
    },
    onNavigateForward: (kind) => pushNavEntry(kind || "detail")
  }
);

function applyTheme(theme) {
  const safeTheme = VALID_THEMES.includes(theme) ? theme : "light";
  htmlEl.setAttribute("data-theme", safeTheme);
  const isDark = safeTheme === "dark";
  if (themeToggleBtn) {
    themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    themeToggleBtn.setAttribute("aria-label", isDark ? "라이트 모드로 전환" : "다크 모드로 전환");
  }
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", isDark ? "#131720" : "#F8F6F1");
  }
  writeStorage(STORAGE_KEYS.theme, safeTheme);
}

function setFontPopoverOpen(isOpen) {
  if (!fontPopoverMenu || !fontPopoverBtn) return;
  fontPopoverMenu.hidden = !isOpen;
  fontPopoverBtn.classList.toggle("is-open", isOpen);
  fontPopoverBtn.setAttribute("aria-expanded", String(isOpen));
}

function updateTopProfileAvatar() {
  if (!topProfileBtn || !topProfileInitial) return;
  if (state.currentUser && state.member) {
    const name = getUserDisplayName(state.currentUser, state.member);
    topProfileInitial.textContent = getInitials(name);
    topProfileBtn.style.background = state.member.avatar_color || "#1B2A4A";
    topProfileBtn.hidden = false;
  } else {
    topProfileBtn.hidden = true;
  }
}

function applyFontSize(size) {
  const safeSize = VALID_FONT_SIZES.includes(size) ? size : "md";
  htmlEl.setAttribute("data-font-size", safeSize);
  fontChoiceBtns.forEach((btn) => {
    const isSelected = btn.dataset.fontChoice === safeSize;
    btn.classList.toggle("is-active", isSelected);
    btn.setAttribute("aria-pressed", String(isSelected));
  });
  writeStorage(STORAGE_KEYS.fontSize, safeSize);
}

let installBannerEligible = false;
function syncInstallBannerVisibility() {
  const banner = document.getElementById("installGuideBanner");
  if (!banner) return;
  banner.hidden = !(installBannerEligible && currentTab === "qt");
}

function applyTab(tabName, { pushHistory = true } = {}) {
  const safeTab = VALID_TABS.includes(tabName) ? tabName : "qt";
  setFontPopoverOpen(false);
  if (pushHistory && currentTab !== safeTab) {
    if (tabHistory[tabHistory.length - 1] !== safeTab) {
      tabHistory.push(safeTab);
      if (tabHistory.length > 20) tabHistory.shift();
      pushNavEntry("tab");
    }
  }
  currentTab = safeTab;

  navTabs.forEach((tab) => {
    const isSelected = tab.dataset.tab === safeTab;
    tab.classList.toggle("is-active", isSelected);
    tab.setAttribute("aria-selected", String(isSelected));
  });
  tabPanels.forEach((panel) => {
    const isSelected = panel.id === `panel-${safeTab}`;
    panel.classList.toggle("is-active", isSelected);
    panel.hidden = !isSelected;
  });
  writeStorage(STORAGE_KEYS.activeTab, safeTab);
  syncInstallBannerVisibility();

  if (safeTab === "grace") graceModule.refresh();
  else if (safeTab === "prayer") prayerModule.refresh();
  else if (safeTab === "notes") notesModule.refreshHubData();
}

if (brandHomeBtn) {
  brandHomeBtn.addEventListener("click", () => {
    applyTab("qt");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

if (fontPopoverBtn) {
  fontPopoverBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setFontPopoverOpen(fontPopoverMenu ? fontPopoverMenu.hidden : false);
  });
}

fontChoiceBtns.forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    applyFontSize(btn.dataset.fontChoice);
    setFontPopoverOpen(false);
  });
});

document.addEventListener("click", (e) => {
  if (!fontPopoverMenu || fontPopoverMenu.hidden) return;
  if (
    fontPopoverMenu.contains(e.target) ||
    (fontPopoverBtn && fontPopoverBtn.contains(e.target))
  ) {
    return;
  }
  setFontPopoverOpen(false);
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && fontPopoverMenu && !fontPopoverMenu.hidden) {
    setFontPopoverOpen(false);
  }
});

if (topProfileBtn) {
  topProfileBtn.addEventListener("click", () => {
    applyTab("notes");
    notesModule.openSection("profile");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

if (themeToggleBtn) {
  themeToggleBtn.addEventListener("click", () => {
    applyTheme(htmlEl.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });
}

navTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    const targetTab = tab.dataset.tab;
    applyTab(targetTab);
    if (targetTab === "notes") notesModule.showNotesMenu();
    else if (targetTab === "prayer") prayerModule.showMainView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});

// 자정 경과 시 오늘 날짜 자동 갱신
let lastKnownTodayIso = getTodayLocalIso();
function refreshIfDateChanged() {
  const nowIso = getTodayLocalIso();
  if (nowIso !== lastKnownTodayIso) {
    lastKnownTodayIso = nowIso;
    state.selectedCalendarDate = nowIso;
    qtModule.renderCurrentQt();
    notesModule.renderNotesTab();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshIfDateChanged();
});
window.addEventListener("focus", refreshIfDateChanged);

// 홈 화면 추가 안내 배너 & OS별 방법 안내 모달
const installGuideBanner = document.getElementById("installGuideBanner");
const installAppNowBtn = document.getElementById("installAppNowBtn");
const installGuideOpenBtn = document.getElementById("installGuideOpenBtn");
const installDismissOnceBtn = document.getElementById("installDismissOnceBtn");
const installDismissForeverBtn = document.getElementById("installDismissForeverBtn");
const installGuideModal = document.getElementById("installGuideModal");
const installOsAndroidBtn = document.getElementById("installOsAndroidBtn");
const installOsIosBtn = document.getElementById("installOsIosBtn");
const installOsAndroidPanel = document.getElementById("installOsAndroidPanel");
const installOsIosPanel = document.getElementById("installOsIosPanel");
const closeInstallGuideModalBtn = document.getElementById("closeInstallGuideModalBtn");
let deferredInstallPrompt = null;

function setInstallGuideOs(os) {
  const isIos = os === "ios";
  if (installOsAndroidBtn) {
    installOsAndroidBtn.classList.toggle("is-active", !isIos);
    installOsAndroidBtn.setAttribute("aria-selected", String(!isIos));
  }
  if (installOsIosBtn) {
    installOsIosBtn.classList.toggle("is-active", isIos);
    installOsIosBtn.setAttribute("aria-selected", String(isIos));
  }
  if (installOsAndroidPanel) installOsAndroidPanel.hidden = isIos;
  if (installOsIosPanel) installOsIosPanel.hidden = !isIos;
}

function openInstallGuideModal() {
  if (!installGuideModal) return;
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  const isIos =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  setInstallGuideOs(isIos ? "ios" : "android");
  installGuideModal.hidden = false;
  ensureHistoryGuard();
}

function closeInstallGuideModal() {
  if (installGuideModal) installGuideModal.hidden = true;
}

if (installGuideModal) {
  if (installGuideOpenBtn) installGuideOpenBtn.addEventListener("click", openInstallGuideModal);
  if (installOsAndroidBtn) installOsAndroidBtn.addEventListener("click", () => setInstallGuideOs("android"));
  if (installOsIosBtn) installOsIosBtn.addEventListener("click", () => setInstallGuideOs("ios"));
  if (closeInstallGuideModalBtn) closeInstallGuideModalBtn.addEventListener("click", closeInstallGuideModal);
  installGuideModal.addEventListener("click", (e) => { if (e.target === installGuideModal) closeInstallGuideModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !installGuideModal.hidden) closeInstallGuideModal();
  });
}

if (installGuideBanner) {
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const hideForever = readStorage(STORAGE_KEYS.hideInstallBanner, "0") === "1";
  installBannerEligible = !isStandalone && !hideForever;
  syncInstallBannerVisibility();

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installAppNowBtn && !hideForever) installAppNowBtn.hidden = false;
  });
  if (installAppNowBtn) {
    installAppNowBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installAppNowBtn.hidden = true;
      if (choice && choice.outcome === "accepted") {
        installBannerEligible = false;
        syncInstallBannerVisibility();
      }
    });
  }
  if (installDismissOnceBtn) {
    installDismissOnceBtn.addEventListener("click", () => {
      installBannerEligible = false;
      syncInstallBannerVisibility();
    });
  }
  if (installDismissForeverBtn) {
    installDismissForeverBtn.addEventListener("click", () => {
      writeStorage(STORAGE_KEYS.hideInstallBanner, "1");
      installBannerEligible = false;
      syncInstallBannerVisibility();
    });
  }
}

// 앱 내 뒤로 가기 제어: 모달 → 하위 화면 → 이전 탭 → 첫 화면(2초 내 재입력 시 종료)
function closeTopOpenModal() {
  const lb = document.getElementById("mediaLightboxModal");
  if (lb && !lb.hidden) { lightbox.close(); return true; }
  if (installGuideModal && !installGuideModal.hidden) { closeInstallGuideModal(); return true; }
  const gw = document.getElementById("graceWriteModal");
  if (gw && !gw.hidden) { graceModule.closeWriteModal(); return true; }
  if (prayerModule.closeAllModals()) return true;
  const nw = document.getElementById("noticeWriteModal");
  if (nw && !nw.hidden) { notesModule.closeNoticeModal(); return true; }
  const aw = document.getElementById("albumUploadModal");
  if (aw && !aw.hidden) { albumModule.closeUploadModal(); return true; }
  return false;
}

window.addEventListener("popstate", () => {
  if (authOverlayEl && !authOverlayEl.hidden) {
    return;
  }

  // 1) 열려 있는 모달 닫기 (push했던 실제 step 엔트리가 pop되었으므로 중복 push 불필요)
  if (closeTopOpenModal()) {
    return;
  }

  // 2) 기도 나눔 형제별 상세 → 형제 목록 복귀
  if (currentTab === "prayer" && prayerModule.isInDetailView()) {
    prayerModule.showMainView();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  // 3) 우리의 노트 하위 화면 → 4카드 허브 복귀
  if (currentTab === "notes" && notesModule.isInDetailView()) {
    notesModule.showNotesMenu();
    return;
  }

  // 4) 직전에 열었던 탭으로 복귀
  if (tabHistory.length > 1) {
    tabHistory.pop();
    const prevTab = tabHistory[tabHistory.length - 1] || "qt";
    applyTab(prevTab, { pushHistory: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  // 5) 홈(한구절 묵상)이 아니면 먼저 홈으로 이동
  if (currentTab !== "qt") {
    tabHistory = ["qt"];
    applyTab("qt", { pushHistory: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
    ensureHistoryGuard();
    return;
  }

  // 6) 최상단 홈 화면: 2초 내 한 번 더 누르면 종료
  const now = Date.now();
  if (now - lastRootBackAt < 2000) {
    return;
  }
  lastRootBackAt = now;
  showToast("한 번 더 누르면 앱이 종료됩니다");
  ensureHistoryGuard();
});

// PWA 서비스 워커 등록
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const authModule = createAuthModule(state, {
  async onSignedIn(user, member) {
    state.member = member;
    updateTopProfileAvatar();
    const [cloudQt, sharedDates, members, serverReminder] = await Promise.all([
      fetchUserQtRecords(user.id),
      fetchSharedQtDates(user.id),
      fetchAllMembers(),
      fetchUserReminderSetting(user.id)
    ]);
    if (cloudQt && !cloudQt.error) {
      state.qtRecords = cloudQt.qtRecords;
    }
    state.sharedQtDates = sharedDates instanceof Set ? sharedDates : new Set();
    state.members = Array.isArray(members) ? members : [];
    if (serverReminder) {
      state.qtReminder = serverReminder;
      saveQtReminder(serverReminder);
    }
    qtModule.renderCurrentQt();
    await notesModule.refreshHubData();
    if (currentTab === "grace") graceModule.refresh();
    else if (currentTab === "prayer") prayerModule.refresh();
  },
  onSignedOut() {
    state.qtRecords = loadAllRecords();
    state.sharedQtDates = new Set();
    state.members = [];
    updateTopProfileAvatar();
    tabHistory = ["qt"];
    applyTab("qt", { pushHistory: false });
    notesModule.showNotesMenu();
    qtModule.renderCurrentQt();
    graceModule.render();
    prayerModule.render();
    notesModule.renderNotesTab();
  }
});

// 초기 설정 복원 및 데이터 로드
const initialTab = readStorage(STORAGE_KEYS.activeTab, "qt");
const safeInitialTab = VALID_TABS.includes(initialTab) ? initialTab : "qt";
tabHistory = safeInitialTab === "qt" ? ["qt"] : ["qt", safeInitialTab];
initBackNavigationGuard();
applyTheme(readStorage(STORAGE_KEYS.theme, "light"));
applyFontSize(readStorage(STORAGE_KEYS.fontSize, "md"));
applyTab(safeInitialTab, { pushHistory: false });
qtModule.loadQtData(() => {
  notesModule.renderNotesTab();
});
authModule.initAuth();
