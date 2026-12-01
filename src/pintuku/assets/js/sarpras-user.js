/* Katalog fasilitas dan inventaris ruang untuk pengguna Sarpras. Endpoint hanya mengirim field aman, tanpa nilai atau nomor seri. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const state = { rooms: [], assets: [], selectedRoom: "" };
  const clean = (value) => String(value ?? "").trim();
  const number = (value) => Number(value || 0).toLocaleString("id-ID");
  const node = (tag, className, text) => {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  };
  const category = (room) => {
    const text = (room.name + " " + room.building).toLowerCase();
    if (/lab|praktik/.test(text)) return ["lab", "PRAKTIK & RISET"];
    if (/perpustakaan|literasi/.test(text)) return ["library", "LITERASI"];
    if (/lapangan|olahraga|sport/.test(text)) return ["sport", "OLAHRAGA"];
    if (/toilet|masjid|musala|mushola|kantin|aula|area/.test(text)) return ["common", "FASILITAS UMUM"];
    if (/uks|bk|tata usaha|\btu\b|kepala|guru|layanan/.test(text)) return ["office", "LAYANAN SEKOLAH"];
    return ["class", "PEMBELAJARAN"];
  };
  const setState = (text, connected) => {
    const badge = $("catalogState");
    if (!badge) return;
    badge.textContent = text;
    badge.classList.toggle("is-connected", connected);
  };
  const currentRooms = () => {
    const building = $("buildingFilter")?.value || "";
    return state.rooms.filter((room) => !building || room.building === building);
  };
  const setRoomOptions = () => {
    const select = $("roomFilter");
    if (!select) return;
    const available = currentRooms();
    const selected = available.some((room) => room.code === state.selectedRoom) ? state.selectedRoom : "";
    select.replaceChildren(node("option", null, "Pilih ruang"));
    select.options[0].value = "";
    available.forEach((room) => {
      const option = node("option", null, room.name + (room.building ? " · " + room.building : ""));
      option.value = room.code;
      select.append(option);
    });
    select.value = selected;
    state.selectedRoom = selected;
  };
  const selectRoom = (code) => {
    state.selectedRoom = code;
    const room = state.rooms.find((item) => item.code === code);
    if (room && $("buildingFilter")) $("buildingFilter").value = room.building || "";
    setRoomOptions();
    if ($("roomFilter")) $("roomFilter").value = code;
    renderInventory();
  };
  const renderDirectory = () => {
    const root = $("facilityCards");
    if (!root) return;
    const query = ($("facilitySearch")?.value || "").trim().toLowerCase();
    const filter = $("facilityType")?.value || "";
    const rooms = state.rooms.filter((room) => {
      const [kind] = category(room);
      const searchable = [room.name, room.building, room.code, room.floor].join(" ").toLowerCase();
      return (!query || searchable.includes(query)) && (!filter || filter === kind);
    });
    root.replaceChildren();
    if (!rooms.length) {
      const empty = node("article", "su-facility-card");
      const body = node("div", "su-facility-body");
      body.append(node("h3", null, "Fasilitas belum ditemukan"), node("p", null, "Coba ubah kata pencarian atau filter kategori."));
      empty.append(body);
      root.append(empty);
      return;
    }
    rooms.forEach((room, index) => {
      const [kind, label] = category(room);
      const card = node("article", "su-facility-card");
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", "Lihat inventaris " + room.name);
      const art = node("div", "su-facility-art is-" + kind);
      art.append(node("span", null, String(index + 1).padStart(2, "0")), node("b", null, kind === "lab" ? "⌬" : kind === "library" ? "▥" : kind === "sport" ? "⌁" : kind === "office" ? "▣" : "⌂"));
      const body = node("div", "su-facility-body");
      body.append(node("small", null, label), node("h3", null, room.name));
      const location = [room.building, room.floor ? "Lantai " + room.floor : ""].filter(Boolean).join(" · ");
      body.append(node("p", null, location || "Lokasi fasilitas sekolah"));
      const count = state.assets.filter((asset) => asset.roomCode === room.code).length;
      body.append(node("span", "su-meta", count ? number(count) + " jenis inventaris · pilih untuk melihat" : "Belum ada inventaris terhubung"));
      card.append(art, body);
      card.addEventListener("click", () => selectRoom(room.code));
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectRoom(room.code);
        }
      });
      root.append(card);
    });
  };
  const renderInventory = () => {
    const room = state.rooms.find((item) => item.code === state.selectedRoom);
    const empty = $("roomEmpty");
    const body = $("roomAssets");
    const roomAssets = room ? state.assets.filter((asset) => asset.roomCode === room.code) : [];
    if ($("selectedRoomName")) $("selectedRoomName").textContent = room ? room.name : "Belum dipilih";
    if ($("selectedRoomAssetTypes")) $("selectedRoomAssetTypes").textContent = room ? number(new Set(roomAssets.map((asset) => asset.name)).size) : "—";
    if ($("selectedRoomCondition")) {
      const needsCare = roomAssets.some((asset) => /rusak|perbaikan/i.test(asset.condition));
      const unknown = roomAssets.some((asset) => !asset.condition);
      $("selectedRoomCondition").textContent = !room ? "Belum tersedia" : needsCare ? "Perlu perhatian" : unknown ? "Sebagian belum tercatat" : "Data kondisi tersedia";
    }
    if (empty) empty.hidden = Boolean(room);
    if (!body) return;
    body.replaceChildren();
    if (!room) {
      const row = node("tr");
      const cell = node("td", null, "Pilih ruang untuk melihat inventaris fasilitas.");
      cell.colSpan = 4;
      row.append(cell);
      body.append(row);
      return;
    }
    if (!roomAssets.length) {
      const row = node("tr");
      const cell = node("td", null, "Belum ada inventaris yang tercatat untuk ruang ini.");
      cell.colSpan = 4;
      row.append(cell);
      body.append(row);
      return;
    }
    roomAssets.forEach((asset) => {
      const row = node("tr");
      [asset.name, number(asset.quantity), asset.condition || "Belum tercatat", asset.roomName || room.name].forEach((value) => row.append(node("td", null, value)));
      body.append(row);
    });
  };
  const render = () => {
    setRoomOptions();
    renderDirectory();
    renderInventory();
  };
  const load = async () => {
    setState("MEMUAT KATALOG", false);
    try {
      const token = await window.sarprasAuth.getAccessToken();
      const response = await fetch("/api/sarpras/catalog", {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.message || "Katalog fasilitas tidak dapat dimuat.");
      state.rooms = Array.isArray(data.rooms) ? data.rooms : [];
      state.assets = Array.isArray(data.assets) ? data.assets : [];
      const buildings = [...new Set(state.rooms.map((room) => room.building).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
      const buildingSelect = $("buildingFilter");
      if (buildingSelect) {
        buildingSelect.replaceChildren(node("option", null, "Semua gedung"));
        buildingSelect.options[0].value = "";
        buildings.forEach((building) => {
          const option = node("option", null, building);
          option.value = building;
          buildingSelect.append(option);
        });
      }
      const timestamp = new Date(data.generated_at);
      const updated = Number.isNaN(timestamp.getTime()) ? "" : " · diperbarui " + timestamp.toLocaleString("id-ID");
      setState(number(state.rooms.length) + " RUANG · KATALOG BACA-Saja".toUpperCase(), true);
      render();
      if ($("catalogState")) $("catalogState").title = (data.source || "Snapshot Sarpras") + updated;
    } catch (error) {
      setState("KATALOG TIDAK TERSEDIA", false);
      const root = $("facilityCards");
      if (root) {
        const message = node("article", "su-facility-card");
        message.append(node("div", "su-facility-body", error.message || "Katalog fasilitas tidak dapat dimuat."));
        root.replaceChildren(message);
      }
    }
  };
  const init = () => {
    $("facilitySearch")?.addEventListener("input", renderDirectory);
    $("facilityType")?.addEventListener("change", renderDirectory);
    $("buildingFilter")?.addEventListener("change", () => {
      state.selectedRoom = "";
      setRoomOptions();
      renderInventory();
    });
    $("roomFilter")?.addEventListener("change", (event) => {
      state.selectedRoom = event.target.value;
      renderInventory();
    });
    load();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
