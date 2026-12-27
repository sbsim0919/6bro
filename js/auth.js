import {
  getSupabase,
  getUserDisplayName,
  verifyInviteCode,
  joinSixBroWithCode,
  fetchMyMembership,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
  translateAuthError,
  disablePushSubscriptionInDb
} from "./supabaseSync.js?v=5";
import { showToast } from "./utils.js?v=5";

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
    let member = await fetchMyMembership(user.id);
    if (!member) {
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

  async function initAuth() {
    const sb = await getSupabase();
    if (!sb) {
      state.authReady = true;
      openAuthOverlay("login");
      setAuthError("서버에 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.");
      return;
    }

    const { data } = await sb.auth.getSession();
    const user = data && data.session ? data.session.user : null;

    if (user) {
      await finalizeMemberAndEnter(user);
    } else {
      state.currentUser = null;
      state.member = null;
      state.authReady = true;
      if (callbacks && callbacks.onSignedOut) callbacks.onSignedOut();
      openAuthOverlay("login");
    }

    sb.auth.onAuthStateChange(async (event, session) => {
      if (isSubmittingAuth) return;
      if (event === "SIGNED_OUT") {
        if (!isHandlingSignOut && state.currentUser) {
          state.currentUser = null;
          state.member = null;
          if (callbacks && callbacks.onSignedOut) callbacks.onSignedOut();
          openAuthOverlay("login");
        }
      } else if (event === "SIGNED_IN" && session && session.user) {
        if (!state.currentUser || state.currentUser.id !== session.user.id) {
          await finalizeMemberAndEnter(session.user);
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
