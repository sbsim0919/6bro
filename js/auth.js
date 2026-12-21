import {
  getSupabase,
  getUserDisplayName,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
  translateAuthError,
  disablePushSubscriptionInDb
} from "./supabaseSync.js?v=41";
import { STORAGE_KEYS, writeStorage } from "./storage.js?v=41";
import { showToast } from "./utils.js?v=41";

export function createAuthModule(state, callbacks) {
  const authOverlay = document.getElementById("authScreenOverlay");
  const authTabLoginBtn = document.getElementById("authTabLoginBtn");
  const authTabSignupBtn = document.getElementById("authTabSignupBtn");
  const authForm = document.getElementById("authForm");
  const authNameField = document.getElementById("authNameField");
  const authNameInput = document.getElementById("authNameInput");
  const authEmailInput = document.getElementById("authEmailInput");
  const authPasswordInput = document.getElementById("authPasswordInput");
  const authErrorBox = document.getElementById("authErrorBox");
  const authSubmitBtn = document.getElementById("authSubmitBtn");
  const guestContinueBtn = document.getElementById("guestContinueBtn");

  let authMode = "login"; // "login" | "signup"
  let isHandlingSignOut = false;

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
    authMode = mode === "signup" ? "signup" : "login";
    const isSignup = authMode === "signup";
    if (authTabLoginBtn) {
      authTabLoginBtn.classList.toggle("is-active", !isSignup);
      authTabLoginBtn.setAttribute("aria-pressed", String(!isSignup));
    }
    if (authTabSignupBtn) {
      authTabSignupBtn.classList.toggle("is-active", isSignup);
      authTabSignupBtn.setAttribute("aria-pressed", String(isSignup));
    }
    if (authNameField) authNameField.hidden = !isSignup;
    if (authNameInput) authNameInput.required = isSignup;
    if (authSubmitBtn) {
      authSubmitBtn.textContent = isSignup ? "회원가입하기" : "로그인하기";
    }
    setAuthError("");
  }

  function openAuthOverlay(defaultMode = "login") {
    setAuthMode(defaultMode);
    if (authOverlay) authOverlay.hidden = false;
  }

  function closeAuthOverlay() {
    if (authOverlay) authOverlay.hidden = true;
  }

  function updateAccountBar() {
    if (callbacks && typeof callbacks.onAuthStateChanged === "function") {
      callbacks.onAuthStateChanged();
    }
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
        // 푸시 구독 비활성화 실패 시에도 로그아웃 정상 진행
      }
    }
    isHandlingSignOut = true;
    try {
      await signOutUser();
    } finally {
      isHandlingSignOut = false;
    }
    state.currentUser = null;
    writeStorage(STORAGE_KEYS.guestMode, "0");
    if (callbacks && callbacks.onSignedOut) {
      callbacks.onSignedOut();
    } else {
      updateAccountBar();
    }
    showToast("로그아웃되었습니다.");
    openAuthOverlay("login");
  }

  if (authTabLoginBtn) {
    authTabLoginBtn.addEventListener("click", () => setAuthMode("login"));
  }
  if (authTabSignupBtn) {
    authTabSignupBtn.addEventListener("click", () => setAuthMode("signup"));
  }

  if (guestContinueBtn) {
    guestContinueBtn.addEventListener("click", () => {
      writeStorage(STORAGE_KEYS.guestMode, "1");
      closeAuthOverlay();
      updateAccountBar();
    });
  }

  if (authForm) {
    authForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAuthError("");

      const email = (authEmailInput && authEmailInput.value.trim()) || "";
      const password = (authPasswordInput && authPasswordInput.value) || "";
      const name = (authNameInput && authNameInput.value.trim()) || "";

      if (authMode === "signup" && !name) {
        setAuthError("이름을 입력해 주세요.");
        return;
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
      try {
        if (authMode === "signup") {
          const data = await signUpWithEmail({ name, email, password });
          if (data && data.session && data.user) {
            state.currentUser = data.user;
            writeStorage(STORAGE_KEYS.guestMode, "0");
            if (authPasswordInput) authPasswordInput.value = "";
            closeAuthOverlay();
            showToast(`${name}님, 환영합니다!`);
            if (callbacks && callbacks.onSignedIn) {
              await callbacks.onSignedIn(data.user);
            } else {
              updateAccountBar();
            }
          } else {
            setAuthMode("login");
            setAuthError("가입이 완료되었습니다! 이메일 인증 링크를 누른 뒤 로그인해 주세요.", true);
          }
        } else {
          const data = await signInWithEmail({ email, password });
          if (data && data.user) {
            state.currentUser = data.user;
            writeStorage(STORAGE_KEYS.guestMode, "0");
            if (authPasswordInput) authPasswordInput.value = "";
            closeAuthOverlay();
            showToast(`${getUserDisplayName(data.user)}님, 반갑습니다!`);
            if (callbacks && callbacks.onSignedIn) {
              await callbacks.onSignedIn(data.user);
            } else {
              updateAccountBar();
            }
          }
        }
      } catch (err) {
        setAuthError(translateAuthError(err));
      } finally {
        if (authSubmitBtn) authSubmitBtn.disabled = false;
      }
    });
  }

  async function initAuth() {
    const sb = await getSupabase();
    if (!sb) {
      // 오프라인 등 Supabase SDK 로드 실패 시 둘러보기 모드로 안전 진행
      updateAccountBar();
      return;
    }

    const { data } = await sb.auth.getSession();
    const user = data && data.session ? data.session.user : null;

    if (user) {
      state.currentUser = user;
      closeAuthOverlay();
      if (callbacks && callbacks.onSignedIn) {
        await callbacks.onSignedIn(user);
      } else {
        updateAccountBar();
      }
    } else {
      state.currentUser = null;
      updateAccountBar();
      openAuthOverlay("signup");
    }

    sb.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT") {
        if (!isHandlingSignOut && state.currentUser) {
          state.currentUser = null;
          if (callbacks && callbacks.onSignedOut) {
            callbacks.onSignedOut();
          } else {
            updateAccountBar();
          }
        }
      } else if (event === "SIGNED_IN" && session && session.user) {
        if (!state.currentUser || state.currentUser.id !== session.user.id) {
          state.currentUser = session.user;
          closeAuthOverlay();
          if (callbacks && callbacks.onSignedIn) {
            await callbacks.onSignedIn(session.user);
          } else {
            updateAccountBar();
          }
        }
      }
    });
  }

  return {
    initAuth,
    openAuthOverlay,
    closeAuthOverlay,
    updateAccountBar,
    signOut
  };
}
