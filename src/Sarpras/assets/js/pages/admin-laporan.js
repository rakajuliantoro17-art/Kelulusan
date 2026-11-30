import { create, getAll, COLLECTION } from "../../../services/firebase/index.js";
import { initAdminPage, setText, toRows, escapeHtml, formatTimestamp } from "../shared/admin-shell.js";

const specs = {
  assets: { label: "Inventaris aset", collection: COLLECTION.ASSETS, fields: [["kodeBarang","Kode"],["namaBarang","Nama barang"],["merk","Merk"],["kodeRuang","Kode ruang"],["jumlah","Jumlah"],["kodeKondisi","Kondisi"],["tahunPengadaan","Tahun"],["nilaiPerolehan","Nilai"]] },
  rooms: { label: "Inventaris per ruangan", collection: COLLECTION.ASSETS, fields: [["kodeRuang","Kode ruang"],["namaRuang","Nama ruang"],["kodeBarang","Kode barang"],["namaBarang","Nama barang"],["jumlah","Jumlah"],["kodeKondisi","Kondisi"]] },
  maintenance: { label: "Pemeliharaan", collection: COLLECTION.MAINTENANCE, fields: [["namaBarang","Aset"],["kodeBarang","Kode barang"],["keterangan","Keterangan"],["status","Status"],["tanggal","Tanggal"],["updatedAt","Pembaruan terakhir"]] },
  procurements: { label: "Pengadaan", collection: COLLECTION.PROCUREMENTS, fields: [["namaBarang","Nama barang"],["jumlah","Jumlah"],["status","Status"],["tanggal","Tanggal"],["sumberDana","Sumber dana"]] }
};
let currentRows = [], currentFields = [], currentType = "assets";
initAdminPage({ key:"laporan", title:"Laporan", onReady: async ({uid,role}) => {
  document.getElementById("generateBtn").addEventListener("click", () => generate(uid,role));
  document.getElementById("printBtn").addEventListener("click", printReport);
  await loadHistory();
}});
function dateValue(row) {
  const raw = row.tanggal || row.createdAt || row.updatedAt || row.created_at;
  if (!raw) return "";
  const date = raw?.toDate ? raw.toDate() : new Date(raw);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0,10);
}
async function generate(uid,role) {
  const msg=document.getElementById("reportMsg"), type=document.getElementById("reportType").value, spec=specs[type];
  const from=document.getElementById("fromDate").value, to=document.getElementById("toDate").value;
  if (from && to && from > to) { setText("reportMsg","Tanggal awal harus sebelum tanggal akhir."); return; }
  setText("reportMsg","Mengambil data...");
  try {
    const rows=toRows(await getAll(spec.collection)).filter(row=>{
      const date=dateValue(row);
      if ((from || to) && !date) return false;
      return (!from || date>=from) && (!to || date<=to);
    });
    currentType=type;
    currentFields=spec.fields.filter(([key])=>key!=="nilaiPerolehan" || role==="admin");
    currentRows=rows;
    renderPreview(spec.label,from,to);
    const now=new Date().toISOString();
    if (["admin","staff","arsiparis"].includes(role)) {
      await create(COLLECTION.REPORTS,{type,label:spec.label,from:from||null,to:to||null,rowCount:rows.length,createdBy:uid,createdAt:now,format:"CSV",deleted:false});
    }
    downloadCsv(spec.label,rows,currentFields);
    setText("reportMsg",`${rows.length} baris ${spec.label.toLowerCase()} dibuat. File CSV diunduh; gunakan Cetak / PDF untuk salinan cetak.`);
    await loadHistory();
  } catch(error) {
    console.error("Gagal membuat laporan:",error);
    setText("reportMsg","Laporan gagal dibuat. Periksa koneksi dan hak akses Firestore.");
  }
}
function renderPreview(label,from,to) {
  const fields=currentFields;
  document.getElementById("previewHead").innerHTML="<tr>"+fields.map(([,title])=>`<th>${escapeHtml(title)}</th>`).join("")+"</tr>";
  const body=document.getElementById("previewBody");
  body.innerHTML=currentRows.length ? currentRows.slice(0,100).map(row=>"<tr>"+fields.map(([key])=>`<td>${escapeHtml(row[key] ?? "")}</td>`).join("")+"</tr>").join("") : `<tr><td colspan="${fields.length}" class="page-empty">Tidak ada data pada rentang ini.</td></tr>`;
  document.getElementById("reportStats").innerHTML=[["📄",label],["📊","Jumlah baris"],["📅","Rentang tanggal"]].map(([icon,name],i)=>`<div class="dashboard-stat glass"><div class="stat-icon">${icon}</div><span>${escapeHtml(name)}</span><h2>${escapeHtml([label,String(currentRows.length),from||to?`${from||"awal"} — ${to||"hari ini"}`:"Semua"][i])}</h2></div>`).join("");
}
function csvCell(value) { return '"'+String(value??"").replace(/"/g,'""')+'"'; }
function downloadCsv(label,rows,fields) {
  const lines=[fields.map(([,title])=>csvCell(title)).join(","),...rows.map(row=>fields.map(([key])=>csvCell(row[key])).join(","))];
  const blob=new Blob(["\uFEFF"+lines.join("\\r\\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url;a.download=`laporan-${currentType}-${new Date().toISOString().slice(0,10)}.csv`;a.click();URL.revokeObjectURL(url);
}
function printReport() {
  if (!currentFields.length) { setText("reportMsg","Buat laporan terlebih dahulu."); return; }
  const w=window.open("","_blank");
  if (!w) { setText("reportMsg","Izinkan pop-up untuk mencetak laporan."); return; }
  const title=specs[currentType].label;
  const table=`<table><thead><tr>${currentFields.map(([,label])=>`<th>${escapeHtml(label)}</th>`).join("")}</tr></thead><tbody>${currentRows.map(row=>`<tr>${currentFields.map(([key])=>`<td>${escapeHtml(row[key]??"")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  w.document.write(`<!doctype html><html lang="id"><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:12px Arial;padding:24px}h1{font-size:18px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px;text-align:left}th{background:#eee}@media print{body{padding:0}}</style><h1>${escapeHtml(title)}</h1><p>Dibuat ${new Date().toLocaleString("id-ID")} · ${currentRows.length} baris</p>${table}<script>window.onload=()=>window.print()<\/script></html>`);
  w.document.close();
}
async function loadHistory() {
  try {
    const rows=toRows(await getAll(COLLECTION.REPORTS)).sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,30);
    document.getElementById("historyBody").innerHTML=rows.length?rows.map(row=>`<tr><td>${escapeHtml(formatTimestamp(row.createdAt))}</td><td>${escapeHtml(row.label||row.type)}</td><td>${escapeHtml([row.from,row.to].filter(Boolean).join(" — ")||"Semua")}</td><td>${escapeHtml(row.rowCount)}</td><td>${escapeHtml(row.createdBy)}</td></tr>`).join(""):'<tr><td colspan="5" class="page-empty">Belum ada riwayat laporan.</td></tr>';
  } catch(error) { console.error(error);document.getElementById("historyBody").innerHTML='<tr><td colspan="5" class="page-empty">Riwayat tidak dapat dimuat.</td></tr>'; }
}
