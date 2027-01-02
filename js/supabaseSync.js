import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabaseConfig.js?v=24";
import { showToast } from "./utils.js?v=24";

export const MEDIA_BUCKET = "sixbro-media";
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024; // 40MB

let supabaseClient = null;
let initPromise = null;
const qtSaveTimers = new Map();
const signedUrlCache = new Map(); // path -> { url, exp }
const SIGNED_URL_TTL_SEC = 3600;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;

export async function getSupabase() {
  if (supabaseClient) return supabaseClient;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const mod = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      supabaseClient = mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storage: window.localStorage
        }
      });
      return supabaseClient;
    } catch {
      initPromise = null;
      return null;
    }
  })();

  return initPromise;
}

export function getUserDisplayName(user, member) {
  if (member && member.display_name && String(member.display_name).trim()) {
    return String(member.display_name).trim();
  }
  if (!user) return "";
  const metaName = user.user_metadata && user.user_metadata.full_name;
  if (metaName && String(metaName).trim()) return String(metaName).trim();
  if (user.email) return user.email.split("@")[0];
  return "형제";
}

export function translateAuthError(error) {
  const raw = String((error && error.message) || "").trim();
  const msg = raw.toLowerCase();
  if (raw.includes("INVALID_INVITE_CODE")) {
    return "초대코드가 올바르지 않습니다. 26년 남자반 초대코드를 다시 확인해 주세요.";
  }
  if (msg.includes("invalid login credentials")) {
    return "이메일 또는 비밀번호가 올바르지 않습니다.";
  }
  if (msg.includes("user already registered")) {
    return "이미 가입된 이메일입니다. 로그인해 주세요.";
  }
  if (msg.includes("email not confirmed")) {
    return "이메일 인증이 필요합니다. 받은 편지함을 확인하거나 관리자에게 문의해 주세요.";
  }
  if (msg.includes("password should be at least")) {
    return "비밀번호는 6자 이상으로 입력해 주세요.";
  }
  if (
    msg.includes("invalid email") ||
    msg.includes("unable to validate email") ||
    (msg.includes("email address") && msg.includes("invalid"))
  ) {
    return "올바른 이메일 주소 형식으로 입력해 주세요. (실제 사용 가능한 이메일)";
  }
  if (
    msg.includes("for security purposes") ||
    msg.includes("rate limit") ||
    msg.includes("over_email_send_rate_limit")
  ) {
    return "보안을 위해 잠시 후(약 1분 뒤) 다시 시도해 주세요.";
  }
  if (msg.includes("signup is disabled")) {
    return "현재 회원가입이 일시 중지되어 있습니다. 관리자에게 문의해 주세요.";
  }
  if (msg.includes("failed to fetch") || msg.includes("network") || raw.includes("인터넷 연결")) {
    return "서버에 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.";
  }
  return raw || "요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.";
}

// ---------- Auth & Membership ----------

export async function verifyInviteCode(code) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb.rpc("verify_invite_code", {
    p_code: String(code || "").trim()
  });
  if (error) throw error;
  return Boolean(data);
}

export async function joinSixBroWithCode(code, displayName) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb.rpc("join_6bro_with_code", {
    p_code: String(code || "").trim(),
    p_display_name: String(displayName || "").trim() || "형제"
  });
  if (error) throw error;
  return data;
}

export async function ensureFreshSession() {
  const sb = await getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb.auth.getSession();
    const session = (data && data.session) || null;
    if (error || !session) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = Number(session.expires_at) || 0;
    if (!expiresAt || expiresAt - nowSec < 300) {
      const { data: refreshed } = await sb.auth.refreshSession();
      if (refreshed && refreshed.session) return refreshed.session;
    }
    return session;
  } catch {
    return null;
  }
}

export async function handleAppVisibilityResume() {
  const sb = await getSupabase();
  if (!sb) return;
  try {
    if (document.visibilityState === "visible") {
      if (typeof sb.auth.startAutoRefresh === "function") sb.auth.startAutoRefresh();
      await ensureFreshSession();
    } else if (typeof sb.auth.stopAutoRefresh === "function") {
      sb.auth.stopAutoRefresh();
    }
  } catch {
    // ignore transient visibility refresh failure
  }
}

export async function fetchMyMembershipResult(userId) {
  const sb = await getSupabase();
  if (!sb || !userId) return { member: null, error: new Error("NO_CLIENT") };
  try {
    const { data, error } = await sb
      .from("group_members")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return { member: null, error };
    return { member: data || null, error: null };
  } catch (err) {
    return { member: null, error: err };
  }
}

export async function fetchMyMembership(userId) {
  const res = await fetchMyMembershipResult(userId);
  return res.member || null;
}

export async function fetchAllMembers() {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("group_members")
    .select("*")
    .order("joined_at", { ascending: true });
  if (error || !Array.isArray(data)) return [];
  return data;
}

export async function updateMyDisplayName(displayName) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb.rpc("update_my_display_name", {
    p_display_name: String(displayName || "").trim()
  });
  if (error) throw error;
  return data;
}

