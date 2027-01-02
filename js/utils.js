export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getTodayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatKoreanDate(entry) {
  const parts = String(entry.date || "").split("-");
  if (parts.length !== 3) return String(entry.date || "");
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  return entry.day_of_week ? `${month}월 ${day}일 (${entry.day_of_week})` : `${month}월 ${day}일`;
}

export function formatShortDate(isoDate) {
  if (!isoDate) return "";
  const parts = String(isoDate).split("T")[0].split("-");
  if (parts.length !== 3) return String(isoDate);
  return `${Number(parts[1])}월 ${Number(parts[2])}일`;
}

export function formatRelativeTime(isoStr) {
  if (!isoStr) return "";
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec >= 0 && diffSec < 60) return "방금 전";
  if (diffSec >= 60 && diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`;
  if (diffSec >= 3600 && diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`;
  if (diffSec >= 86400 && diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}일 전`;
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${m}월 ${d}일 ${hh}:${mm}`;
}

export function getDdayLabel(isoDate) {
  if (!isoDate) return "";
  const parts = String(isoDate).split("-").map(Number);
  if (parts.length !== 3) return "";
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return "D-Day";
  if (diffDays > 0) return `D-${diffDays}`;
  return `D+${Math.abs(diffDays)}`;
}

const WEEKDAYS_KO_SHORT = ["일", "월", "화", "수", "목", "금", "토"];

export function formatKoreanEventDate(isoDate) {
  if (!isoDate) return "";
  const clean = String(isoDate).split("T")[0];
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return "";
  const [y, m, d] = parts;
  const target = new Date(y, m - 1, d);
  const wd = WEEKDAYS_KO_SHORT[target.getDay()] || "";
  return `${y}. ${m}. ${d}${wd ? ` (${wd})` : ""}`;
}

export function getEventCountdown(isoDate) {
  if (!isoDate) return null;
  const clean = String(isoDate).split("T")[0];
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [y, m, d] = parts;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  const ddayLabel =
    diffDays === 0 ? "D-DAY" : diffDays > 0 ? `D-${diffDays}` : `D+${Math.abs(diffDays)}`;
  return {
    ddayLabel,
    fullDate: formatKoreanEventDate(clean),
    shortMd: `${m}/${d}`,
    isSoon: diffDays >= 0 && diffDays <= 7,
    isPast: diffDays < 0
  };
}

export function getUpcomingBirthdays(members = [], aheadDays = 7) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const curYear = today.getFullYear();
  const results = [];

  (members || []).forEach((m) => {
    const bm = Number(m && m.birthday_month);
    const bd = Number(m && m.birthday_day);
    if (!bm || !bd || bm < 1 || bm > 12 || bd < 1 || bd > 31) return;

    // Check current year, previous year (for Jan 1 viewing Dec 31), and next year (for Dec 28 viewing Jan 2)
    let bestDiff = 9999;
    for (const yr of [curYear - 1, curYear, curYear + 1]) {
      const candidate = new Date(yr, bm - 1, bd);
      const diff = Math.round((candidate.getTime() - today.getTime()) / 86400000);
      if (Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
      }
    }

    if (bestDiff >= -1 && bestDiff <= aheadDays) {
      results.push({
        userId: m.user_id,
        displayName: m.display_name || "형제",
        month: bm,
        day: bd,
        diffDays: bestDiff,
        isToday: bestDiff === 0,
        labelMd: `${bm}월 ${bd}일`
      });
    }
  });

  return results.sort((a, b) => a.diffDays - b.diffDays);
}

export function getInitials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "형";
  if (/^[a-zA-Z0-9\s]+$/.test(clean)) {
    return clean.slice(0, 2).toUpperCase();
  }
  return clean.slice(0, 1);
}

