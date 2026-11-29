#!/usr/bin/env node
/**
 * Sinkronkan aset public/growtopia agar BYTE-EXACT dengan paket data resmi
 * (ReGrowtopia-<versi>.data) milik CreativePS. Hanya dijalankan oleh GitHub
 * Action `.github/workflows/sync-client.yml` di runner GitHub — BUKAN di
 * komputer lokal (komputer lokal tidak perlu menghubungi CreativePS).
 *
 * Langkah:
 * 1. Baca metadata (daftar file + offset + package_uuid) yang tertanam di
 *    public/play/ReGrowtopia-<versi>.js (hasil langkah capture-client).
 * 2. Unduh paket data resmi dari CreativePS ke public/play/*.data
 *    (file ini di-gitignore — tidak pernah masuk git).
 * 3. Verifikasi sha256 == package_uuid; bila beda, berhenti (jangan pernah
 *    meng-commit aset yang salah).
 * 4. Untuk setiap file di metadata: bandingkan byte di public/growtopia
 *    dengan rentang di paket resmi; tulis ulang bila berbeda.
 * 5. Paket .data dibiarkan di public/play/ untuk diunggah ke GitHub Release
 *    oleh langkah berikutnya di workflow.
 */
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, rmSync, statSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const playDir = join(root, "public", "play");
const assetsDir = join(root, "public", "growtopia");
const APP_NAME = "ReGrowtopia";

const trimSlash = (s) => s.replace(/\/+$/, "");
const SOURCE_BASE = trimSlash(
  process.env.CLIENT_SOURCE_BASE || "https://play.creativeps.eu/creativegrowtopia_web",
);

function detectVersion(text) {
  return text.match(/var gameVersion = "([^"]+)"/)?.[1] || "";
}

/** Sama seperti di build-data.mjs — ambil metadata yang tertanam di .js. */
function extractMetadata(jsSource) {
  const i = jsSource.indexOf("})({files:");
  if (i < 0) throw new Error("metadata paket tidak ditemukan di dalam file .js");
  const start = i + 3;
  let depth = 0;
  let end = -1;
  let inStr = false;
  let quote = "";
  for (let k = start; k < jsSource.length; k++) {
    const c = jsSource[k];
    if (inStr) {
      if (c === "\\") {
        k++;
        continue;
      }
      if (c === quote) inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      quote = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        end = k + 1;
        break;
      }
    }
  }
  if (end < 0) throw new Error("metadata paket tidak tertutup dengan benar");
  const literal = jsSource.slice(start, end);
  if (/[\r\n;=()]|function|=>/.test(literal.replace(/\\./g, ""))) {
    throw new Error("metadata paket berisi karakter tak terduga — tolak evaluasi");
  }
  return eval("(" + literal + ")");
}

