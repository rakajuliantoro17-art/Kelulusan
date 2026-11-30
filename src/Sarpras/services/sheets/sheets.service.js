export function sheetsEnabled() { return false; }
export async function callSheet() {
  throw new Error("Sinkron spreadsheet belum diaktifkan; operasi akun hanya tersedia melalui Firebase.");
}
