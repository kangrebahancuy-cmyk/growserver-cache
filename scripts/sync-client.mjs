#!/usr/bin/env node
/**
 * Sinkronisasi web client ReGrowtopia ke public/play/ + generate _redirects.
 *
 * - Versi client dideteksi otomatis dari WebLoaderData/RTLoader.js, jadi
 *   update client di sisi CreativePS (mis. 1.52 -> 1.53) ditangani tanpa
 *   mengubah script ini.
 * - Sumber utama: situs live CreativePS. Fallback: mirror di repo
 *   play.creativeps.eu (di-refresh otomatis oleh GitHub Actions; paket data
 *   341 MB diterbitkan sebagai GitHub Release). Jika dua-duanya tidak
 *   terjangkau, file lokal yang sudah ada dipakai (mode offline) supaya
 *   `pnpm dev` tetap bisa jalan.
 * - Mem-patch WebLoaderData/RTLoader.js agar halaman play bisa meng-override
 *   URL WebSocket (dev lokal ws://; produksi tetap lewat server_data.php).
 * - Membuat ulang public/_redirects dan public/_headers sesuai versi.
 *
 * Paket data ReGrowtopia-<versi>.data (341 MB) TIDAK diunduh di sini.
 * Untuk tes lokal, unduh sekali (ganti versi sesuai keluaran script):
 *   curl -L -C - -o public/play/ReGrowtopia-1.53.data https://github.com/kangrebahancuy-cmyk/play.creativeps.eu/releases/download/client-v1.53/ReGrowtopia-1.53.data
 * (alternatif: https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.53.data)
 *
 * Usage:
 *   node scripts/sync-client.mjs            # unduh file yang belum ada saja
 *   node scripts/sync-client.mjs --force    # unduh ulang semuanya
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const force = process.argv.includes("--force");
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const playDir = join(root, "public", "play");

const APP_NAME = "ReGrowtopia";

const trimSlash = (s) => s.replace(/\/+$/, "");
const CLIENT_SOURCE_BASE = trimSlash(
  process.env.CLIENT_SOURCE_BASE || "https://play.creativeps.eu/creativegrowtopia_web",
);
const CLIENT_MIRROR_BASE = trimSlash(
  process.env.CLIENT_MIRROR_BASE ||
    "https://raw.githubusercontent.com/kangrebahancuy-cmyk/play.creativeps.eu/main/creativegrowtopia_web",
);

// Base GitHub Releases mirror (tautan unduhan paket data), diturunkan dari
// URL mirror raw.githubusercontent.com.
const RELEASE_BASE = (() => {
  const m = CLIENT_MIRROR_BASE.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/[^/]+\//);
  return m
    ? `https://github.com/${m[1]}/${m[2]}/releases/download`
    : "https://github.com/kangrebahancuy-cmyk/play.creativeps.eu/releases/download";
})();

const rtLoaderPath = "WebLoaderData/RTLoader.js";
const rtTarget = join(playDir, rtLoaderPath);

function detectVersion(text) {
  return text.match(/var gameVersion = "([^"]+)"/)?.[1] || "";
}

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function patchRtLoader(text) {
  if (text.includes("GROWSERVER_CLIENT_CONFIG")) return { text, alreadyPatched: true };
  // anchor: kompatibel LF maupun CRLF
  const m = text.match(/var Module = \{(\r?\n)(\tdownloadDataPackage: DownloadGameData,)/);
  if (!m) return { text, failed: true };
  const nl = m[1];
  const patched =
    "var Module = {" +
    nl +
    "\t/* growserver web bridge: websocket url override (window.GROWSERVER_CLIENT_CONFIG di halaman play) */" +
    nl +
    "\twebsocket: (window.GROWSERVER_CLIENT_CONFIG && window.GROWSERVER_CLIENT_CONFIG.websocketUrl) ? { url: window.GROWSERVER_CLIENT_CONFIG.websocketUrl } : undefined," +
    nl +
    m[2];
  return { text: text.replace(m[0], patched) };
}

