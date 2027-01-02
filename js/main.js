import { getTodayLocalIso, showToast, cancelConfirmDialog } from "./utils.js?v=23";
import { STORAGE_KEYS, readStorage, writeStorage } from "./storage.js?v=23";
import { createHomeModule } from "./home.js?v=23";
import { createSermonModule } from "./sermon.js?v=23";
import { createGraceModule } from "./grace.js?v=23";
import { createPrayerModule } from "./prayer.js?v=23";
import { createAlbumModule, createLightboxController } from "./album.js?v=23";
import { createPollsModule } from "./polls.js?v=23";
import { createNotesModule } from "./notes.js?v=23";
import { createAuthModule } from "./auth.js?v=23";
import { createAudioPlayer } from "./audioPlayer.js?v=23";
import { fetchAllMembers } from "./supabaseSync.js?v=23";

const VALID_THEMES = ["light", "dark"];
const VALID_FONT_SIZES = ["sm", "md", "ml", "lg", "xl"];
const FONT_SIZE_LABELS = {
  sm: "?묎쾶",
  md: "蹂댄넻",
  ml: "?쎄컙 ?ш쾶",
  lg: "?ш쾶",
  xl: "?꾩＜ ?ш쾶"
};
const VALID_TABS = ["home", "sermon", "grace", "prayer", "notes"];

const htmlEl = document.documentElement;
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const brandHomeBtn = document.getElementById("brandHomeBtn");
const fontDecBtn = document.getElementById("fontDecBtn");
const fontIncBtn = document.getElementById("fontIncBtn");
const fontSizeLabel = document.getElementById("fontSizeLabel");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const navTabs = document.querySelectorAll(".nav-tab");
const tabPanels = document.querySelectorAll(".tab-panel");
const authOverlayEl = document.getElementById("authScreenOverlay");

const state = {
  authReady: false,
  currentUser: null,
  member: null,
  members: [],
  sermonCatalog: { werye: [], bundang: [], custom: [], allByVideoId: new Map() }
};

let currentTab = "home";
let tabHistory = ["home"];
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
  onAlbumSummaryChanged: () => {
    notesModule.renderOverviewCards();
    homeModule.refresh({ force: true });
  },
  onModalOpened: () => pushNavEntry("modal")
});

const pollsModule = createPollsModule(state, {
  onPollChanged: () => {
    notesModule.renderOverviewCards();
    homeModule.refresh({ force: true });
  },
  onModalOpened: () => pushNavEntry("modal")
});

const audioPlayer = createAudioPlayer({
  onStateChange: () => {
    homeModule.render();
    sermonModule.render();
  }
});

const sermonModule = createSermonModule(state, {
  onShareGraceFromSermon: (sermonContext) => {
    graceModule.openWriteModal({ sermonContext });
  },
  onGoGraceTab: () => {
    applyTab("grace");
    window.scrollTo({ top: 0, behavior: "smooth" });
  },
  onSermonChanged: () => {
    homeModule.refresh({ force: true });
  },
  onPlaySermonAudio: (track) => audioPlayer.toggleSermon(track),
  getAudioState: () => audioPlayer.getState(),
  onModalOpened: () => pushNavEntry("modal")
});

const homeModule = createHomeModule(state, {
  onGoTab: (tabName) => {
    applyTab(tabName);
    window.scrollTo({ top: 0, behavior: "smooth" });
  },
  onOpenSermon: (videoId, churchKey) => {
    applyTab("sermon");
    sermonModule.openVideo(videoId, churchKey);
  },
  onEnsureSermonCatalog: (opts) => sermonModule.loadCatalog(opts),
  onPlaySermonAudio: (track) => audioPlayer.toggleSermon(track),
  getAudioState: () => audioPlayer.getState(),
  onOpenNotesSection: (section) => {
    applyTab("notes");
    notesModule.openSection(section);
    window.scrollTo({ top: 0, behavior: "smooth" });
  },
  onOpenLightbox: (opts) => lightbox.open(opts),
  onPrayerToggled: () => prayerModule.refresh(),
  onRsvpChanged: () => notesModule.refreshHubData(),
  onAlbumChanged: () => notesModule.refreshHubData(),
  onStartGraceWrite: (opts) => {
    if (!opts || (!opts.sermonContext && !opts.prefillText)) {
      applyTab("grace");
    }
    graceModule.openWriteModal(opts);
  },
  onStartPrayerWrite: () => {
    applyTab("prayer");
    prayerModule.openWriteModal();
  }
});