export async function updateMyBirthday(month, day) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const pMonth = month ? Number(month) : null;
  const pDay = day ? Number(day) : null;
  const { data, error } = await sb.rpc("update_my_birthday", {
    p_month: pMonth,
    p_day: pDay
  });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail({ name, email, password }) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { full_name: name } }
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmail({ email, password }) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  const sb = await getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
}

// ---------- QT Records & Shared Daily Check-ins ----------

export async function fetchUserQtRecords(userId) {
  const sb = await getSupabase();
  if (!sb || !userId) return { qtRecords: {} };
  const { data, error } = await sb
    .from("qt_records")
    .select("*")
    .eq("user_id", userId);
  if (error) return { error };
  const qtRecords = {};
  (data || []).forEach((row) => {
    qtRecords[row.qt_date] = {
      copyText: row.verse_text || "",
      copyDone: Boolean(row.copy_done),
      blanks: Array.isArray(row.blanks_json) ? row.blanks_json : [],
      noteText: row.reflection_text || "",
      sermonNoteText: row.prayer_text || "",
      completed: Boolean(row.is_completed),
      updatedAt: row.updated_at || row.created_at || null
    };
  });
  return { qtRecords };
}

export function scheduleQtUpsert(userId, dateStr, record) {
  if (!userId || !dateStr || !record) return;
  const key = `${userId}:${dateStr}`;
  if (qtSaveTimers.has(key)) {
    clearTimeout(qtSaveTimers.get(key));
  }
  const timer = setTimeout(async () => {
    qtSaveTimers.delete(key);
    const sb = await getSupabase();
    if (!sb) return;
    const { error } = await sb.from("qt_records").upsert(
      {
        user_id: userId,
        qt_date: dateStr,
        verse_text: record.copyText || "",
        reflection_text: record.noteText || "",
        prayer_text: record.sermonNoteText || "",
        copy_done: Boolean(record.copyDone),
        blanks_json: Array.isArray(record.blanks) ? record.blanks : [],
        is_completed: Boolean(record.completed),
        updated_at: new Date().toISOString()
      },
      { onConflict: "user_id,qt_date" }
    );
    if (error) {
      showToast("묵상 기록 동기화에 잠시 실패했습니다. 인터넷 연결을 확인해 주세요.");
    }
  }, 500);
  qtSaveTimers.set(key, timer);
}

export async function deleteQtRecordFromDb(userId, dateStr) {
  if (!userId || !dateStr) return;
  const sb = await getSupabase();
  if (!sb) return;
  await Promise.all([
    sb.from("qt_records").delete().eq("user_id", userId).eq("qt_date", dateStr),
    sb.from("qt_daily_checkins").delete().eq("user_id", userId).eq("qt_date", dateStr)
  ]);
}

export async function syncQtDailyCheckin(userId, qtDate, displayName, isCompleted) {
  const sb = await getSupabase();
  if (!sb || !userId || !qtDate) return false;
  if (isCompleted) {
    const { error } = await sb.from("qt_daily_checkins").upsert(
      {
        user_id: userId,
        qt_date: qtDate,
        display_name: displayName || "형제",
        completed_at: new Date().toISOString()
      },
      { onConflict: "user_id,qt_date" }
    );
    return !error;
  }
  const { error } = await sb
    .from("qt_daily_checkins")
    .delete()
    .eq("user_id", userId)
    .eq("qt_date", qtDate);
  return !error;
}

export async function fetchMonthQtCheckins(yearMonth) {
  const sb = await getSupabase();
  if (!sb || !yearMonth) return [];
  const [y, m] = yearMonth.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const start = `${yearMonth}-01`;
  const end = `${yearMonth}-${String(lastDay).padStart(2, "0")}`;
  const { data, error } = await sb
    .from("qt_daily_checkins")
    .select("*")
    .gte("qt_date", start)
    .lte("qt_date", end)
    .order("completed_at", { ascending: true });
  if (error || !Array.isArray(data)) return [];
  return data;
}

export async function fetchSharedQtDates(userId) {
  const sb = await getSupabase();
  if (!sb || !userId) return new Set();
  const { data, error } = await sb
    .from("grace_posts")
    .select("qt_date")
    .eq("user_id", userId)
    .eq("category", "qt")
    .not("qt_date", "is", null);
  if (error || !Array.isArray(data)) return new Set();
  return new Set(data.map((r) => r.qt_date).filter(Boolean));
}

