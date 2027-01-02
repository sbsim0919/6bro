import { showToast } from "./utils.js?v=23";

export const STORAGE_KEYS = {
  theme: "sixbro_theme",
  fontSize: "sixbro_font_size",
  activeTab: "sixbro_active_tab",
  records: "sixbro_records_v1",
  hideInstallBanner: "sixbro_hide_install_banner",
  qtReminder: "sixbro_qt_reminder_v1",
  cachedMember: "sixbro_cached_member_v1"
};

let warnedStorageError = false;

export function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value !== null ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    if (!warnedStorageError) {
      warnedStorageError = true;
      showToast("釉뚮씪?곗? ???怨듦컙??遺議깊븯嫄곕굹 ?쒗븳?섏뼱 湲곕줉????λ릺吏 ?딆쓣 ???덉뒿?덈떎.");
    }
    return false;
  }
}

export function loadAllRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.records);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function persistRecords(records) {
  return writeStorage(STORAGE_KEYS.records, JSON.stringify(records));
}

export function getRecord(records, dateStr) {
  const base = records[dateStr] || {};
  return {
    copyText: typeof base.copyText === "string" ? base.copyText : "",
    copyDone: Boolean(base.copyDone),
    blanks: Array.isArray(base.blanks) ? base.blanks : [],
    noteText: typeof base.noteText === "string" ? base.noteText : "",
    sermonNoteText: typeof base.sermonNoteText === "string" ? base.sermonNoteText : "",
    completed: Boolean(base.completed),
    updatedAt: base.updatedAt || null
  };
}

export function updateRecord(records, dateStr, patch) {
  const next = {
    ...getRecord(records, dateStr),
    ...patch,
    updatedAt: new Date().toISOString()
  };
  records[dateStr] = next;
  persistRecords(records);
  return next;
}

export function hasAnyRecordActivity(rec) {
  if (!rec) return false;
  if (rec.completed || rec.copyDone) return true;
  if (typeof rec.copyText === "string" && rec.copyText.trim()) return true;
  if (typeof rec.noteText === "string" && rec.noteText.trim()) return true;
  if (typeof rec.sermonNoteText === "string" && rec.sermonNoteText.trim()) return true;
  if (Array.isArray(rec.blanks) && rec.blanks.some((b) => String(b || "").trim())) return true;
  return false;
}

export function loadQtReminder() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.qtReminder);
    if (!raw) return { enabled: false, time: "07:00" };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed && parsed.enabled),
      time: parsed && typeof parsed.time === "string" && /^\d{2}:\d{2}$/.test(parsed.time)
        ? parsed.time
        : "07:00"
    };
  } catch {
    return { enabled: false, time: "07:00" };
  }
}

export function saveQtReminder(reminder) {
  const safe = {
    enabled: Boolean(reminder && reminder.enabled),
    time: reminder && typeof reminder.time === "string" && /^\d{2}:\d{2}$/.test(reminder.time)
      ? reminder.time
      : "07:00"
  };
  return writeStorage(STORAGE_KEYS.qtReminder, JSON.stringify(safe));
}

export function loadCachedMember(expectedUserId = "") {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.cachedMember);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.user_id) return null;
    if (expectedUserId && parsed.user_id !== expectedUserId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedMember(member) {
  try {
    if (!member) {
      localStorage.removeItem(STORAGE_KEYS.cachedMember);
      return true;
    }
    return writeStorage(STORAGE_KEYS.cachedMember, JSON.stringify(member));
  } catch {
    return false;
  }
}
