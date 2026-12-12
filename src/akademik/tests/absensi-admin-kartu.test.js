const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.resolve(__dirname, "../js/absensi-admin.js"), "utf8");
const pub = path.resolve(__dirname, "../../../public");

test("cetak memakai kartu pelajar lengkap (kop, foto, nama, kelas, NIS, QR)", () => {
    for (const kunci of ["k-kop", "k-foto", "k-nama", "KARTU PELAJAR", "<dt>Kelas</dt>", "<dt>NIS</dt>", "k-qr", "SMA NEGERI 1 SOOKO MOJOKERTO"]) {
        assert.ok(src.includes(kunci), "hilang: " + kunci);
    }
    assert.ok(!src.includes("KARTU ABSEN SISWA\";\n"), "judul lama masih dipakai");
});

test("alamat logo benar (bukan protocol-relative) dan file ada", () => {
    const logos = [...src.matchAll(/(?:LOGO_SRC|LOGO_JATIM_SRC) = "([^"]+)"/g)].map((m) => m[1]);
    assert.strictEqual(logos.length, 2);
    for (const l of logos) {
        assert.ok(l.startsWith("/assets/") && !l.startsWith("//"), "alamat salah: " + l);
        assert.ok(fs.existsSync(path.join(pub, l)), "file tidak ada: " + l);
    }
});

test("nama dan NIS di-escape sebelum masuk innerHTML", () => {
    assert.ok(src.includes("escHtml(student.nama)") && src.includes("escHtml(student.nis)"));
});

test("2 x 5 kartu landscape per lembar A4", () => {
    assert.ok(/CARDS_PER_PAGE = 10/.test(src));
    assert.ok(src.includes("repeat(2, 85.6mm)") && src.includes("grid-auto-rows: 54mm"));
});
