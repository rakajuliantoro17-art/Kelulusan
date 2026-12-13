(() => {
"use strict";

const $ = id => document.getElementById(id);
const keys = {
  access: "pintuku_external_access",
  refresh: "pintuku_external_refresh",
  verifier: "pintuku_oauth_verifier",
  state: "pintuku_oauth_state"
};
let cfg = null;
let mode = "signup";

function notice(message, type = "info") {
  const el = $("accountNotice");
  el.textContent = message;
  el.className = "ha-account-notice" + (type === "error" ? " is-error" : "");
  el.hidden = false;
}
function clearNotice() { $("accountNotice").hidden = true; }
function clearOAuthAttempt() {
  sessionStorage.removeItem(keys.verifier);
  sessionStorage.removeItem(keys.state);
}
function clearSession() {
  sessionStorage.removeItem(keys.access);
  sessionStorage.removeItem(keys.refresh);
  clearOAuthAttempt();
}
function saveSession(data) {
  if (data && typeof data.access_token === "string" && data.access_token) {
    sessionStorage.setItem(keys.access, data.access_token);
  }
  if (data && typeof data.refresh_token === "string" && data.refresh_token) {
    sessionStorage.setItem(keys.refresh, data.refresh_token);
  }
}
function b64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
}
function randomToken(size = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(size)));
}
async function challenge(verifier) {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}
async function authFetch(path, body, method = "POST", accessToken = null) {
  const headers = { apikey: cfg.publishableKey, "Content-Type": "application/json", Accept: "application/json" };
  if (accessToken) headers.Authorization = "Bearer " + accessToken;
  const r = await fetch(cfg.supabaseUrl + "/auth/v1/" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store"
  });
  let d = {};
  try { d = await r.json(); } catch (_) {}
  if (!r.ok) throw new Error(d.msg || d.message || d.error_description || "Autentikasi gagal diproses.");
  return d;
}
async function refreshSession() {
  const refreshToken = sessionStorage.getItem(keys.refresh);
  if (!refreshToken) throw new Error("Sesi berakhir. Silakan masuk kembali.");
  try {
    const data = await authFetch("token?grant_type=refresh_token", { refresh_token: refreshToken });
    saveSession(data);
    if (!data.access_token) throw new Error("Token baru tidak diterima.");
    return data;
  } catch (error) {
    clearSession();
    throw error;
  }
}
async function apiProfile(method = "GET", body = null, allowRefresh = true) {
  const token = sessionStorage.getItem(keys.access);
  if (!token) throw new Error("Sesi tidak ditemukan. Silakan masuk kembali.");
  const headers = { Accept: "application/json", Authorization: "Bearer " + token };
  if (body) headers["Content-Type"] = "application/json";
  const r = await fetch("/api/humas-account?op=profile", {
    method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store"
  });
  let d = {};
  try { d = await r.json(); } catch (_) {}
  if (r.status === 401 && allowRefresh && sessionStorage.getItem(keys.refresh)) {
    await refreshSession();
    return apiProfile(method, body, false);
  }
  if (r.status === 401) clearSession();
  if (!r.ok) throw new Error(d.message || "Profil belum dapat dimuat.");
  return d.data;
}
function show(view) {
  $("authView").hidden = view !== "auth";
  $("profileView").hidden = view !== "profile";
  $("completeView").hidden = view !== "complete";
}
function setMode(next) {
  mode = next;
  $("tabSignup").classList.toggle("is-active", mode === "signup");
  $("tabSignin").classList.toggle("is-active", mode === "signin");
  $("nameField").hidden = mode !== "signup";
  $("emailSubmit").textContent = mode === "signup" ? "Buat akun" : "Masuk";
  $("emailForm").elements.password.autocomplete = mode === "signup" ? "new-password" : "current-password";
  $("emailForm").elements.full_name.required = mode === "signup";
}
function applyProfile(profile, user) {
  const f = $("profileForm");
  f.reset();
  if (profile) for (const [key, value] of Object.entries(profile)) {
    if (f.elements[key]) f.elements[key].value = value ?? "";
  }
  if (!profile) {
    f.elements.full_name.value = user.user_metadata?.full_name || user.user_metadata?.name || "";
    f.elements.phone.value = user.phone || "";
  }
  toggleProfileFields();
}
function toggleProfileFields() {
  const type = $("profileForm").elements.account_type.value;
  $("graduationField").hidden = type !== "alumni";
  $("profileForm").elements.graduation_year.required = type === "alumni";
  $("organizationField").hidden = !["partner", "committee"].includes(type);
  $("profileForm").elements.organization_name.required = ["partner", "committee"].includes(type);
}
function showAccountStatus(profile) {
  const status = profile.access_status || "pending_review";
  $("completeTitle").textContent = status === "approved" ? "Profil disetujui"
    : status === "rejected" ? "Profil memerlukan pemeriksaan ulang"
    : "Profil tersimpan — menunggu verifikasi";
  $("completeText").textContent = status === "approved"
    ? "Profil Anda telah disetujui untuk layanan eksternal yang memang dibuka sekolah. Persetujuan ini tidak memberikan peran internal PINTUKU."
    : status === "rejected"
      ? "Profil Anda belum disetujui. Silakan hubungi HUMAS SMAN 1 Sooko untuk informasi tindak lanjut."
      : "Data profil Anda tersimpan dan menunggu pemeriksaan HUMAS. Kelengkapan profil maupun verifikasi email tidak otomatis memberikan akses layanan atau peran internal.";
  show("complete");
}
async function loadProfile() {
  const data = await apiProfile();
  if (data.profile && data.profile.profile_status === "complete") {
    showAccountStatus(data.profile);
    return;
  }
  applyProfile(data.profile, data.user || {});
  show("profile");
  if (data.profile) notice("Profil tersimpan. Lengkapi kembali data bila masih ada informasi yang belum tepat.");
}
async function google() {
  clearNotice();
  clearOAuthAttempt();
  const verifier = randomToken(48);
  const state = randomToken(32);
  sessionStorage.setItem(keys.verifier, verifier);
  sessionStorage.setItem(keys.state, state);
  try {
    const codeChallenge = await challenge(verifier);
    const redirect = new URL(location.origin + "/humas/akun");
    redirect.searchParams.set("oauth_state", state);
    const url = new URL(cfg.supabaseUrl + "/auth/v1/authorize");
    url.searchParams.set("provider", "google");
    url.searchParams.set("apikey", cfg.publishableKey);
    url.searchParams.set("redirect_to", redirect.toString());
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "s256");
    location.assign(url.toString());
  } catch (error) {
    clearOAuthAttempt();
    throw error;
  }
}
async function handleCallback() {
  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (!code) {
    if (oauthError) {
      clearOAuthAttempt();
      history.replaceState({}, document.title, url.pathname);
      throw new Error("Login Google tidak berhasil. Silakan coba kembali.");
    }
    return false;
  }

  const expectedState = sessionStorage.getItem(keys.state);
  const returnedState = url.searchParams.get("oauth_state");
  const verifier = sessionStorage.getItem(keys.verifier);
  // Consume one-time state and verifier before exchanging the authorization code.
  clearOAuthAttempt();
  if (!expectedState || !returnedState || expectedState !== returnedState || !verifier) {
    history.replaceState({}, document.title, url.pathname);
    throw new Error("Validasi keamanan login Google gagal. Silakan ulangi proses masuk.");
  }

  try {
    const data = await authFetch("token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
    saveSession(data);
    history.replaceState({}, document.title, url.pathname);
    return true;
  } catch (error) {
    clearSession();
    history.replaceState({}, document.title, url.pathname);
    throw error;
  }
}
async function submitEmail(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("emailSubmit");
  button.disabled = true;
  clearNotice();
  try {
    const email = form.elements.email.value.trim().toLowerCase();
    const password = form.elements.password.value;
    if (mode === "signup") {
      const data = await authFetch("signup", {
        email, password, data: { full_name: form.elements.full_name.value.trim() }
      });
      if (data.access_token) {
        saveSession(data);
        await loadProfile();
      } else {
        setMode("signin");
        notice("Pendaftaran diterima. Periksa email untuk verifikasi, lalu masuk kembali.");
      }
    } else {
      const data = await authFetch("token?grant_type=password", { email, password });
      saveSession(data);
      await loadProfile();
    }
  } catch (error) {
    notice(error.message, "error");
  } finally {
    button.disabled = false;
  }
}
async function saveProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  clearNotice();
  try {
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    payload.consent_terms = formData.get("consent_terms") === "on";
    payload.graduation_year = String(payload.graduation_year || "");
    const data = await apiProfile("POST", payload);
    showAccountStatus(data.profile || { access_status: "pending_review" });
  } catch (error) {
    notice(error.message, "error");
  } finally {
    button.disabled = false;
  }
}
async function signout() {
  const token = sessionStorage.getItem(keys.access);
  try {
    if (cfg && token) {
      await authFetch("logout", undefined, "POST", token);
    }
  } catch (_) {
    // Local credentials are cleared even when remote revocation cannot be confirmed.
  } finally {
    clearSession();
    show("auth");
    notice("Sesi lokal telah dihapus. Jika server tidak dapat dijangkau, sesi penyedia mungkin tetap aktif sampai kedaluwarsa.");
  }
}
async function init() {
  try {
    const response = await fetch("/api/humas-account?op=config", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.data) throw new Error("Konfigurasi autentikasi belum tersedia.");
    cfg = data.data;
    const returned = await handleCallback();
    if (returned || sessionStorage.getItem(keys.access)) {
      await loadProfile();
    } else if (sessionStorage.getItem(keys.refresh)) {
      await refreshSession();
      await loadProfile();
    } else {
      show("auth");
    }
  } catch (error) {
    show("auth");
    notice(error.message, "error");
  }
}
function bind() {
  $("googleBtn").addEventListener("click", () => google().catch(error => notice(error.message, "error")));
  $("tabSignup").addEventListener("click", () => setMode("signup"));
  $("tabSignin").addEventListener("click", () => setMode("signin"));
  $("emailForm").addEventListener("submit", submitEmail);
  $("profileForm").addEventListener("submit", saveProfile);
  $("profileForm").elements.account_type.addEventListener("change", toggleProfileFields);
  $("signoutBtn").addEventListener("click", signout);
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { bind(); setMode("signup"); init(); }, { once: true });
} else {
  bind();
  setMode("signup");
  init();
}
})();