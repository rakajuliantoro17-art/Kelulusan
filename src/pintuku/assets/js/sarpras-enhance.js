/* SARPRASIN: counter KPI beranimasi, sparkline + tooltip, dan rail sidebar yang bisa diciutkan.
   Semua peningkatan progresif: tanpa data nyata, tidak ada angka/seri yang dibuat-buat. */
(function () {
  "use strict";
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 1. Counter KPI ---------- */
  // Hanya teks berformat "[awalan]angka[,desimal][akhiran]" dengan tepat satu angka (format id-ID).
  var NUM = /^(\D*?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(\s*(?:%|[A-Za-z]{0,6}))$/;
  var KPI_SEL = ".sp-kpi-value, .sp-public-kpi strong, .sp-ex-kpi strong, [data-count]";
  function parse(text) {
    var m = NUM.exec(String(text || "").trim());
    if (!m) return null;
    var dec = m[3] ? m[3].length : 0;
    return { pre: m[1], val: parseFloat(m[2].replace(/\./g, "") + (m[3] ? "." + m[3] : "")), dec: dec, suf: m[4] };
  }
  function fmt(n, p) {
    return p.pre + n.toLocaleString("id-ID", { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) + p.suf;
  }
  var busy = new WeakSet();
  function animate(node) {
    if (busy.has(node)) return;
    var text = node.textContent, p = parse(text);
    if (!p || node.dataset.counted === text) return;
    node.dataset.counted = text;
    if (reduce || p.val === 0) return;
    busy.add(node);
    node.setAttribute("aria-label", text.trim());
    var t0 = performance.now(), dur = Math.min(1400, 600 + Math.log10(p.val + 1) * 220);
    (function tick(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.textContent = fmt(p.val * e, p);
      if (k < 1) requestAnimationFrame(tick);
      else { node.textContent = text; setTimeout(function () { busy.delete(node); }, 0); }
    })(t0);
  }
  function startCounters() {
    var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { animate(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.3 }) : null;
    function visit(n) { if (io) io.observe(n); else animate(n); }
    document.querySelectorAll(KPI_SEL).forEach(visit);
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        var t = m.target.nodeType === 3 ? m.target.parentElement : m.target;
        if (!t || !t.closest) return;
        var k = t.closest(KPI_SEL);
        if (k && !busy.has(k)) { delete k.dataset.counted; visit(k); }
        if (m.addedNodes) m.addedNodes.forEach(function (a) { if (a.nodeType === 1) { if (a.matches(KPI_SEL)) visit(a); a.querySelectorAll(KPI_SEL).forEach(visit); } });
      });
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- 2. Sparkline + tooltip ---------- */
  // data-spark='[{"l":"Jan","v":12},{"l":"Feb","v":15}]' atau window.SarprasSpark.render(el, points, opts)
  var NS = "http://www.w3.org/2000/svg";
  var tip;
  function tipEl() {
    if (!tip) { tip = document.createElement("div"); tip.className = "sa-tip"; tip.setAttribute("role", "tooltip"); tip.hidden = true; document.body.appendChild(tip); }
    return tip;
  }
  function svg(name, attrs) { var n = document.createElementNS(NS, name); for (var k in attrs) n.setAttribute(k, attrs[k]); return n; }
  function render(host, points, opts) {
    opts = opts || {};
    points = (points || []).filter(function (p) { return p && isFinite(p.v); });
    host.replaceChildren();
    if (points.length < 2) return false;
    var W = 120, H = 32, pad = 3, min = Math.min.apply(null, points.map(function (p) { return p.v; })), max = Math.max.apply(null, points.map(function (p) { return p.v; }));
    var span = max - min || 1, step = (W - pad * 2) / (points.length - 1);
    var xy = points.map(function (p, i) { return [pad + i * step, H - pad - ((p.v - min) / span) * (H - pad * 2)]; });
    var s = svg("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", class: "sa-spark", role: "img", tabindex: "0",
      "aria-label": (opts.label || "Tren") + ": " + points.map(function (p) { return (p.l || "") + " " + p.v; }).join(", ") });
    s.appendChild(svg("path", { class: "sa-spark-area", d: "M" + xy[0][0] + "," + H + " L" + xy.map(function (q) { return q[0] + "," + q[1]; }).join(" L") + " L" + xy[xy.length - 1][0] + "," + H + " Z" }));
    s.appendChild(svg("polyline", { class: "sa-spark-line", points: xy.map(function (q) { return q.join(","); }).join(" ") }));
    var dot = svg("circle", { class: "sa-spark-dot", r: "2.6", cx: xy[xy.length - 1][0], cy: xy[xy.length - 1][1] });
    s.appendChild(dot);
    var cur = points.length - 1;
    function show(i, ev) {
      cur = Math.max(0, Math.min(points.length - 1, i));
      dot.setAttribute("cx", xy[cur][0]); dot.setAttribute("cy", xy[cur][1]);
      var t = tipEl(), p = points[cur], u = opts.unit || "";
      t.textContent = (p.l ? p.l + ": " : "") + Number(p.v).toLocaleString("id-ID") + u;
      t.hidden = false;
      var r = s.getBoundingClientRect(), x = r.left + (xy[cur][0] / W) * r.width, y = r.top;
      var w = t.offsetWidth;
      t.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + "px";
      t.style.top = Math.max(8, y - t.offsetHeight - 8) + "px";
    }
    function hide() { tipEl().hidden = true; dot.setAttribute("cx", xy[points.length - 1][0]); dot.setAttribute("cy", xy[points.length - 1][1]); }
    function idx(ev) { var r = s.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX); return Math.round(((cx - r.left) / r.width * W - pad) / step); }
    s.addEventListener("pointermove", function (e) { show(idx(e)); });
    s.addEventListener("pointerdown", function (e) { show(idx(e)); });
    s.addEventListener("pointerleave", hide);
    s.addEventListener("focus", function () { show(points.length - 1); });
    s.addEventListener("blur", hide);
    s.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { e.preventDefault(); show(cur - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); show(cur + 1); }
      else if (e.key === "Escape") hide();
    });
    host.appendChild(s);
    return true;
  }
  function scanSparks(root) {
    (root.querySelectorAll ? root.querySelectorAll("[data-spark]") : []).forEach(function (h) {
      if (h.dataset.sparkDone === h.dataset.spark) return;
      h.dataset.sparkDone = h.dataset.spark;
      try { render(h, JSON.parse(h.dataset.spark).map(function (p) { return { l: p.l, v: Number(p.v) }; }), { unit: h.dataset.sparkUnit, label: h.dataset.sparkLabel }); } catch (e) { /* data rusak: abaikan */ }
    });
  }
  window.SarprasSpark = { render: render, scan: function () { scanSparks(document); } };

  /* ---------- 3. Rail sidebar ---------- */
  function setupRail() {
    var side = document.getElementById("spSidebar");
    var burger = document.querySelector(".sp-burger");
    var shell = document.querySelector(".sp-shell");
    if (!side || !burger || !shell) return;
    if (!side.querySelector(".sa-rail-toggle")) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "sa-rail-toggle";
      b.innerHTML = '<span class="sa-rail-ico" aria-hidden="true">«</span><span class="sa-rail-txt">Ciutkan menu</span>';
      b.addEventListener("click", function () { burger.click(); });
      side.appendChild(b);
    }
    function sync() {
      var rail = shell.classList.contains("is-collapsed");
      var tb = side.querySelector(".sa-rail-toggle");
      if (tb) { tb.setAttribute("aria-label", rail ? "Perluas menu" : "Ciutkan menu"); tb.querySelector(".sa-rail-ico").textContent = rail ? "»" : "«"; tb.title = rail ? "Perluas menu" : ""; }
      side.querySelectorAll(".sa-group-head, .sp-item").forEach(function (a) {
        var l = a.querySelector(".sa-label, .sp-item-label");
        if (l) { if (rail) a.setAttribute("data-tip", l.textContent.trim()); else a.removeAttribute("data-tip"); }
      });
    }
    // Di mode rail, grup bersubmenu membuka sidebar lebih dulu.
    side.addEventListener("click", function (e) {
      var h = e.target.closest("button.sa-group-head");
      if (h && shell.classList.contains("is-collapsed")) { e.stopImmediatePropagation(); burger.click(); h.parentElement.classList.add("is-open"); h.setAttribute("aria-expanded", "true"); }
    }, true);
    new MutationObserver(sync).observe(shell, { attributes: true, attributeFilter: ["class"] });
    new MutationObserver(function () { sync(); }).observe(side, { childList: true });
    sync();
  }

  function boot() {
    startCounters(); scanSparks(document);
    new MutationObserver(function () { scanSparks(document); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-spark"] });
    setTimeout(setupRail, 80);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true }); else boot();
})();