async function fetchUrl(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function fetchFromBases(relPath) {
  let lastError;
  for (const base of [CLIENT_SOURCE_BASE, CLIENT_MIRROR_BASE]) {
    try {
      const url = `${base}/${relPath}`;
      return { res: await fetchUrl(url), url };
    } catch (err) {
      lastError = new Error(`${err.message} — ${base}/${relPath}`);
    }
  }
  throw lastError;
}

// RTLoader adalah "orakel versi": kandidat = live, mirror, lokal (jika ada).
// Yang dipilih: kandidat dengan versi tertinggi (seri dimenangkan live).
async function acquireRtLoader() {
  const candidates = [];
  for (const [base, src] of [
    [CLIENT_SOURCE_BASE, "live"],
    [CLIENT_MIRROR_BASE, "mirror"],
  ]) {
    try {
      const res = await fetchUrl(`${base}/${rtLoaderPath}`);
      const text = await res.text();
      const version = detectVersion(text);
      if (version) candidates.push({ text, src, version });
      else console.warn(`  ! RTLoader dari ${src} tidak memuat versi — dilewati`);
    } catch {
      /* sumber tidak terjangkau — lanjut ke kandidat berikutnya */
    }
  }
  if (existsSync(rtTarget)) {
    const text = readFileSync(rtTarget, "utf-8");
    const version = detectVersion(text);
    if (version) candidates.push({ text, src: "lokal", version });
  }
  if (!candidates.length) {
    throw new Error("RTLoader.js tidak tersedia (live, mirror, dan lokal semuanya gagal)");
  }
  candidates.sort((a, b) => compareVersions(b.version, a.version));
  return candidates[0];
}

async function grabFile(entry) {
  const target = join(playDir, entry.local);
  if (!force && existsSync(target)) {
    console.log(`  = ${entry.local} (sudah ada, lewati)`);
    return true;
  }
  try {
    const { res, url } = await fetchFromBases(entry.remote);
    mkdirSync(dirname(target), { recursive: true });
    // semua file ditulis apa adanya (byte-exact); patch hanya di RTLoader
    writeFileSync(target, new Uint8Array(await res.arrayBuffer()));
    console.log(`  > ${entry.local} OK (${url.startsWith(CLIENT_SOURCE_BASE) ? "live" : "mirror"})`);
    return true;
  } catch (err) {
    if (existsSync(target)) {
      console.warn(`  ! ${entry.local}: sumber tidak terjangkau (${err.message}) — memakai file lokal`);
      return true;
    }
    console.error(`  x ${entry.local}: ${err.message}`);
    return false;
  }
}

function cleanStaleFiles(version) {
  if (!existsSync(playDir)) return;
  const keep = new Set([
    `${APP_NAME}-${version}.js`,
    `${APP_NAME}-${version}.wasm`,
    `${APP_NAME}-${version}.data`,
  ]);
  for (const name of readdirSync(playDir)) {
    if (!/^ReGrowtopia-[\d.]+\.(js|wasm|data)$/.test(name) || keep.has(name)) continue;
    if (name.endsWith(".data")) {
      console.warn(`  ! file versi lama tersisa — aman dihapus manual untuk hemat disk: ${name}`);
    } else {
      rmSync(join(playDir, name));
      console.log(`  - hapus file versi lama: ${name}`);
    }
  }
}

function writeRedirects(version) {
  const dataUrl = (process.env.PUBLIC_DATA_URL || "").trim();
  const lines = [
    "# file ini dibuat otomatis oleh scripts/sync-client.mjs — jangan edit manual",
    "",
    "# client memuat aset dengan path relatif, jadi /play harus selalu",
    "# diakses dengan trailing slash",
    "/play /play/ 301",
    "",
  ];
  if (dataUrl) {
    lines.push(
      "# 341 MB data package ditempatkan di luar host statis (VPS GrowServer)",
      `/play/${APP_NAME}-${version}.data ${dataUrl} 302`,
      "",
    );
  }
  writeFileSync(join(root, "public", "_redirects"), lines.join("\n") + "\n", "utf-8");
  console.log(
    dataUrl
      ? `  _redirects: /play/${APP_NAME}-${version}.data -> ${dataUrl}`
      : "  _redirects: tanpa redirect data package (PUBLIC_DATA_URL kosong)",
  );
}

function writeHeaders(version) {
  const lines = [
    "# file ini dibuat otomatis oleh scripts/sync-client.mjs — jangan edit manual",
    "",
    "# Header cross-origin isolation untuk halaman /play (web client ReGrowtopia",
    "# memakai SharedArrayBuffer sehingga butuh crossOriginIsolated).",
    "/play",
    "  Cross-Origin-Opener-Policy: same-origin",
    "  Cross-Origin-Embedder-Policy: require-corp",
    "/play/*",
    "  Cross-Origin-Opener-Policy: same-origin",
    "  Cross-Origin-Embedder-Policy: require-corp",
    "",
    "# File client besar: cache seminggu (nama file sudah versi).",
    `/play/${APP_NAME}-${version}.js`,
    "  Cache-Control: public, max-age=604800",
    `/play/${APP_NAME}-${version}.wasm`,
    "  Cache-Control: public, max-age=604800",
    `/play/${APP_NAME}-${version}.data`,
    "  Cache-Control: public, max-age=604800",
    "/play/WebLoaderData/*",
    "  Cache-Control: public, max-age=604800",
    "",
    "# server_data.php jangan pernah di-cache (alamat server bisa berubah).",
    "/growtopia/server_data.php",
    "  Content-Type: text/html; charset=utf-8",
    "  Cache-Control: no-store",
    "",
  ];
  writeFileSync(join(root, "public", "_headers"), lines.join("\n") + "\n", "utf-8");
  console.log(`  _headers: COOP/COEP /play + cache client versi ${version}`);
}

async function main() {
  console.log("sinkronisasi client regrowtopia");
  console.log(`  sumber utama : ${CLIENT_SOURCE_BASE}`);
  console.log(`  mirror       : ${CLIENT_MIRROR_BASE}`);
  mkdirSync(playDir, { recursive: true });

  let rt;
  try {
    rt = await acquireRtLoader();
  } catch (err) {
    console.error(`  x ${err.message}`);
    console.error("    Cek koneksi internet Anda, lalu jalankan ulang (atau: pnpm sync:client:force).");
    process.exit(1);
  }

  const patched = patchRtLoader(rt.text);
  mkdirSync(dirname(rtTarget), { recursive: true });
  writeFileSync(rtTarget, patched.text, "utf-8");
  if (patched.alreadyPatched) {
    console.log(`  > ${rtLoaderPath} (versi ${rt.version}, sumber ${rt.src}; sudah dipatch)`);
  } else if (patched.failed) {
    console.log(`  > ${rtLoaderPath} (versi ${rt.version}, sumber ${rt.src})`);
    console.warn(
      "    ! anchor patch RTLoader tidak ditemukan — override websocketUrl lokal tidak akan berfungsi (produksi tetap aman)",
    );
  } else {
    console.log(
      `  > ${rtLoaderPath} (versi ${rt.version}, sumber ${rt.src}; patch websocket override diterapkan)`,
    );
  }

  const version = rt.version;
  const entries = [
    { remote: "WebLoaderData/GameInterstitial.js", local: "WebLoaderData/GameInterstitial.js" },
    { remote: "WebLoaderData/logo.png", local: "WebLoaderData/logo.png" },
    { remote: `${APP_NAME}-${version}.js`, local: `${APP_NAME}-${version}.js` },
    { remote: `${APP_NAME}-${version}.wasm`, local: `${APP_NAME}-${version}.wasm` },
  ];

  let ok = true;
  for (const entry of entries) {
    if (!(await grabFile(entry))) ok = false;
  }

  cleanStaleFiles(version);
  writeRedirects(version);
  writeHeaders(version);

  const dataName = `${APP_NAME}-${version}.data`;
  if (!existsSync(join(playDir, dataName)) && !(process.env.PUBLIC_DATA_URL || "").trim()) {
    console.log("");
    console.log(`PERHATIAN: ${dataName} (341 MB) belum ada.`);
    console.log("Unduh sekali untuk tes lokal — mirror GitHub (stabil, mendukung resume):");
    console.log(`  curl -L -C - -o public/play/${dataName} ${RELEASE_BASE}/client-v${version}/${dataName}`);
    console.log("Alternatif langsung dari CreativePS:");
    console.log(`  curl -L -C - -o public/play/${dataName} ${CLIENT_SOURCE_BASE}/${dataName}`);
    console.log("Produksi: hosting file di VPS GrowServer lalu set PUBLIC_DATA_URL.");
  }

  if (!ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
