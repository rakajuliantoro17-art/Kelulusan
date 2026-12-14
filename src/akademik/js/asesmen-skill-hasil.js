(function () {
    "use strict";
    var API = "/api/akademik?op=digital-skill-assessment";
    var DOM = ["information", "safety", "productivity", "design", "video", "ai", "coding", "collaboration"];
    var $ = function (id) { return document.getElementById(id); };
    var rows = [];

    function token() {
        return window.AdminAuth && typeof window.AdminAuth.getToken === "function" ? window.AdminAuth.getToken() : "";
    }
    function status(msg, err) { var s = $("ahStatus"); s.textContent = msg; s.classList.toggle("is-error", !!err); }
    function td(text) { var c = document.createElement("td"); c.textContent = text; return c; }
    function avg(list) { return list.length ? (list.reduce(function (a, b) { return a + b; }, 0) / list.length) : 0; }

    function csvCell(v) {
        var t = String(v == null ? "" : v);
        // Cegah formula injection saat dibuka di spreadsheet.
        if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
        return '"' + t.replace(/"/g, '""') + '"';
    }

    function render() {
        var tb = document.querySelector("#ahTabel tbody"), tf = document.querySelector("#ahTabel tfoot");
        tb.textContent = ""; tf.textContent = "";
        rows.forEach(function (r) {
            var tr = document.createElement("tr");
            tr.appendChild(td(r.student_name)); tr.appendChild(td(r.class_name));
            DOM.forEach(function (d) { tr.appendChild(td((r.domain_scores || {})[d])); });
            tr.appendChild(td(r.knowledge_correct + "/4"));
            tr.appendChild(td(((r.answers || {}).firstPriority) || ""));
            tb.appendChild(tr);
        });
        if (rows.length) {
            var f = document.createElement("tr");
            f.appendChild(td("Rata-rata")); f.appendChild(td(""));
            DOM.forEach(function (d) { f.appendChild(td(avg(rows.map(function (r) { return Number((r.domain_scores || {})[d]) || 0; })).toFixed(2))); });
            f.appendChild(td(avg(rows.map(function (r) { return r.knowledge_correct; })).toFixed(1) + "/4"));
            f.appendChild(td(""));
            tf.appendChild(f);
        }
        $("ahTabel").hidden = !rows.length;
        $("ahCsv").disabled = !rows.length;
        $("ahRingkas").textContent = "";
        var sp = document.createElement("span"); sp.textContent = rows.length + " responden"; $("ahRingkas").appendChild(sp);
    }

    function fillKelas() {
        var sel = $("ahKelas"), cur = sel.value;
        var kelas = Array.from(new Set(rows.map(function (r) { return r.class_name; }))).sort();
        if (sel.options.length <= 1) {
            kelas.forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = k; sel.appendChild(o); });
            sel.value = cur;
        }
    }

    async function load() {
        status("Memuat data...");
        try {
            var kelas = $("ahKelas").value;
            var res = await fetch(API + (kelas ? "&kelas=" + encodeURIComponent(kelas) : ""), { headers: { Authorization: "Bearer " + token() } });
            var data = await res.json().catch(function () { return {}; });
            if (!res.ok || !data.success) { rows = []; render(); status(data.message || "Gagal memuat data.", true); return; }
            rows = data.data || [];
            fillKelas(); render();
            status("Tahun ajaran " + data.tahun + " · cakupan: " + (data.scope === "semua" ? "semua kelas" : "kelas penugasan") + ".");
        } catch (e) { status("Tidak dapat terhubung ke server.", true); }
    }

    function csv() {
        var head = ["NIS", "Nama", "Kelas", "Tahun ajaran"].concat(DOM).concat(["Pemahaman (0-4)", "Perangkat", "Internet", "Minat", "Prioritas", "Kepercayaan diri", "Kendala", "Cara belajar", "Waktu kirim"]);
        var lines = [head.map(csvCell).join(",")];
        rows.forEach(function (r) {
            var a = r.answers || {};
            var line = [r.nis, r.student_name, r.class_name, r.academic_year]
                .concat(DOM.map(function (d) { return (r.domain_scores || {})[d]; }))
                .concat([r.knowledge_correct, a.device, a.internetFreq, (a.interests || []).join("; "), a.firstPriority, a.confidence, (a.barriers || []).join("; "), a.learnStyle, r.submitted_at]);
            lines.push(line.map(csvCell).join(","));
        });
        var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "asesmen-digital-skill.csv";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }

    $("ahMuat").addEventListener("click", load);
    $("ahKelas").addEventListener("change", load);
    $("ahCsv").addEventListener("click", csv);
    load();
})();
