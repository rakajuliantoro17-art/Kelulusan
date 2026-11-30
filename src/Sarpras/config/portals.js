export const PORTALS = {
  admin: { label: "Admin Sarpras", path: "/sarprasin/admin", roles: ["admin", "waka_sarpras", "staff", "arsiparis"] },
  executive: { label: "Eksekutif", path: "/sarprasin/executive", roles: ["admin", "waka_sarpras"] },
  user: { label: "Pengguna", path: "/sarprasin/user", roles: ["guru", "wali_kelas", "viewer", "student"] }
};
export function defaultPath(role) {
  for (const portal of Object.values(PORTALS)) if (portal.roles.includes(role)) return portal.path;
  return "/sarprasin/login";
}
export function safeNext(next, role) {
  return next && next.startsWith("/sarprasin/") ? next : defaultPath(role);
}
export const ROLE_LABEL = {
  admin: "Admin Sarpras", waka_sarpras: "Wakil Kepala Sarpras", staff: "Staf Sarpras",
  arsiparis: "Arsiparis", operator: "Operator", guru: "Guru", wali_kelas: "Wali Kelas",
  viewer: "Viewer", student: "Siswa"
};
export function roleLabel(role) { return String(role || "Pengguna").replaceAll("_", " "); }