export function calcStreakDays(qtRecords) {
  const today = new Date();
  const toIso = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  let cursor = new Date(today);
  const todayRec = qtRecords[toIso(cursor)];
  if (!todayRec || !todayRec.completed) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (true) {
    const iso = toIso(cursor);
    const rec = qtRecords[iso];
    if (rec && rec.completed) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

const BIBLE_BOOK_CODES = {
  창세기: "gen", 창: "gen",
  출애굽기: "exo", 출: "exo",
  레위기: "lev", 레: "lev",
  민수기: "num", 민: "num",
  신명기: "deu", 신: "deu",
  여호수아: "jos", 수: "jos",
  사사기: "jdg", 삿: "jdg",
  룻기: "rut", 룻: "rut",
  사무엘상: "1sa", 삼상: "1sa",
  사무엘하: "2sa", 삼하: "2sa",
  열왕기상: "1ki", 왕상: "1ki",
  열왕기하: "2ki", 왕하: "2ki",
  역대상: "1ch", 대상: "1ch",
  역대하: "2ch", 대하: "2ch",
  에스라: "ezr", 스: "ezr",
  느헤미야: "neh", 느: "neh",
  에스더: "est", 에: "est",
  욥기: "job", 욥: "job",
  시편: "psa", 시: "psa",
  잠언: "pro", 잠: "pro",
  전도서: "ecc", 전: "ecc",
  아가: "sng", 아: "sng",
  이사야: "isa", 사: "isa",
  예레미야: "jer", 렘: "jer",
  예레미야애가: "lam", 애: "lam",
  에스겔: "ezk", 겔: "ezk",
  다니엘: "dan", 단: "dan",
  호세아: "hos", 호: "hos",
  요엘: "jol", 욜: "jol",
  아모스: "amo", 암: "amo",
  오바댜: "oba", 옵: "oba",
  요나: "jnh", 욘: "jnh",
  미가: "mic", 미: "mic",
  나훔: "nam", 나: "nam",
  하박국: "hab", 합: "hab",
  스바냐: "zep", 습: "zep",
  학개: "hag", 학: "hag",
  스가랴: "zec", 슥: "zec",
  말라기: "mal", 말: "mal",
  마태복음: "mat", 마: "mat",
  마가복음: "mrk", 막: "mrk",
  누가복음: "luk", 눅: "luk",
  요한복음: "jhn", 요: "jhn",
  사도행전: "act", 행: "act",
  로마서: "rom", 롬: "rom",
  고린도전서: "1co", 고전: "1co",
  고린도후서: "2co", 고후: "2co",
  갈라디아서: "gal", 갈: "gal",
  에베소서: "eph", 엡: "eph",
  빌립보서: "php", 빌: "php",
  골로새서: "col", 골: "col",
  데살로니가전서: "1th", 살전: "1th",
  데살로니가후서: "2th", 살후: "2th",
  디모데전서: "1ti", 딤전: "1ti",
  디모데후서: "2ti", 딤후: "2ti",
  디도서: "tit", 딛: "tit",
  빌레몬서: "phm", 몬: "phm",
  히브리서: "heb", 히: "heb",
  야고보서: "jas", 약: "jas",
  베드로전서: "1pe", 벧전: "1pe",
  베드로후서: "2pe", 벧후: "2pe",
  요한1서: "1jn", 요한일서: "1jn", 요일: "1jn",
  요한2서: "2jn", 요한이서: "2jn", 요이: "2jn",
  요한3서: "3jn", 요한삼서: "3jn", 요삼: "3jn",
  유다서: "jud", 유: "jud",
  요한계시록: "rev", 계시록: "rev", 계: "rev"
};

export function getBskoreaPassageUrl(passageRef) {
  const base = "https://www.bskorea.or.kr/bible/korbibReadpage.php?version=GAE";
  const m = String(passageRef || "").trim().match(/^([가-힣0-9]+)\s*(\d+)/);
  if (!m) return base;
  const code = BIBLE_BOOK_CODES[m[1]];
  const chap = parseInt(m[2], 10);
  if (!code || !chap) return base;
  return `${base}&book=${encodeURIComponent(code)}&chap=${encodeURIComponent(chap)}`;
}

export function parseSafeWebUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || /\s/.test(s)) return null;
  let candidate = s;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:[/?#].*)?$/.test(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname || !u.hostname.includes(".")) return null;
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    const rawLabel = `${host}${u.pathname === "/" ? "" : u.pathname}${u.search || ""}`;
    const label = rawLabel.length > 60 ? `${rawLabel.slice(0, 57)}...` : rawLabel;
    return { url: u.href, host, label };
  } catch {
    return null;
  }
}

export function extractYoutubeVideoId(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : "";
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live")) {
        const id = parts[1];
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : "";
      }
    }
  } catch {
    return "";
  }
  return "";
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

export function formatNamesSummary(names, verbText) {
  const list = [...new Set((names || []).map((n) => String(n || "").trim()).filter(Boolean))];
  if (!list.length) return "";
  if (list.length === 1) return `${list[0]}님이 ${verbText}`;
  if (list.length === 2) return `${list[0]}, ${list[1]}님이 ${verbText}`;
  if (list.length === 3) return `${list[0]}, ${list[1]}, ${list[2]}님이 ${verbText}`;
  return `${list[0]}, ${list[1]} 외 ${list.length - 2}명이 ${verbText}`;
}

let toastTimer = null;
export function showToast(message) {
  const el = document.getElementById("appToast");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  el.classList.add("is-visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("is-visible");
    setTimeout(() => {
      if (!el.classList.contains("is-visible")) {
        el.hidden = true;
      }
    }, 200);
  }, 2400);
}

export function formatAudioTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

let pendingConfirmResolve = null;
let confirmBound = false;

function finishConfirm(result) {
  const modal = document.getElementById("appConfirmModal");
  if (modal) modal.hidden = true;
  const resolve = pendingConfirmResolve;
  pendingConfirmResolve = null;
  if (typeof resolve === "function") resolve(Boolean(result));
}

export function isConfirmDialogOpen() {
  const modal = document.getElementById("appConfirmModal");
  return Boolean(modal && !modal.hidden);
}

export function cancelConfirmDialog() {
  if (!isConfirmDialogOpen()) return false;
  finishConfirm(false);
  return true;
}

export function showConfirmDialog({
  title = "삭제할까요?",
  message = "",
  confirmText = "삭제하기",
  cancelText = "취소",
  danger = true
} = {}) {
  const modal = document.getElementById("appConfirmModal");
  const titleEl = document.getElementById("appConfirmTitle");
  const msgEl = document.getElementById("appConfirmMessage");
  const okBtn = document.getElementById("appConfirmOkBtn");
  const cancelBtn = document.getElementById("appConfirmCancelBtn");

  if (!modal || !okBtn || !cancelBtn) {
    return Promise.resolve(window.confirm(message || title));
  }

  if (!confirmBound) {
    confirmBound = true;
    okBtn.addEventListener("click", () => finishConfirm(true));
    cancelBtn.addEventListener("click", () => finishConfirm(false));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) finishConfirm(false);
    });
  }

  if (pendingConfirmResolve) {
    finishConfirm(false);
  }

  if (titleEl) titleEl.textContent = title;
  if (msgEl) {
    msgEl.textContent = message;
    msgEl.hidden = !message;
  }
  okBtn.textContent = confirmText;
  okBtn.classList.toggle("is-danger-confirm", Boolean(danger));
  cancelBtn.textContent = cancelText;
  modal.hidden = false;
  okBtn.focus();

  return new Promise((resolve) => {
    pendingConfirmResolve = resolve;
  });
}

export async function copyTextToClipboard(text) {
  const value = String(text || "");
  if (!value) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
}
