(() => {
  "use strict";

  const date = document.getElementById("haAdminDate");
  const day = document.getElementById("haAdminDay");
  if (date && day) {
    const now = new Date();
    date.textContent = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric" }).format(now);
    day.textContent = new Intl.DateTimeFormat("id-ID", { weekday: "long" }).format(now);
  }

  const sidebar = document.getElementById("haSidebar");
  const menu = document.getElementById("haMenuToggle");
  const backdrop = document.getElementById("haSidebarBackdrop");
  const isMobile = () => window.matchMedia("(max-width: 900px)").matches;
  const focusableInSidebar = () => sidebar
    ? [...sidebar.querySelectorAll('a[href], button:not([disabled]), summary, input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((element) => element.getClientRects().length > 0)
    : [];

  const closeMenu = (restoreFocus = false) => {
    if (!sidebar || !menu) return;
    sidebar.classList.remove("is-open");
    menu.setAttribute("aria-expanded", "false");
    menu.setAttribute("aria-label", "Buka navigasi");
    if (backdrop) {
      backdrop.classList.remove("is-visible");
      backdrop.setAttribute("aria-hidden", "true");
    }
    if (restoreFocus && isMobile()) menu.focus({ preventScroll: true });
  };

  const openMenu = () => {
    if (!sidebar || !menu) return;
    sidebar.classList.add("is-open");
    menu.setAttribute("aria-expanded", "true");
    menu.setAttribute("aria-label", "Tutup navigasi");
    if (backdrop) {
      backdrop.classList.add("is-visible");
      backdrop.setAttribute("aria-hidden", "false");
    }
    const first = focusableInSidebar()[0];
    if (first && isMobile()) first.focus({ preventScroll: true });
  };

  if (sidebar && menu) {
    menu.addEventListener("click", () => {
      if (sidebar.classList.contains("is-open")) closeMenu(true);
      else openMenu();
    });
    if (backdrop) backdrop.addEventListener("click", () => closeMenu(false));

    document.addEventListener("keydown", (event) => {
      if (!sidebar.classList.contains("is-open") || !isMobile()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key === "Tab") {
        const items = focusableInSidebar();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    document.addEventListener("click", (event) => {
      if (isMobile() && sidebar.classList.contains("is-open") &&
          !sidebar.contains(event.target) && !menu.contains(event.target)) closeMenu(false);
    });
    window.addEventListener("resize", () => { if (!isMobile()) closeMenu(false); });
  }

  const navLinks = [...document.querySelectorAll(".ha-nav a[href^='#']")];
  const targets = navLinks
    .map((link) => document.getElementById(decodeURIComponent(link.getAttribute("href").slice(1))))
    .filter(Boolean);

  const setActive = (targetId) => {
    navLinks.forEach((link) => {
      const active = link.getAttribute("href") === "#" + targetId;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  };

  navLinks.forEach((link) => link.addEventListener("click", () => {
    setActive(link.getAttribute("href").slice(1));
    closeMenu(true);
  }));

  if ("IntersectionObserver" in window && targets.length) {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: "-18% 0px -68% 0px", threshold: [0, .15, .35, .6] });
    targets.forEach((target) => observer.observe(target));
  }

  document.querySelectorAll("[data-account-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-account-filter]").forEach((item) => {
        item.classList.remove("is-selected");
        item.setAttribute("aria-pressed", "false");
      });
      button.classList.add("is-selected");
      button.setAttribute("aria-pressed", "true");
    });
  });

  // External account review — authenticated by the existing HUMAS session.
  const reviewState = { profiles: [], filter: "pending", busy: false, pendingDecision: null };
  const reviewKeys = { access: "pintuku_humas_access", refresh: "pintuku_humas_refresh" };
  const reviewEl = (id) => document.getElementById(id);
  const reviewSession = () => ({
    access: sessionStorage.getItem(reviewKeys.access),
    refresh: sessionStorage.getItem(reviewKeys.refresh)
  });
  const saveReviewSession = (data) => {
    if (data.access_token) sessionStorage.setItem(reviewKeys.access, data.access_token);
    if (data.refresh_token) sessionStorage.setItem(reviewKeys.refresh, data.refresh_token);
  };
  const clearReviewSession = () => {
    sessionStorage.removeItem(reviewKeys.access);
    sessionStorage.removeItem(reviewKeys.refresh);
  };
  const reviewEscape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const reviewDate = (value) => {
    if (!value) return "—";
    const dateValue = new Date(value);
    return Number.isNaN(dateValue.getTime())
      ? "—"
      : new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(dateValue);
  };
  function reviewNotice(message, type = "info") {
    const node = reviewEl("haReviewNotice");
    if (!node) return;
    node.textContent = message;
    node.className = "ha-review-notice" + (type === "error" ? " is-error" : type === "success" ? " is-success" : "");
    node.hidden = false;
  }
  function showReviewLogin(message, type = "info") {
    if (reviewEl("haReviewLogin")) reviewEl("haReviewLogin").hidden = false;
    if (reviewEl("haReviewWorkspace")) reviewEl("haReviewWorkspace").hidden = true;
    if (message) reviewNotice(message, type);
  }
  function showReviewWorkspace(email) {
    if (reviewEl("haReviewLogin")) reviewEl("haReviewLogin").hidden = true;
    if (reviewEl("haReviewWorkspace")) reviewEl("haReviewWorkspace").hidden = false;
    if (reviewEl("haReviewIdentity")) reviewEl("haReviewIdentity").textContent = email || "Sesi HUMAS aktif";
  }
  async function reviewFetch(url, method = "GET", body = null, token = null) {
    const headers = { Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(url, {
      method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store"
    });
    let data = {};
    try { data = await response.json(); } catch (_) {}
    return { response, data };
  }
  async function refreshReviewSession() {
    const current = reviewSession();
    if (!current.refresh) return false;
    const result = await reviewFetch("/api/humas?op=refresh", "POST", { refresh_token: current.refresh });
    if (!result.response.ok || !result.data.data) return false;
    saveReviewSession(result.data.data);
    return true;
  }
  async function reviewApi(op, method = "GET", body = null, retry = true) {
    const current = reviewSession();
    if (!current.access) throw Object.assign(new Error("Sesi HUMAS belum tersedia. Silakan masuk."), { status: 401 });
    let result = await reviewFetch("/api/humas-account?op=" + encodeURIComponent(op), method, body, current.access);
    if (result.response.status === 401 && retry && await refreshReviewSession()) {
      return reviewApi(op, method, body, false);
    }
    if (!result.response.ok) {
      const error = new Error(result.data.message || "Permintaan peninjauan tidak dapat diproses.");
      error.status = result.response.status;
      error.code = result.data.error || "review_request_failed";
      throw error;
    }
    return result.data.data || {};
  }
  async function loginReview(email, password) {
    const result = await reviewFetch("/api/humas?op=login", "POST", { email, password });
    if (!result.response.ok || !result.data.data) {
      throw new Error(result.data.message || "Email atau kata sandi tidak sesuai.");
    }
    saveReviewSession(result.data.data);
    return result.data.data.user || {};
  }
  function renderReviewQueue() {
    const body = reviewEl("haReviewRows");
    if (!body) return;
    const query = (reviewEl("haAccountSearch")?.value || "").trim().toLocaleLowerCase("id-ID");
    const profiles = reviewState.profiles.filter((profile) => {
      const haystack = [
        profile.full_name, profile.account_type, profile.phone, profile.city,
        profile.province, profile.organization_name, profile.school_relationship
      ].join(" ").toLocaleLowerCase("id-ID");
      return !query || haystack.includes(query);
    });
    reviewEl("haPendingCount").textContent = String(reviewState.profiles.length);
    reviewEl("haReviewSummary").textContent = profiles.length + " dari " + reviewState.profiles.length + " akun menunggu peninjauan";
    if (!profiles.length) {
      body.innerHTML = '<tr><td colspan="6"><div class="ha-table-empty"><b>' +
        (query ? "Tidak ada akun yang cocok" : "Antrean peninjauan kosong") +
        '</b><span>' + (query ? "Ubah kata kunci pencarian." : "Belum ada akun eksternal yang menunggu keputusan.") +
        '</span></div></td></tr>';
      return;
    }
    const typeLabels = { alumni: "Alumni", partner: "Mitra", committee: "Komite", public: "Masyarakat" };
    body.innerHTML = profiles.map((profile) => {
      const origin = [profile.school_relationship, profile.organization_name, profile.city, profile.province].filter(Boolean).join(" · ") || "—";
      return '<tr><td><strong>' + reviewEscape(profile.full_name) + '</strong><small>' +
        reviewEscape(profile.user_id) + '</small></td><td>' +
        reviewEscape(typeLabels[profile.account_type] || profile.account_type) +
        '</td><td>' + reviewEscape(profile.phone || "—") +
        '</td><td>' + reviewEscape(origin) +
        '</td><td>' + reviewDate(profile.created_at) +
        '</td><td><div class="ha-review-row-actions"><button type="button" class="ha-review-approve" data-review-action="approve" data-user-id="' +
        reviewEscape(profile.user_id) + '">Setujui</button><button type="button" class="ha-review-reject" data-review-action="reject" data-user-id="' +
        reviewEscape(profile.user_id) + '">Tolak</button></div></td></tr>';
    }).join("");
  }
  async function loadReviewQueue() {
    if (reviewState.busy) return;
    reviewState.busy = true;
    const refreshButton = reviewEl("haReviewRefresh");
    if (refreshButton) refreshButton.disabled = true;
    try {
      reviewNotice("Memeriksa sesi dan kewenangan reviewer…");
      const data = await reviewApi("review-queue");
      reviewState.profiles = Array.isArray(data.profiles) ? data.profiles : [];
      const kpi = reviewEl("haKpiPendingAccounts");
      if (kpi) kpi.textContent = reviewState.profiles.length.toLocaleString("id-ID");
      const caption = reviewEl("haKpiPendingCaption");
      if (caption) caption.textContent = "Akun menunggu peninjauan";
      showReviewWorkspace();
      renderReviewQueue();
      reviewNotice("Antrean berhasil dimuat. Setiap keputusan akan dicatat oleh server.", "success");
    } catch (error) {
      const kpi = reviewEl("haKpiPendingAccounts");
      if (kpi) kpi.textContent = "—";
      if (error.status === 403) {
        clearReviewSession();
        showReviewLogin("Akun ini belum memiliki kewenangan reviewer HUMAS. Hubungi administrator untuk penetapan role.", "error");
      } else if (error.status === 401) {
        clearReviewSession();
        showReviewLogin("Sesi tidak valid atau telah berakhir. Silakan masuk kembali.", "error");
      } else {
        showReviewLogin(error.message || "Layanan peninjauan belum tersedia. Periksa kembali setelah konfigurasi server siap.", "error");
      }
    } finally {
      reviewState.busy = false;
      if (refreshButton) refreshButton.disabled = false;
    }
  }
  function openReviewDecision(button) {
    const decision = button.dataset.reviewAction;
    const userId = button.dataset.userId;
    if (!["approve", "reject"].includes(decision) || !userId) return;
    const profile = reviewState.profiles.find((item) => item.user_id === userId);
    const dialog = reviewEl("haReviewDecisionDialog");
    if (!profile || !dialog || typeof dialog.showModal !== "function") return;
    reviewState.pendingDecision = { decision, userId, fullName: profile.full_name };
    reviewEl("haReviewDecisionTitle").textContent = decision === "approve" ? "Setujui akun eksternal" : "Tolak akun eksternal";
    reviewEl("haReviewDecisionDescription").textContent =
      "Akun: " + profile.full_name + ". Keputusan akan disimpan oleh server dan dicatat dalam riwayat audit.";
    reviewEl("haReviewDecisionNote").value = "";
    reviewEl("haReviewDecisionSubmit").textContent = decision === "approve" ? "Setujui akun" : "Tolak akun";
    dialog.showModal();
  }
  async function submitReviewDecision(event) {
    event.preventDefault();
    if (!reviewState.pendingDecision || reviewState.busy) return;
    const submit = reviewEl("haReviewDecisionSubmit");
    const { decision, userId } = reviewState.pendingDecision;
    const note = reviewEl("haReviewDecisionNote").value.slice(0, 1000);
    submit.disabled = true;
    try {
      await reviewApi("review", "POST", { target_user_id: userId, decision, note });
      reviewEl("haReviewDecisionDialog").close();
      reviewState.pendingDecision = null;
      reviewNotice("Keputusan berhasil disimpan dan dicatat dalam audit.", "success");
      await loadReviewQueue();
    } catch (error) {
      reviewNotice(error.message || "Keputusan belum dapat disimpan.", "error");
    } finally {
      submit.disabled = false;
    }
  }

  const reviewLoginForm = reviewEl("haReviewLoginForm");
  if (reviewLoginForm) {
    reviewLoginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = reviewEl("haReviewLoginButton");
      const form = event.currentTarget;
      const values = new FormData(form);
      button.disabled = true;
      try {
        const user = await loginReview(String(values.get("email") || "").trim(), String(values.get("password") || ""));
        await loadReviewQueue();
        if (reviewEl("haReviewIdentity")) reviewEl("haReviewIdentity").textContent = user.email || "Sesi HUMAS aktif";
      } catch (error) {
        clearReviewSession();
        showReviewLogin(error.message || "Tidak dapat masuk ke ruang peninjauan.", "error");
      } finally {
        form.reset();
        button.disabled = false;
      }
    });
  }
  reviewEl("haReviewDecisionForm")?.addEventListener("submit", submitReviewDecision);
  reviewEl("haReviewDecisionClose")?.addEventListener("click", () => reviewEl("haReviewDecisionDialog")?.close());
  reviewEl("haReviewDecisionCancel")?.addEventListener("click", () => reviewEl("haReviewDecisionDialog")?.close());
  reviewEl("haReviewRefresh")?.addEventListener("click", loadReviewQueue);
  reviewEl("haReviewLogout")?.addEventListener("click", () => {
    clearReviewSession();
    reviewState.profiles = [];
    if (reviewEl("haKpiPendingAccounts")) reviewEl("haKpiPendingAccounts").textContent = "—";
    showReviewLogin("Anda telah keluar dari ruang peninjauan.");
  });
  reviewEl("haAccountSearch")?.addEventListener("input", renderReviewQueue);
  reviewEl("haReviewRows")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-review-action]");
    if (button) openReviewDecision(button);
  });

  if (reviewEl("haReviewLoginForm")) {
    const current = reviewSession();
    if (current.access || current.refresh) loadReviewQueue();
  }

})();