async function main() {
  const rtPath = join(playDir, "WebLoaderData", "RTLoader.js");
  if (!existsSync(rtPath)) throw new Error("public/play/WebLoaderData/RTLoader.js tidak ada — jalankan capture-client dulu");
  const version = detectVersion(readFileSync(rtPath, "utf-8"));
  if (!version) throw new Error("versi client tidak terdeteksi");
  const jsPath = join(playDir, `${APP_NAME}-${version}.js`);
  const dataName = `${APP_NAME}-${version}.data`;
  const dataPath = join(playDir, dataName);

  console.log(`sinkronisasi aset public/growtopia ke paket resmi v${version}`);
  const meta = extractMetadata(readFileSync(jsPath, "utf-8"));
  console.log(`  metadata : ${meta.files.length} file, ${(meta.remote_package_size / 1048576).toFixed(1)} MiB`);

  // 1. Unduh paket resmi (bila belum ada dari run sebelumnya).
  if (!existsSync(dataPath) || statSync(dataPath).size !== meta.remote_package_size) {
    // Kandidat nama paket: versi lokal dulu; bila CreativePS sudah tidak
    // menyimpan paket versi lama, coba versi live (isi paket sering identik
    // antar versi minor — kebenarannya tetap diverifikasi oleh sha256 ==
    // package_uuid di bawah, jadi paket yang salah otomatis ditolak).
    const candidates = [version];
    try {
      const probe = await fetch(`${SOURCE_BASE}/WebLoaderData/RTLoader.js`, { redirect: "follow" });
      if (probe.ok) {
        const liveVer = detectVersion(await probe.text());
        if (liveVer && liveVer !== version) candidates.push(liveVer);
      }
    } catch {
      /* live tidak terjangkau — pakai kandidat versi lokal saja */
    }
    let lastErr = null;
    let downloaded = false;
    for (const ver of candidates) {
      const url = `${SOURCE_BASE}/${APP_NAME}-${ver}.data`;
      console.log(`  mengunduh ${APP_NAME}-${ver}.data dari ${url} …`);
      try {
        const res = await fetch(url, { redirect: "follow" });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        mkdirSync(playDir, { recursive: true });
        await pipeline(Readable.fromWeb(res.body), createWriteStream(dataPath));
        if (statSync(dataPath).size !== meta.remote_package_size) {
          throw new Error(
            `ukuran paket ${statSync(dataPath).size} tidak cocok dengan metadata ${meta.remote_package_size}`,
          );
        }
        downloaded = true;
        break;
      } catch (err) {
        lastErr = err;
        rmSync(dataPath, { force: true });
        console.warn(`    ! gagal (${err.message}) — coba kandidat berikutnya…`);
      }
    }
    if (!downloaded) {
      throw new Error(`tidak ada sumber paket .data yang cocok (terakhir: ${lastErr?.message || "semua kandidat gagal"})`);
    }
  } else {
    console.log("  paket .data sudah ada di runner dari langkah sebelumnya");
  }

  // 2. Verifikasi sha256 == package_uuid.
  const sha = createHash("sha256");
  const CHUNK = 8 * 1024 * 1024;
  const hashBuf = Buffer.alloc(CHUNK);
  {
    const fd = openSync(dataPath, "r");
    let pos = 0;
    const total = statSync(dataPath).size;
    while (pos < total) {
      const n = readSync(fd, hashBuf, 0, CHUNK, pos);
      sha.update(hashBuf.subarray(0, n));
      pos += n;
    }
    closeSync(fd);
  }
  const got = sha.digest("hex");
  const want = String(meta.package_uuid || "").replace(/^sha256-/, "");
  if (want && got !== want) {
    throw new Error(`sha256 paket resmi tidak cocok dengan package_uuid (${got.slice(0, 16)}… != ${want.slice(0, 16)}…) — sumber mungkin berubah; aset TIDAK di-commit`);
  }
  console.log(`  sha256 OK (${got.slice(0, 16)}…)`);

  // 3. Bandingkan & tulis ulang aset lokal yang berbeda.
  const pkgFd = openSync(dataPath, "r");
  const cmpBuf = Buffer.alloc(CHUNK);
  let changed = 0;
  let same = 0;
  const writeIfChanged = (rel, start, end) => {
    const target = join(assetsDir, rel);
    const size = end - start;
    // baca isi resmi
    const official = Buffer.alloc(size);
    let pos = 0;
    while (pos < size) {
      const n = readSync(pkgFd, official, pos, Math.min(CHUNK, size - pos), start + pos);
      if (n <= 0) break;
      pos += n;
    }
    // bandingkan dengan file lokal
    let identical = false;
    try {
      const st = statSync(target);
      if (st.size === size) {
        const local = readFileSync(target);
        identical = local.equals(official);
      }
    } catch {
      /* belum ada */
    }
    if (identical) {
      same++;
      return;
    }
    mkdirSync(dirname(target), { recursive: true });
    const fd = openSync(target, "w");
    writeSync(fd, official);
    closeSync(fd);
    changed++;
  };
  for (const f of meta.files) {
    writeIfChanged(f.filename.replace(/^\//, ""), f.start, f.end);
  }
  closeSync(pkgFd);
  console.log(`  aset identik: ${same} | ditulis ulang: ${changed}`);
  console.log(`  paket .data dibiarkan di ${dataPath} untuk diunggah ke Release (di-gitignore)`);
  console.log("sinkronisasi aset selesai.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