const graceModule = createGraceModule(state, {
  onOpenLightbox: (opts) => lightbox.open(opts),
  onOpenSermonVideo: (videoId) => {
    applyTab("sermon");
    sermonModule.openVideo(videoId);
  },
  onGraceChanged: () => {
    sermonModule.refresh();
    notesModule.renderOverviewCards();
    homeModule.refresh({ force: true });
  },
  onModalOpened: () => pushNavEntry("modal")
});

const prayerModule = createPrayerModule(state, {
  onNavigateForward: (kind) => pushNavEntry(kind || "detail"),
  onPrayerChanged: () => homeModule.refresh({ force: true })
});

const notesModule = createNotesModule(state, {
  albumModule,
  pollsModule,
  onSignOut: () => authModule.signOut(),
  onOpenInstallGuide: () => openInstallGuideModal(),
  onNoticeChanged: () => homeModule.refresh({ force: true }),
  onMemberNameUpdated: () => {
    graceModule.refresh();
    prayerModule.refresh();
    sermonModule.refresh();
    homeModule.refresh({ force: true });
  },
  onNavigateForward: (kind) => pushNavEntry(kind || "detail")
});

function applyTheme(theme) {
  const safeTheme = VALID_THEMES.includes(theme) ? theme : "light";
  htmlEl.setAttribute("data-theme", safeTheme);
  const isDark = safeTheme === "dark";
  if (themeToggleBtn) {
    themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    themeToggleBtn.setAttribute("aria-label", isDark ? "?쇱씠??紐⑤뱶濡??꾪솚" : "?ㅽ겕 紐⑤뱶濡??꾪솚");
  }
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", isDark ? "#131720" : "#F8F6F1");
  }
  writeStorage(STORAGE_KEYS.theme, safeTheme);
}

function applyFontSize(size) {
  const safeSize = VALID_FONT_SIZES.includes(size) ? size : "md";
  const idx = VALID_FONT_SIZES.indexOf(safeSize);
  htmlEl.setAttribute("data-font-size", safeSize);
  if (fontSizeLabel) fontSizeLabel.textContent = FONT_SIZE_LABELS[safeSize] || "蹂댄넻";
  if (fontDecBtn) fontDecBtn.disabled = idx <= 0;
  if (fontIncBtn) fontIncBtn.disabled = idx >= VALID_FONT_SIZES.length - 1;
  writeStorage(STORAGE_KEYS.fontSize, safeSize);
}

let installBannerEligible = false;
function syncInstallBannerVisibility() {
  const banner = document.getElementById("installGuideBanner");
  if (!banner) return;
  banner.hidden = !(installBannerEligible && currentTab === "home");
}

function applyTab(tabName, { pushHistory = true } = {}) {
  const safeTab = VALID_TABS.includes(tabName) ? tabName : "home";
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

  if (safeTab === "home") homeModule.refresh();
  else if (safeTab === "sermon") sermonModule.loadCatalog();
  else if (safeTab === "grace") graceModule.refresh();
  else if (safeTab === "prayer") prayerModule.refresh();
  else if (safeTab === "notes") notesModule.refreshHubData();
}

