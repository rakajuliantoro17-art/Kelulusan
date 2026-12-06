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
})();