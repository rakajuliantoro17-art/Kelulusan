import { COLLECTION, getArchived, restore } from "../../../services/firebase/index.js";
import { initAdminPage, renderTable, setText, escapeHtml } from "../shared/admin-shell.js";
import { confirmDialog } from "../shared/form-modal.js";

const state = { collection: COLLECTION.ASSETS, rows: [], role: "admin", canRestore: false };
const BASE_COLLECTIONS = [
  ["assets", "Aset"], ["rooms", "Ruangan"], ["buildings", "Bangunan"],
  ["procurements", "Pengadaan"], ["maintenance", "Maintenance"], ["reports", "Laporan"]
];

initAdminPage({
  key: "arsip",
  title: "Arsip Data",
  onReady: async ({ role }) => {
    state.role = role;\n    state.canRestore = ["admin", "staff", "arsiparis"].includes(role);
    const select = document.getElementById("collectionSelect");
    const options = [...BASE_COLLECTIONS];
    if (role === "admin") options.push(["users", "Akun pengguna"]);
    select.innerHTML = options.map(([value, label]) =>
      `<option value="${escapeHtml(COLLECTION[value.toUpperCase()])}">${escapeHtml(label)}</option>`
    ).join("");
    select.addEventListener("change", () => { state.collection = select.value; load(); });
    document.getElementById("loadBtn").addEventListener("click", load);
    document.getElementById("dataTable").addEventListener("click", onTableClick);
    state.collection = select.value;
    await load();
  }
});

async function load() {
  const body = document.getElementById("dataTable");
  const message = document.getElementById("archiveMessage");
  const button = document.getElementById("loadBtn");
  button.disabled = true;
  message.textContent = "Memuat arsip...";
  try {
    state.rows = await getArchived(state.collection);
    render();
    message.textContent = state.rows.length
      ? "Arsip tidak tampil pada daftar operasional. Pulihkan hanya setelah memastikan data masih valid."
      : "Tidak ada data arsip untuk jenis ini.";\n    if (!state.canRestore) message.textContent += " Peran Anda memiliki akses baca saja.";
  } catch (error) {
    console.error("Gagal memuat arsip:", error);
    state.rows = [];
    body.innerHTML = '<tr><td colspan="5" class="page-empty">Tidak dapat membaca arsip. Periksa hak akses dan aturan Firestore.</td></tr>';
    setText("rowCount", "Gagal memuat");
    message.textContent = error?.message || "Gagal memuat arsip.";
  } finally {
    button.disabled = false;
  }
}

function render() {
  renderTable("dataTable", state.rows, [
    { render: (row) => escapeHtml(row.namaBarang || row.namaRuang || row.namaBangunan || row.name || row.email || row.id) },
    { render: (row) => escapeHtml(row.id) },
    { render: (row) => escapeHtml(row.deletedAt ? new Date(row.deletedAt).toLocaleString("id-ID") : "-") },
    { render: (row) => escapeHtml(row.deletedBy || "-") },
    { render: (row) => state.canRestore ? `<button type="button" class="btn-mini" data-act="restore" data-id="${escapeHtml(row.id)}">Pulihkan</button>` : "—" }
  ]);
  setText("rowCount", state.rows.length + " data");
}

async function onTableClick(event) {
  const button = event.target.closest('button[data-act="restore"]');
  if (!button) return;
  const row = state.rows.find((item) => item.id === button.dataset.id);
  if (!row) return;
  const isUser = state.collection === COLLECTION.USERS;
  const prompt = isUser
    ? "Pulihkan akun ini? Status akses aplikasi akan diaktifkan kembali."
    : "Pulihkan data ini ke daftar operasional?";
  if (!confirmDialog(prompt)) return;
  button.disabled = true;
  try {
    await restore(state.collection, row.id);
    await load();
    document.getElementById("archiveMessage").textContent = "Data berhasil dipulihkan ke daftar operasional.";
  } catch (error) {
    console.error("Gagal memulihkan arsip:", error);
    window.alert(error?.message || "Data gagal dipulihkan.");
    button.disabled = false;
  }
}