if (brandHomeBtn) {
  brandHomeBtn.addEventListener("click", () => {
    applyTab("home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

if (fontDecBtn) {
  fontDecBtn.addEventListener("click", () => {
    const idx = VALID_FONT_SIZES.indexOf(htmlEl.getAttribute("data-font-size") || "md");
    if (idx > 0) applyFontSize(VALID_FONT_SIZES[idx - 1]);
  });
}

if (fontIncBtn) {
  fontIncBtn.addEventListener("click", () => {
    const idx = VALID_FONT_SIZES.indexOf(htmlEl.getAttribute("data-font-size") || "md");
    if (idx < VALID_FONT_SIZES.length - 1) applyFontSize(VALID_FONT_SIZES[idx + 1]);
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

// ?먯젙 寃쎄낵 ???앹씪쨌D-Day쨌???먮룞 媛깆떊
let lastKnownTodayIso = getTodayLocalIso();
function refreshIfDateChanged() {
  const nowIso = getTodayLocalIso();
  if (nowIso !== lastKnownTodayIso) {
    lastKnownTodayIso = nowIso;
    notesModule.renderNotesTab();
    homeModule.refresh({ force: true });
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshIfDateChanged();
});
window.addEventListener("focus", refreshIfDateChanged);

// ???붾㈃ 異붽? ?덈궡 諛곕꼫 & OS蹂?諛⑸쾿 ?덈궡 紐⑤떖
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

// ?????ㅻ줈 媛湲??쒖뼱: ?뺤씤 紐⑤떖 ??紐⑤떖 ???섏쐞 ?붾㈃ ???댁쟾 ????泥??붾㈃(2珥????ъ엯????醫낅즺)
function closeTopOpenModal() {
  if (cancelConfirmDialog()) return true;
  const lb = document.getElementById("mediaLightboxModal");
  if (lb && !lb.hidden) { lightbox.close(); return true; }
  if (installGuideModal && !installGuideModal.hidden) { closeInstallGuideModal(); return true; }
  const sm = document.getElementById("sermonAddModal");
  if (sm && !sm.hidden) { sermonModule.closeAddModal(); return true; }
  const gw = document.getElementById("graceWriteModal");
  if (gw && !gw.hidden) { graceModule.closeWriteModal(); return true; }
  if (prayerModule.closeAllModals()) return true;
  const nw = document.getElementById("noticeWriteModal");
  if (nw && !nw.hidden) { notesModule.closeNoticeModal(); return true; }
  const pm = document.getElementById("pollWriteModal");
  if (pm && !pm.hidden) { pollsModule.closeCreateModal(); return true; }
  const aw = document.getElementById("albumUploadModal");
  if (aw && !aw.hidden) { albumModule.closeUploadModal(); return true; }
  return false;
}

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (authOverlayEl && !authOverlayEl.hidden) return;
  if (closeTopOpenModal()) e.preventDefault();
});

window.addEventListener("popstate", () => {
  if (authOverlayEl && !authOverlayEl.hidden) {
    return;
  }

  if (closeTopOpenModal()) {
    return;
  }

  if (currentTab === "prayer" && prayerModule.isInDetailView()) {
    prayerModule.showMainView();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  if (currentTab === "notes" && notesModule.isInDetailView()) {
    notesModule.showNotesMenu();
    return;
  }

  if (tabHistory.length > 1) {
    tabHistory.pop();
    const prevTab = tabHistory[tabHistory.length - 1] || "home";
    applyTab(prevTab, { pushHistory: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  if (currentTab !== "home") {
    tabHistory = ["home"];
    applyTab("home", { pushHistory: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
    ensureHistoryGuard();
    return;
  }

  const now = Date.now();
  if (now - lastRootBackAt < 2000) {
    return;
  }
  lastRootBackAt = now;
  showToast("??踰????꾨Ⅴ硫??깆씠 醫낅즺?⑸땲??);
  ensureHistoryGuard();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const authModule = createAuthModule(state, {
  async onSignedIn(user, member) {
    state.member = member;
    const members = await fetchAllMembers();
    state.members = Array.isArray(members) ? members : [];
    await Promise.all([
      sermonModule.loadCatalog({ force: true }),
      notesModule.refreshHubData()
    ]);
    await homeModule.refresh({ force: true });
    if (currentTab === "grace") graceModule.refresh();
    else if (currentTab === "prayer") prayerModule.refresh();
  },
  onSignedOut() {
    audioPlayer.close();
    state.members = [];
    tabHistory = ["home"];
    applyTab("home", { pushHistory: false });
    notesModule.showNotesMenu();
    homeModule.render();
    sermonModule.render();
    graceModule.render();
    prayerModule.render();
    notesModule.renderNotesTab();
  }
});

// 珥덇린 ?ㅼ젙 蹂듭썝 諛??곗씠??濡쒕뱶 (??긽 '???쇰줈 ?쒖옉)
tabHistory = ["home"];
initBackNavigationGuard();
applyTheme(readStorage(STORAGE_KEYS.theme, "light"));
applyFontSize(readStorage(STORAGE_KEYS.fontSize, "md"));
applyTab("home", { pushHistory: false });
sermonModule.loadCatalog().then(() => {
  homeModule.render();
});
authModule.initAuth();
