import {
  getSupabase,
  getUserDisplayName,
  verifyInviteCode,
  joinSixBroWithCode,
  fetchMyMembershipResult,
  ensureFreshSession,
  handleAppVisibilityResume,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
  translateAuthError,
  disablePushSubscriptionInDb
} from "./supabaseSync.js?v=19";
import { loadCachedMember, saveCachedMember } from "./storage.js?v=19";
import { showToast } from "./utils.js?v=19";

const PENDING_INVITE_KEY = "sixbro_pending_invite_code";

export function createAuthModule(state, callbacks) {
  const authOverlay = document.getElementById("authScreenOverlay");
  const authModeTabs = document.getElementById("authModeTabs");
  const authTabLoginBtn = document.getElementById("authTabLoginBtn");
  const authTabSignupBtn = document.getElementById("authTabSignupBtn");
  const authInviteNotice = document.getElementById("authInviteNotice");
  const authForm = document.getElementById("authForm");
  const authNameField = document.getElementById("authNameField");
  const authNameInput = document.getElementById("authNameInput");
  const authInviteField = document.getElementById("authInviteField");
  const authInviteInput = document.getElementById("authInviteInput");
  const authEmailField = document.getElementById("authEmailField");
  const authEmailInput = document.getElementById("authEmailInput");
  const authPasswordField = document.getElementById("authPasswordField");
  const authPasswordLabel = document.getElementById("authPasswordLabel");
  const authPasswordInput = document.getElementById("authPasswordInput");
  const authErrorBox = document.getElementById("authErrorBox");
  const authSubmitBtn = document.getElementById("authSubmitBtn");
  const authLogoutOnlyBtn = document.getElementById("authLogoutOnlyBtn");

  let authMode = "login"; // "login" | "signup" | "invite-only"
  let isHandlingSignOut = false;
  let isSubmittingAuth = false;
  let pendingSignupMeta = null;

  function setAuthError(msg, isInfo = false) {
    if (!authErrorBox) return;
    if (msg) {
      authErrorBox.textContent = msg;
      authErrorBox.classList.toggle("is-info", Boolean(isInfo));
      authErrorBox.hidden = false;
    } else {
      authErrorBox.textContent = "";
      authErrorBox.classList.remove("is-info");
      authErrorBox.hidden = true;
    }
  }

  function setAuthMode(mode) {
    authMode = mode === "signup" || mode === "invite-only" ? mode : "login";
    const isSignup = authMode === "signup";
    const isInviteOnly = authMode === "invite-only";

    if (authModeTabs) authModeTabs.hidden = isInviteOnly;
    if (authInviteNotice) authInviteNotice.hidden = !isInviteOnly;
    if (authLogoutOnlyBtn) authLogoutOnlyBtn.hidden = !isInviteOnly;

    if (authTabLoginBtn) {
      authTabLoginBtn.classList.toggle("is-active", authMode === "login");
      authTabLoginBtn.setAttribute("aria-pressed", String(authMode === "login"));
    }
    if (authTabSignupBtn) {
      authTabSignupBtn.classList.toggle("is-active", isSignup);
      authTabSignupBtn.setAttribute("aria-pressed", String(isSignup));
    }

    if (authNameField) authNameField.hidden = !isSignup && !isInviteOnly;
    if (authNameInput) authNameInput.required = isSignup || isInviteOnly;
    if (authInviteField) authInviteField.hidden = !isSignup && !isInviteOnly;
    if (authInviteInput) authInviteInput.required = isSignup || isInviteOnly;
    if (authEmailField) authEmailField.hidden = isInviteOnly;
    if (authEmailInput) authEmailInput.required = !isInviteOnly;
    if (authPasswordField) authPasswordField.hidden = isInviteOnly;
    if (authPasswordInput) authPasswordInput.required = !isInviteOnly;

    if (authPasswordLabel) {
      authPasswordLabel.textContent = isSignup ? "비밀번호 (6자 이상)" : "비밀번호";
    }

    if (authSubmitBtn) {
      if (isInviteOnly) authSubmitBtn.textContent = "6bro 입장 완료";
      else if (isSignup) authSubmitBtn.textContent = "6bro 회원가입";
      else authSubmitBtn.textContent = "로그인";
    }
    setAuthError("");
  }

  function openAuthOverlay(defaultMode = "login") {
    setAuthMode(defaultMode);
    if (authOverlay) authOverlay.hidden = false;
    document.documentElement.classList.add("is-auth-locked");
    document.body.classList.add("is-auth-locked");
  }

  function closeAuthOverlay() {
    if (authOverlay) authOverlay.hidden = true;
    document.documentElement.classList.remove("is-auth-locked");
    document.body.classList.remove("is-auth-locked");
  }

  async function finalizeMemberAndEnter(user, pendingCode = "", pendingName = "") {
    let memRes = await fetchMyMembershipResult(user.id);
    if (memRes.error) {
      await ensureFreshSession();
      memRes = await fetchMyMembershipResult(user.id);
    }

    let member = memRes.member;
    if (!member && memRes.error) {
      // 일시적 통신 장애/오프라인 시 로컬 캐시된 멤버 정보로 세션 안전 유지
      const cached = loadCachedMember(user.id);
      if (cached) {
        member = cached;
      }
    }

    if (!member && !memRes.error) {
      let storedCode = pendingCode || (pendingSignupMeta && pendingSignupMeta.code) || "";
      let storedName = pendingName || (pendingSignupMeta && pendingSignupMeta.name) || "";
      if (!storedCode) {
        try {
          storedCode = sessionStorage.getItem(PENDING_INVITE_KEY) || "";
        } catch {
          storedCode = "";
        }
      }
      if (storedCode) {
        try {
          member = await joinSixBroWithCode(
            storedCode,
            storedName || getUserDisplayName(user, null)
          );
          pendingSignupMeta = null;
          try {
            sessionStorage.removeItem(PENDING_INVITE_KEY);
          } catch {
            // ignore
          }
        } catch {
          member = null;
        }
      }
    }

    if (!member) {
      state.currentUser = user;
      state.member = null;
      state.authReady = true;
      if (authNameInput && !authNameInput.value.trim()) {
        authNameInput.value = getUserDisplayName(user, null);
      }
      openAuthOverlay("invite-only");
      return false;
    }

    pendingSignupMeta = null;
    saveCachedMember(member);
    state.currentUser = user;
    state.member = member;
    state.authReady = true;
    closeAuthOverlay();
    if (callbacks && callbacks.onSignedIn) {
      await callbacks.onSignedIn(user, member);
    }
    return true;
  }

  async function signOut() {
    const prevUserId = state.currentUser && state.currentUser.id;
    if (prevUserId) {
      try {
        if ("serviceWorker" in navigator && "PushManager" in window) {
          const reg = await navigator.serviceWorker.getRegistration();
          const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
          if (sub && sub.endpoint) {
            await disablePushSubscriptionInDb(prevUserId, sub.endpoint);
          }
        }
      } catch {
        // ignore push disable failure during logout
      }
    }
    isHandlingSignOut = true;
    try {
      await signOutUser();
    } finally {
      isHandlingSignOut = false;
    }
    pendingSignupMeta = null;
    saveCachedMember(null);
    state.currentUser = null;
    state.member = null;
    if (authEmailInput) authEmailInput.value = "";
    if (authPasswordInput) authPasswordInput.value = "";
    if (authNameInput) authNameInput.value = "";
    if (authInviteInput) authInviteInput.value = "";
    try {
      sessionStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      // ignore
    }
    if (callbacks && callbacks.onSignedOut) {
      callbacks.onSignedOut();
    }
    showToast("로그아웃되었습니다.");
    openAuthOverlay("login");
  }

  if (authTabLoginBtn) authTabLoginBtn.addEventListener("click", () => setAuthMode("login"));
  if (authTabSignupBtn) authTabSignupBtn.addEventListener("click", () => setAuthMode("signup"));
  if (authLogoutOnlyBtn) authLogoutOnlyBtn.addEventListener("click", () => signOut());

  if (authForm) {
    authForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAuthError("");

      const name = (authNameInput && authNameInput.value.trim()) || "";
      const inviteCode = (authInviteInput && authInviteInput.value.trim().toUpperCase()) || "";
      const email = (authEmailInput && authEmailInput.value.trim()) || "";
      const password = (authPasswordInput && authPasswordInput.value) || "";

      if (authMode === "invite-only") {
        if (!name) {
          setAuthError("표시할 이름(형제님 성함/닉네임)을 입력해 주세요.");
          return;
        }
        if (!inviteCode) {
          setAuthError("26년 남자반 초대코드를 입력해 주세요.");
          return;
        }
        if (authSubmitBtn) authSubmitBtn.disabled = true;
        try {
          const member = await joinSixBroWithCode(inviteCode, name);
          state.member = member;
          closeAuthOverlay();
          showToast(`${member.display_name}님, 6bro에 오신 것을 환영합니다!`);
          if (callbacks && callbacks.onSignedIn) {
            await callbacks.onSignedIn(state.currentUser, member);
          }
        } catch (err) {
          setAuthError(translateAuthError(err));
        } finally {
          if (authSubmitBtn) authSubmitBtn.disabled = false;
        }
        return;
      }

      if (authMode === "signup") {
        if (!name) {
          setAuthError("이름(성함 또는 닉네임)을 입력해 주세요.");
          return;
        }
        if (!inviteCode) {
          setAuthError("26년 남자반 초대코드를 입력해 주세요.");
          return;
        }
      }
      if (!email || !password) {
        setAuthError("이메일과 비밀번호를 모두 입력해 주세요.");
        return;
      }
      if (password.length < 6) {
        setAuthError("비밀번호는 6자 이상 입력해 주세요.");
        return;
      }

      if (authSubmitBtn) authSubmitBtn.disabled = true;
      isSubmittingAuth = true;
      try {
        if (authMode === "signup") {
          const isValid = await verifyInviteCode(inviteCode);
          if (!isValid) {
            setAuthError("초대코드가 올바르지 않습니다. 26년 남자반 초대코드를 다시 확인해 주세요.");
            return;
          }
          pendingSignupMeta = { code: inviteCode, name };
          try {
            sessionStorage.setItem(PENDING_INVITE_KEY, inviteCode);
          } catch {
            // ignore
          }
          const data = await signUpWithEmail({ name, email, password });
          if (data && data.session && data.user) {
            if (authPasswordInput) authPasswordInput.value = "";
            if (authInviteInput) authInviteInput.value = "";
            const ok = await finalizeMemberAndEnter(data.user, inviteCode, name);
            if (ok) showToast(`${name}님, 6bro에 오신 것을 환영합니다!`);
          } else {
            setAuthMode("login");
            setAuthError("가입이 완료되었습니다! 이메일 인증 링크를 누른 뒤 로그인해 주세요.", true);
          }
        } else {
          const data = await signInWithEmail({ email, password });
          if (data && data.user) {
            if (authPasswordInput) authPasswordInput.value = "";
            const ok = await finalizeMemberAndEnter(data.user);
            if (ok) showToast(`${getUserDisplayName(data.user, state.member)}님, 반갑습니다!`);
          }
        }
      } catch (err) {
        pendingSignupMeta = null;
        setAuthError(translateAuthError(err));
      } finally {
        isSubmittingAuth = false;
        if (authSubmitBtn) authSubmitBtn.disabled = false;
      }
    });
  }

  function readStoredAuthFallback() {
    try {
      const cachedMember = loadCachedMember("");
      if (!cachedMember || !cachedMember.user_id) return null;
      const raw = localStorage.getItem("sb-nxntydqxirmyrpnqfdrt-auth-token");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const user = (parsed && parsed.user) || (parsed && parsed.currentSession && parsed.currentSession.user) || null;
      if (!user || user.id !== cachedMember.user_id) return null;
      return { user, member: cachedMember };
    } catch {
      return null;
    }
  }

  let authListenerBound = false;
  async function initAuth() {
    const sb = await getSupabase();
    if (!sb) {
      const fallback = readStoredAuthFallback();
      if (fallback) {
        state.currentUser = fallback.user;
        state.member = fallback.member;
        state.authReady = true;
        closeAuthOverlay();
        showToast("오프라인 상태입니다. 저장된 로그인 정보로 열었습니다.");
        window.addEventListener("online", () => { initAuth(); }, { once: true });
        return;
      }
      state.authReady = true;
      openAuthOverlay("login");
      setAuthError("서버에 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.");
      return;
    }

    // 백그라운드 복귀 시 토큰 자동 갱신 재개
    if (!authListenerBound) {
      document.addEventListener("visibilitychange", () => {
        handleAppVisibilityResume();
      });
    }

    // 세션 확인 (만료 임박 시 선제적으로 refreshSession)
    let session = await ensureFreshSession();
    if (!session) {
      const { data } = await sb.auth.getSession();
      session = (data && data.session) || null;
    }
    const user = session ? session.user : null;

    if (user) {
      await finalizeMemberAndEnter(user);
    } else {
      saveCachedMember(null);
      state.currentUser = null;
      state.member = null;
      state.authReady = true;
      if (callbacks && callbacks.onSignedOut) callbacks.onSignedOut();
      openAuthOverlay("login");
    }

    if (authListenerBound) return;
    authListenerBound = true;

    sb.auth.onAuthStateChange(async (event, nextSession) => {
      if (isSubmittingAuth) return;
      if (event === "TOKEN_REFRESHED") {
        if (nextSession && nextSession.user) {
          state.currentUser = nextSession.user;
        }
        return;
      }
      if (event === "SIGNED_OUT") {
        if (!isHandlingSignOut && state.currentUser) {
          saveCachedMember(null);
          state.currentUser = null;
          state.member = null;
          if (callbacks && callbacks.onSignedOut) callbacks.onSignedOut();
          openAuthOverlay("login");
        }
      } else if (event === "SIGNED_IN" && nextSession && nextSession.user) {
        if (!state.currentUser || state.currentUser.id !== nextSession.user.id) {
          await finalizeMemberAndEnter(nextSession.user);
        }
      }
    });
  }

  return {
    initAuth,
    openAuthOverlay,
    closeAuthOverlay,
    signOut
  };
}