export async function fetchSharedQtPostsByDate(qtDate) {
  const sb = await getSupabase();
  if (!sb || !qtDate) return [];
  const { data, error } = await sb
    .from("grace_posts")
    .select("*")
    .eq("category", "qt")
    .eq("qt_date", qtDate)
    .order("created_at", { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data;
}

// ---------- Media Upload & Signed URL Cache (sixbro-media) ----------

export async function compressImageFile(file, maxDim = 1600, quality = 0.82) {
  if (!file || !file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size > 0 && blob.size < file.size) {
            resolve(blob);
          } else if (blob && width !== img.naturalWidth) {
            resolve(blob);
          } else {
            resolve(file);
          }
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function makeRandomToken() {
  return Math.random().toString(36).slice(2, 10);
}

export async function uploadMediaFile(file, { section = "grace", userId }) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  if (!userId) throw new Error("로그인이 필요합니다.");
  if (!file) throw new Error("업로드할 파일이 없습니다.");

  const isImage = file.type && file.type.startsWith("image/");
  const isVideo = file.type && file.type.startsWith("video/");
  if (!isImage && !isVideo) {
    throw new Error("사진(JPG/PNG/WebP/GIF) 또는 동영상(MP4/MOV/WebM) 파일만 업로드할 수 있어요.");
  }

  let uploadBlob = file;
  let contentType = file.type;
  let ext = "jpg";

  if (isImage) {
    if (file.type === "image/gif") {
      ext = "gif";
    } else if (file.type === "image/png" && file.size < 350 * 1024) {
      ext = "png";
    } else {
      uploadBlob = await compressImageFile(file, 1600, 0.82);
      contentType = uploadBlob.type || "image/jpeg";
      ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
    }
  } else {
    if (file.size > MAX_VIDEO_BYTES) {
      throw new Error("동영상은 40MB 이하만 직접 올릴 수 있어요. 긴 영상은 유튜브 링크로 첨부해 주세요!");
    }
    if (file.type === "video/quicktime") ext = "mov";
    else if (file.type === "video/webm") ext = "webm";
    else ext = "mp4";
  }

  const safeSection = section === "album" ? "album" : "grace";
  const path = `${safeSection}/${userId}/${Date.now()}-${makeRandomToken()}.${ext}`;

  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, uploadBlob, {
    contentType,
    upsert: false
  });
  if (error) {
    throw new Error(`파일 업로드 실패: ${error.message || "잠시 후 다시 시도해 주세요."}`);
  }

  return {
    type: isVideo ? "video" : "image",
    path,
    name: file.name || `media.${ext}`,
    size: uploadBlob.size || file.size || 0
  };
}

export async function createSignedMediaUrls(paths) {
  const result = {};
  const unique = [...new Set((paths || []).filter((p) => typeof p === "string" && p.trim()))];
  if (!unique.length) return result;

  const now = Date.now();
  const missing = [];
  unique.forEach((p) => {
    const cached = signedUrlCache.get(p);
    if (cached && cached.exp > now) {
      result[p] = cached.url;
    } else {
      missing.push(p);
    }
  });

  if (!missing.length) return result;
  const sb = await getSupabase();
  if (!sb) return result;

  const { data, error } = await sb.storage
    .from(MEDIA_BUCKET)
    .createSignedUrls(missing, SIGNED_URL_TTL_SEC);
  if (error || !Array.isArray(data)) return result;

  data.forEach((item) => {
    if (item && item.path && item.signedUrl) {
      result[item.path] = item.signedUrl;
      signedUrlCache.set(item.path, {
        url: item.signedUrl,
        exp: now + SIGNED_URL_CACHE_MS
      });
    }
  });
  return result;
}

export async function deleteMediaFiles(paths) {
  const clean = [...new Set((paths || []).filter((p) => typeof p === "string" && p.trim()))];
  if (!clean.length) return;
  const sb = await getSupabase();
  if (!sb) return;
  clean.forEach((p) => signedUrlCache.delete(p));
  try {
    await sb.storage.from(MEDIA_BUCKET).remove(clean);
  } catch {
    // Best-effort cleanup
  }
}

// ---------- Grace Sharing (은혜 나눔) ----------

export async function fetchGracePosts({ category = "all" } = {}) {
  const sb = await getSupabase();
  if (!sb) return [];

  let q = sb
    .from("grace_posts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(120);
  if (category && category !== "all") {
    q = q.eq("category", category);
  }
  const { data: posts, error } = await q;
  if (error || !Array.isArray(posts) || !posts.length) return [];

  const postIds = posts.map((p) => p.id);
  const [reactRes, commentRes] = await Promise.all([
    sb.from("grace_reactions").select("*").in("post_id", postIds),
    sb.from("grace_comments").select("*").in("post_id", postIds).order("created_at", { ascending: true })
  ]);

  const reactMap = new Map();
  if (!reactRes.error && Array.isArray(reactRes.data)) {
    reactRes.data.forEach((r) => {
      if (!reactMap.has(r.post_id)) reactMap.set(r.post_id, []);
      reactMap.get(r.post_id).push(r);
    });
  }

  const commentMap = new Map();
  if (!commentRes.error && Array.isArray(commentRes.data)) {
    commentRes.data.forEach((c) => {
      if (!commentMap.has(c.post_id)) commentMap.set(c.post_id, []);
      commentMap.get(c.post_id).push(c);
    });
  }

  return posts.map((p) => ({
    ...p,
    media_items: Array.isArray(p.media_items) ? p.media_items : [],
    reactions: reactMap.get(p.id) || [],
    comments: commentMap.get(p.id) || []
  }));
}

export async function createGracePost({
  userId,
  authorName,
  category = "word",
  mood = "",
  content,
  mediaItems = [],
  sermonVideoId = null,
  sermonTitle = "",
  sermonChurch = ""
}) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb
    .from("grace_posts")
    .insert({
      user_id: userId,
      author_name: authorName || "형제",
      category,
      mood: mood || "",
      content: String(content || "").trim(),
      media_items: Array.isArray(mediaItems) ? mediaItems : [],
      sermon_video_id: sermonVideoId || null,
      sermon_title: String(sermonTitle || "").trim(),
      sermon_church: String(sermonChurch || "").trim()
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateGracePost(
  postId,
  { category, mood = "", content, mediaItems = [], sermonVideoId, sermonTitle, sermonChurch }
) {
  const sb = await getSupabase();
  if (!sb || !postId) throw new Error("인터넷 연결을 확인해 주세요.");
  const payload = {
    category,
    mood: mood || "",
    content: String(content || "").trim(),
    media_items: Array.isArray(mediaItems) ? mediaItems : [],
    updated_at: new Date().toISOString()
  };
  if (sermonVideoId !== undefined) {
    payload.sermon_video_id = sermonVideoId || null;
    payload.sermon_title = String(sermonTitle || "").trim();
    payload.sermon_church = String(sermonChurch || "").trim();
  }
  const { data, error } = await sb
    .from("grace_posts")
    .update(payload)
    .eq("id", postId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function upsertQtGracePost({
  userId,
  authorName,
  qtDate,
  verseRef,
  verseText,
  content
}) {
  const sb = await getSupabase();
  if (!sb || !userId || !qtDate) return false;
  const trimmed = String(content || "").trim();
  if (!trimmed) return false;

  const { data: existing } = await sb
    .from("grace_posts")
    .select("id")
    .eq("user_id", userId)
    .eq("category", "qt")
    .eq("qt_date", qtDate)
    .maybeSingle();

  if (existing && existing.id) {
    const { error } = await sb
      .from("grace_posts")
      .update({
        author_name: authorName || "형제",
        verse_ref: verseRef || "",
        verse_text: verseText || "",
        content: trimmed,
        updated_at: new Date().toISOString()
      })
      .eq("id", existing.id);
    return !error;
  }

  const { error } = await sb.from("grace_posts").insert({
    user_id: userId,
    author_name: authorName || "형제",
    category: "qt",
    mood: "",
    qt_date: qtDate,
    verse_ref: verseRef || "",
    verse_text: verseText || "",
    content: trimmed,
    media_items: []
  });
  return !error;
}

export async function deleteQtGracePost({ userId, qtDate }) {
  const sb = await getSupabase();
  if (!sb || !userId || !qtDate) return false;
  const { error } = await sb
    .from("grace_posts")
    .delete()
    .eq("user_id", userId)
    .eq("category", "qt")
    .eq("qt_date", qtDate);
  return !error;
}

export async function deleteGracePost(postId, mediaItems = []) {
  const sb = await getSupabase();
  if (!sb || !postId) return false;
  const { error } = await sb.from("grace_posts").delete().eq("id", postId);
  if (error) return false;
  const paths = (mediaItems || [])
    .filter((m) => m && (m.type === "image" || m.type === "video") && m.path)
    .map((m) => m.path);
  if (paths.length) await deleteMediaFiles(paths);
  return true;
}

export async function toggleGraceReaction({ postId, userId, userName, reactionType, hasReacted }) {
  const sb = await getSupabase();
  if (!sb) return false;
  if (hasReacted) {
    const { error } = await sb
      .from("grace_reactions")
      .delete()
      .eq("post_id", postId)
      .eq("user_id", userId)
      .eq("reaction_type", reactionType);
    return !error;
  }
  const { error } = await sb.from("grace_reactions").insert({
    post_id: postId,
    user_id: userId,
    user_name: userName || "형제",
    reaction_type: reactionType
  });
  return !error;
}

export async function addGraceComment({ postId, userId, authorName, content }) {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from("grace_comments")
    .insert({
      post_id: postId,
      user_id: userId,
      author_name: authorName || "형제",
      content: String(content || "").trim()
    })
    .select("*")
    .single();
  if (error) return null;
  return data;
}

export async function deleteGraceComment(commentId) {
  const sb = await getSupabase();
  if (!sb || !commentId) return false;
  const { error } = await sb.from("grace_comments").delete().eq("id", commentId);
  return !error;
}

// ---------- Prayer Sharing (기도나눔) ----------

export async function fetchPrayerRequests({ status = "all" } = {}) {
  const sb = await getSupabase();
  if (!sb) return [];

  let q = sb
    .from("prayer_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(150);
  if (status === "praying" || status === "answered") {
    q = q.eq("status", status);
  }
  const { data: prayers, error } = await q;
  if (error || !Array.isArray(prayers) || !prayers.length) return [];

  const prayerIds = prayers.map((p) => p.id);
  const [reactRes, commentRes] = await Promise.all([
    sb.from("prayer_reactions").select("*").in("prayer_id", prayerIds),
    sb.from("prayer_comments").select("*").in("prayer_id", prayerIds).order("created_at", { ascending: true })
  ]);

  const reactMap = new Map();
  if (!reactRes.error && Array.isArray(reactRes.data)) {
    reactRes.data.forEach((r) => {
      if (!reactMap.has(r.prayer_id)) reactMap.set(r.prayer_id, []);
      reactMap.get(r.prayer_id).push(r);
    });
  }

  const commentMap = new Map();
  if (!commentRes.error && Array.isArray(commentRes.data)) {
    commentRes.data.forEach((c) => {
      if (!commentMap.has(c.prayer_id)) commentMap.set(c.prayer_id, []);
      commentMap.get(c.prayer_id).push(c);
    });
  }

  return prayers.map((p) => ({
    ...p,
    reactions: reactMap.get(p.id) || [],
    comments: commentMap.get(p.id) || []
  }));
}

export async function createPrayerRequest({ userId, authorName, content, isUrgent = false }) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb
    .from("prayer_requests")
    .insert({
      user_id: userId,
      author_name: authorName || "형제",
      content: String(content || "").trim(),
      is_urgent: Boolean(isUrgent),
      status: "praying"
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updatePrayerRequest(prayerId, { content, isUrgent = false }) {
  const sb = await getSupabase();
  if (!sb || !prayerId) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb
    .from("prayer_requests")
    .update({
      content: String(content || "").trim(),
      is_urgent: Boolean(isUrgent),
      updated_at: new Date().toISOString()
    })
    .eq("id", prayerId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updatePrayerStatus(prayerId, { status, answerNote = "" }) {
  const sb = await getSupabase();
  if (!sb || !prayerId) return false;
  const isAnswered = status === "answered";
  const { error } = await sb
    .from("prayer_requests")
    .update({
      status: isAnswered ? "answered" : "praying",
      answer_note: isAnswered ? String(answerNote || "").trim() : "",
      answered_at: isAnswered ? new Date().toISOString() : null,
      updated_at: new Date().toISOString()
    })
    .eq("id", prayerId);
  return !error;
}

export async function deletePrayerRequest(prayerId) {
  const sb = await getSupabase();
  if (!sb || !prayerId) return false;
  const { error } = await sb.from("prayer_requests").delete().eq("id", prayerId);
  return !error;
}

export async function togglePrayerReaction({ prayerId, userId, userName, hasReacted }) {
  const sb = await getSupabase();
  if (!sb) return false;
  if (hasReacted) {
    const { error } = await sb
      .from("prayer_reactions")
      .delete()
      .eq("prayer_id", prayerId)
      .eq("user_id", userId);
    return !error;
  }
  const { error } = await sb.from("prayer_reactions").insert({
    prayer_id: prayerId,
    user_id: userId,
    user_name: userName || "형제"
  });
  return !error;
}

export async function addPrayerComment({ prayerId, userId, authorName, content }) {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from("prayer_comments")
    .insert({
      prayer_id: prayerId,
      user_id: userId,
      author_name: authorName || "형제",
      content: String(content || "").trim()
    })
    .select("*")
    .single();
  if (error) return null;
  return data;
}

export async function deletePrayerComment(commentId) {
  const sb = await getSupabase();
  if (!sb || !commentId) return false;
  const { error } = await sb.from("prayer_comments").delete().eq("id", commentId);
  return !error;
}

// ---------- Pinned Personal Prayers (형제별 고정 기도제목) ----------

export async function fetchPinnedPrayers() {
  const sb = await getSupabase();
  if (!sb) return [];

  const [ppRes, reactRes] = await Promise.all([
    sb.from("pinned_prayers").select("*"),
    sb.from("pinned_prayer_reactions").select("*")
  ]);
  if (ppRes.error || !Array.isArray(ppRes.data)) return [];

  const reactMap = new Map();
  if (!reactRes.error && Array.isArray(reactRes.data)) {
    reactRes.data.forEach((r) => {
      if (!reactMap.has(r.target_user_id)) reactMap.set(r.target_user_id, []);
      reactMap.get(r.target_user_id).push(r);
    });
  }

  return ppRes.data.map((p) => ({
    ...p,
    reactions: reactMap.get(p.user_id) || []
  }));
}

export async function upsertMyPinnedPrayer({ userId, authorName, content }) {
  const sb = await getSupabase();
  if (!sb || !userId) throw new Error("로그인이 필요합니다.");
  const { data, error } = await sb
    .from("pinned_prayers")
    .upsert(
      {
        user_id: userId,
        author_name: authorName || "형제",
        content: String(content || "").trim(),
        updated_at: new Date().toISOString()
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function togglePinnedPrayerReaction({ targetUserId, userId, userName, hasReacted }) {
  const sb = await getSupabase();
  if (!sb || !targetUserId || !userId) return false;
  if (hasReacted) {
    const { error } = await sb
      .from("pinned_prayer_reactions")
      .delete()
      .eq("target_user_id", targetUserId)
      .eq("user_id", userId);
    return !error;
  }
  const { error } = await sb.from("pinned_prayer_reactions").insert({
    target_user_id: targetUserId,
    user_id: userId,
    user_name: userName || "형제"
  });
  return !error;
}

// ---------- Notices & Meeting RSVPs (공지·모임 및 참석 투표) ----------

export async function fetchGroupNotices() {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data: notices, error } = await sb
    .from("group_notices")
    .select("*")
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });
  if (error || !Array.isArray(notices) || !notices.length) return [];

  const noticeIds = notices.map((n) => n.id);
  const [rsvpRes, readRes] = await Promise.all([
    sb
      .from("notice_rsvps")
      .select("*")
      .in("notice_id", noticeIds)
      .order("updated_at", { ascending: true }),
    sb
      .from("notice_reads")
      .select("*")
      .in("notice_id", noticeIds)
      .order("read_at", { ascending: true })
  ]);

  const rsvpMap = new Map();
  if (!rsvpRes.error && Array.isArray(rsvpRes.data)) {
    rsvpRes.data.forEach((r) => {
      if (!rsvpMap.has(r.notice_id)) rsvpMap.set(r.notice_id, []);
      rsvpMap.get(r.notice_id).push(r);
    });
  }

  const readMap = new Map();
  if (!readRes.error && Array.isArray(readRes.data)) {
    readRes.data.forEach((r) => {
      if (!readMap.has(r.notice_id)) readMap.set(r.notice_id, []);
      readMap.get(r.notice_id).push(r);
    });
  }

  return notices.map((n) => ({
    ...n,
    notice_type: n.notice_type || "regular",
    rsvps: rsvpMap.get(n.id) || [],
    reads: readMap.get(n.id) || []
  }));
}

export async function createGroupNotice({
  userId,
  authorName,
  title,
  content,
  noticeType = "regular",
  isMandatory = false,
  eventDate,
  eventTime = "",
  locationName = "",
  maxCapacity = null,
  isPinned,
  locationUrl = "",
  rsvpEnabled = true
}) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const safeType = ["notice", "regular", "flash"].includes(noticeType) ? noticeType : "regular";
  const parsedCap = Number(maxCapacity);
  const safeCap = Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
  const { data, error } = await sb
    .from("group_notices")
    .insert({
      user_id: userId,
      author_name: authorName || "형제",
      title: String(title || "").trim(),
      content: String(content || "").trim(),
      notice_type: safeType,
      is_mandatory: safeType === "notice" ? Boolean(isMandatory) : false,
      event_date: eventDate || null,
      event_time: String(eventTime || "").trim(),
      location_name: String(locationName || "").trim(),
      max_capacity: safeType === "notice" ? null : safeCap,
      is_pinned: Boolean(isPinned),
      location_url: String(locationUrl || "").trim(),
      rsvp_enabled: safeType === "notice" ? false : Boolean(rsvpEnabled)
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateGroupNotice(noticeId, patch) {
  const sb = await getSupabase();
  if (!sb || !noticeId) return false;
  const payload = { updated_at: new Date().toISOString() };
  if (typeof patch.title === "string") payload.title = patch.title.trim();
  if (typeof patch.content === "string") payload.content = patch.content.trim();
  if ("notice_type" in patch && ["notice", "regular", "flash"].includes(patch.notice_type)) {
    payload.notice_type = patch.notice_type;
  }
  if ("is_mandatory" in patch) payload.is_mandatory = Boolean(patch.is_mandatory);
  if ("event_date" in patch) payload.event_date = patch.event_date || null;
  if ("event_time" in patch) payload.event_time = String(patch.event_time || "").trim();
  if ("location_name" in patch) payload.location_name = String(patch.location_name || "").trim();
  if ("max_capacity" in patch) {
    const parsedCap = Number(patch.max_capacity);
    payload.max_capacity = Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
  }
  if ("is_pinned" in patch) payload.is_pinned = Boolean(patch.is_pinned);
  if ("location_url" in patch) payload.location_url = String(patch.location_url || "").trim();
  if ("rsvp_enabled" in patch) payload.rsvp_enabled = Boolean(patch.rsvp_enabled);
  const { error } = await sb.from("group_notices").update(payload).eq("id", noticeId);
  return !error;
}

export async function deleteGroupNotice(noticeId) {
  const sb = await getSupabase();
  if (!sb || !noticeId) return false;
  const { error } = await sb.from("group_notices").delete().eq("id", noticeId);
  return !error;
}

export async function toggleNoticeRsvp({ noticeId, userId, userName, status, currentStatus }) {
  const sb = await getSupabase();
  if (!sb || !noticeId || !userId) return false;
  if (currentStatus === status) {
    const { error } = await sb
      .from("notice_rsvps")
      .delete()
      .eq("notice_id", noticeId)
      .eq("user_id", userId);
    return !error;
  }
  const { error } = await sb.from("notice_rsvps").upsert(
    {
      notice_id: noticeId,
      user_id: userId,
      user_name: userName || "형제",
      status,
      updated_at: new Date().toISOString()
    },
    { onConflict: "notice_id,user_id" }
  );
  return !error;
}

export async function toggleNoticeRead({ noticeId, userId, userName, hasRead }) {
  const sb = await getSupabase();
  if (!sb || !noticeId || !userId) return false;
  if (hasRead) {
    const { error } = await sb
      .from("notice_reads")
      .delete()
      .eq("notice_id", noticeId)
      .eq("user_id", userId);
    return !error;
  }
  const { error } = await sb.from("notice_reads").upsert(
    {
      notice_id: noticeId,
      user_id: userId,
      user_name: userName || "형제",
      read_at: new Date().toISOString()
    },
    { onConflict: "notice_id,user_id" }
  );
  return !error;
}

// ---------- Group Polls (6bro 간편 투표) ----------

export async function fetchGroupPolls() {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data: polls, error } = await sb
    .from("group_polls")
    .select("*")
    .order("is_closed", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(60);
  if (error || !Array.isArray(polls) || !polls.length) return [];

  const pollIds = polls.map((p) => p.id);
  const { data: votes } = await sb
    .from("poll_votes")
    .select("*")
    .in("poll_id", pollIds)
    .order("created_at", { ascending: true });

  const voteMap = new Map();
  if (Array.isArray(votes)) {
    votes.forEach((v) => {
      if (!voteMap.has(v.poll_id)) voteMap.set(v.poll_id, []);
      voteMap.get(v.poll_id).push(v);
    });
  }

  return polls.map((p) => ({
    ...p,
    options: Array.isArray(p.options) ? p.options : [],
    votes: voteMap.get(p.id) || []
  }));
}

export async function createGroupPoll({
  userId,
  authorName,
  title,
  description = "",
  options = [],
  allowMultiple = false,
  isAnonymous = false,
  closesAt = null
}) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb
    .from("group_polls")
    .insert({
      user_id: userId,
      author_name: authorName || "형제",
      title: String(title || "").trim(),
      description: String(description || "").trim(),
      options,
      allow_multiple: Boolean(allowMultiple),
      is_anonymous: Boolean(isAnonymous),
      closes_at: closesAt || null,
      is_closed: false
    })
    .select("*")
    .single();
  if (error) throw error;
  return { ...data, votes: [] };
}

export async function updateGroupPollClosed(pollId, isClosed) {
  const sb = await getSupabase();
  if (!sb || !pollId) return false;
  const { error } = await sb
    .from("group_polls")
    .update({ is_closed: Boolean(isClosed), updated_at: new Date().toISOString() })
    .eq("id", pollId);
  return !error;
}

export async function deleteGroupPoll(pollId) {
  const sb = await getSupabase();
  if (!sb || !pollId) return false;
  const { error } = await sb.from("group_polls").delete().eq("id", pollId);
  return !error;
}

export async function submitPollVotes({ pollId, userId, userName, selectedOptionIds = [] }) {
  const sb = await getSupabase();
  if (!sb || !pollId || !userId) return false;
  const { error: delErr } = await sb
    .from("poll_votes")
    .delete()
    .eq("poll_id", pollId)
    .eq("user_id", userId);
  if (delErr) return false;

  const uniqueIds = [...new Set(selectedOptionIds.filter(Boolean))];
  if (!uniqueIds.length) return true;

  const rows = uniqueIds.map((optId) => ({
    poll_id: pollId,
    option_id: optId,
    user_id: userId,
    user_name: userName || "형제"
  }));
  const { error: insErr } = await sb.from("poll_votes").insert(rows);
  return !insErr;
}

// ---------- Weekly Sermons (WE례교회 · 분당우리교회 자동 연동 + 수동 추가 + 댓글) ----------

export async function fetchAutoSermons() {
  try {
    const res = await fetch("./api/sermons", { cache: "no-cache" });
    if (!res.ok) return { werye: [], bundang: [] };
    const data = await res.json();
    return {
      werye: Array.isArray(data && data.werye) ? data.werye : [],
      bundang: Array.isArray(data && data.bundang) ? data.bundang : []
    };
  } catch {
    return { werye: [], bundang: [] };
  }
}

export async function fetchSermonEntries() {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("sermon_entries")
    .select("*")
    .order("sermon_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(80);
  if (error || !Array.isArray(data)) return [];
  return data;
}

export async function upsertSermonEntry({
  videoId,
  churchKey = "custom",
  title,
  preacher = "",
  passageRef = "",
  sermonDate = null,
  note = "",
  userId,
  authorName
}) {
  const sb = await getSupabase();
  if (!sb || !videoId || !userId) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb
    .from("sermon_entries")
    .upsert(
      {
        video_id: String(videoId).trim(),
        church_key: churchKey,
        title: String(title || "").trim(),
        preacher: String(preacher || "").trim(),
        passage_ref: String(passageRef || "").trim(),
        sermon_date: sermonDate || null,
        note: String(note || "").trim(),
        user_id: userId,
        author_name: authorName || "형제",
        updated_at: new Date().toISOString()
      },
      { onConflict: "video_id" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSermonEntry(entryId) {
  const sb = await getSupabase();
  if (!sb || !entryId) return false;
  const { error } = await sb.from("sermon_entries").delete().eq("id", entryId);
  return !error;
}

export async function fetchSermonComments(videoIds = []) {
  const sb = await getSupabase();
  if (!sb) return [];
  let q = sb.from("sermon_comments").select("*").order("created_at", { ascending: true });
  const cleanIds = [...new Set((videoIds || []).filter(Boolean))];
  if (cleanIds.length) {
    q = q.in("video_id", cleanIds);
  } else {
    q = q.limit(200);
  }
  const { data, error } = await q;
  if (error || !Array.isArray(data)) return [];
  return data;
}

export async function addSermonComment({ videoId, churchKey = "", userId, authorName, content }) {
  const sb = await getSupabase();
  if (!sb || !videoId || !userId) return null;
  const { data, error } = await sb
    .from("sermon_comments")
    .insert({
      video_id: String(videoId).trim(),
      church_key: String(churchKey || "").trim(),
      user_id: userId,
      author_name: authorName || "형제",
      content: String(content || "").trim()
    })
    .select("*")
    .single();
  if (error) return null;
  return data;
}

export async function deleteSermonComment(commentId) {
  const sb = await getSupabase();
  if (!sb || !commentId) return false;
  const { error } = await sb.from("sermon_comments").delete().eq("id", commentId);
  return !error;
}

// ---------- Album (우리 사진첩) ----------

export async function fetchAlbumItems() {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data: items, error } = await sb
    .from("album_items")
    .select("*")
    .order("taken_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(120);
  if (error || !Array.isArray(items) || !items.length) return [];

  const ids = items.map((i) => i.id);
  const { data: comments } = await sb
    .from("album_comments")
    .select("*")
    .in("album_id", ids)
    .order("created_at", { ascending: true });

  const commentMap = new Map();
  if (Array.isArray(comments)) {
    comments.forEach((c) => {
      if (!commentMap.has(c.album_id)) commentMap.set(c.album_id, []);
      commentMap.get(c.album_id).push(c);
    });
  }

  return items.map((i) => ({
    ...i,
    media_items: Array.isArray(i.media_items) ? i.media_items : [],
    comments: commentMap.get(i.id) || []
  }));
}

export async function createAlbumItem({
  userId,
  authorName,
  title,
  caption,
  albumTag = "모임",
  takenDate,
  mediaItems = []
}) {
  const sb = await getSupabase();
  if (!sb) throw new Error("인터넷 연결을 확인해 주세요.");
  const { data, error } = await sb
    .from("album_items")
    .insert({
      user_id: userId,
      author_name: authorName || "형제",
      title: String(title || "").trim(),
      caption: String(caption || "").trim(),
      album_tag: albumTag || "모임",
      taken_date: takenDate || new Date().toISOString().slice(0, 10),
      media_items: Array.isArray(mediaItems) ? mediaItems : []
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAlbumItem(albumId, mediaItems = []) {
  const sb = await getSupabase();
  if (!sb || !albumId) return false;
  const { error } = await sb.from("album_items").delete().eq("id", albumId);
  if (error) return false;
  const paths = (mediaItems || [])
    .filter((m) => m && (m.type === "image" || m.type === "video") && m.path)
    .map((m) => m.path);
  if (paths.length) await deleteMediaFiles(paths);
  return true;
}

export async function addAlbumComment({ albumId, userId, authorName, content }) {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from("album_comments")
    .insert({
      album_id: albumId,
      user_id: userId,
      author_name: authorName || "형제",
      content: String(content || "").trim()
    })
    .select("*")
    .single();
  if (error) return null;
  return data;
}

export async function deleteAlbumComment(commentId) {
  const sb = await getSupabase();
  if (!sb || !commentId) return false;
  const { error } = await sb.from("album_comments").delete().eq("id", commentId);
  return !error;
}

// ---------- Push Reminder Settings ----------

export async function fetchUserReminderSetting(userId) {
  const sb = await getSupabase();
  if (!sb || !userId) return null;
  const { data, error } = await sb
    .from("push_subscriptions")
    .select("reminder_time, is_enabled")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error || !Array.isArray(data) || !data.length) return null;
  return {
    enabled: Boolean(data[0].is_enabled),
    time: typeof data[0].reminder_time === "string" ? data[0].reminder_time : "07:00"
  };
}

export async function upsertPushSubscriptionInDb(
  userId,
  { endpoint, p256dh, authKey, reminderTime, isEnabled }
) {
  const sb = await getSupabase();
  if (!sb || !userId || !endpoint) return false;
  const { error } = await sb.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth_key: authKey,
      reminder_time: reminderTime || "07:00",
      timezone: "Asia/Seoul",
      is_enabled: Boolean(isEnabled),
      updated_at: new Date().toISOString()
    },
    { onConflict: "user_id,endpoint" }
  );
  return !error;
}

export async function updateReminderTimeInDb(userId, { reminderTime, isEnabled }) {
  const sb = await getSupabase();
  if (!sb || !userId) return false;
  const { error } = await sb
    .from("push_subscriptions")
    .update({
      reminder_time: reminderTime || "07:00",
      is_enabled: Boolean(isEnabled),
      updated_at: new Date().toISOString()
    })
    .eq("user_id", userId);
  return !error;
}

export async function disablePushSubscriptionInDb(userId, endpoint) {
  const sb = await getSupabase();
  if (!sb || !userId || !endpoint) return;
  await sb
    .from("push_subscriptions")
    .update({ is_enabled: false, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("endpoint", endpoint);
}
