#!/usr/bin/env node
/**
 * Sinkronisasi & verifikasi web client ReGrowtopia — SELF-HOSTED.
 *
 * File client (ReGrowtopia-<versi>.js/.wasm + WebLoaderData/) DISIMPAN
 * DI REPO INI pada public/play/ — di-commit otomatis oleh GitHub Action
 * `.github/workflows/sync-client.yml`. Dev/build/produksi TIDAK
 * mengunduh apa pun dari CreativePS.
 *
 * Script ini:
 * - mendeteksi versi dari public/play/WebLoaderData/RTLoader.js;
 * - memastikan semua file client lengkap — yang hilang dipulihkan dari
 *   raw repo ini sendiri (CLIENT_CACHE_BASE), bukan dari CreativePS;
 * - mem-patch RTLoader.js agar halaman /play bisa meng-override URL
 *   WebSocket (dev lokal ws://; produksi tetap lewat server_data.php);
 * - mem-patch ReGrowtopia-<versi>.js dengan URL SHIM: web client membangun
 *   URL /growtopia/server_data.php dari window.location.hostname TANPA port
 *   (https://host/...), jadi di dev http://localhost:4321 request-nya selalu
 *   gagal ("Can't find website. Bad url or no internet?"). Shim menuliskan
 *   ulang semua fetch/XHR ke server_data.php menjadi origin halaman aktual.
 *   File .js ini juga dipakai sebagai worker script pthread, jadi shim
 *   otomatis berlaku di main thread maupun worker;
 * - membuat ulang public/_redirects + public/_headers sesuai versi;
 * - bila paket data 341 MB (ReGrowtopia-<versi>.data) belum ada: MEMBANGUN
 *   secara lokal dari aset public/growtopia (scripts/build-data.mjs) —
 *   tanpa mengunduh apa pun. Aset byte-exact di-commit ke repo oleh Action
 *   "Sync web client cache".
 *
 * Usage:
 *   pnpm sync:client         # verifikasi + patch + generate _redirects/_headers (+ build .data bila belum ada)
 *   pnpm sync:client:force   # paksa unduh ulang file client dari repo ini
 *   pnpm sync:data           # paksa bangun ulang paket .data dari aset lokal
 */
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const playDir = join(root, "public", "play");

export const APP_NAME = "ReGrowtopia";
export const REPO_SLUG = "kangrebahancuy-cmyk/growserver-cache";

const trimSlash = (s) => s.replace(/\/+$/, "");

/** Basis URL GitHub Release repo ini — arsip paket data 341 MB. */
export const RELEASE_BASE = `https://github.com/${REPO_SLUG}/releases/download`;

/** Basis raw repo ini — sumber pemulihan file client (self-hosted). */
export const SELF_CACHE_BASE = trimSlash(
  process.env.CLIENT_CACHE_BASE ||
    `https://raw.githubusercontent.com/${REPO_SLUG}/main/public/play`,
);

const force = process.argv.includes("--force");
const wantData = process.argv.includes("--data");
const rtLoaderPath = "WebLoaderData/RTLoader.js";

export function detectVersion(text) {
  return text.match(/var gameVersion = "([^"]+)"/)?.[1] || "";
}

export function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function patchRtLoader(text) {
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

/**
 * Shim penulisan-ulang URL server_data.php — dipasang di AWAL glue .js
 * (file yang sama juga dipakai sebagai worker script pthread, jadi shim
 * aktif di semua realm yang memanggil fetch/XHR).
 */
export const URL_SHIM = `/* GROWSERVER_URL_SHIM v1: rewrite URL server_data.php ke origin halaman.
   Web client ReGrowtopia membangun URL dari window.location.hostname tanpa
   port (mis. https://localhost/...), sehingga saat halaman /play dibuka di
   http://localhost:4321 request server_data selalu gagal. Semua fetch/XHR
   yang menuju /growtopia/server_data.php ditulis ulang ke origin aktual. */
(function () {
  var g = typeof self !== "undefined" ? self : this;
  if (!g || g.__growserverUrlShim) return;
  g.__growserverUrlShim = 1;
  var PATH = "/growtopia/server_data.php";
  function rewrite(u) {
    try {
      var s = String(u);
      if (s.indexOf("growtopia/server_data.php") === -1) return u;
      var q = "";
      try { q = new URL(s, location.href).search || ""; } catch (e) {}
      return location.origin + PATH + q;
    } catch (e) {
      return u;
    }
  }
  if (typeof g.fetch === "function") {
    var of = g.fetch;
    g.fetch = function (input, init) {
      try {
        var u = typeof input === "string" ? input : input && input.url;
        if (u) {
          var r = rewrite(u);
          if (r !== u) return of.call(g, r, init);
        }
      } catch (e) {}
      return of.apply(g, arguments);
    };
  }
  if (typeof g.XMLHttpRequest === "function" && g.XMLHttpRequest.prototype) {
    var oo = g.XMLHttpRequest.prototype.open;
    g.XMLHttpRequest.prototype.open = function () {
      try {
        if (arguments[1]) {
          var r = rewrite(arguments[1]);
          if (r !== arguments[1]) arguments[1] = r;
        }
      } catch (e) {}
      return oo.apply(this, arguments);
    };
  }
})();
`;

/** Pasang URL_SHIM di awal glue code (idempotent). */
export function patchGlueUrlShim(text) {
  if (text.includes("GROWSERVER_URL_SHIM")) return { text, alreadyPatched: true };
  return { text: URL_SHIM + text };
}

export function clientEntries(version) {
  return [
    { local: rtLoaderPath },
    { local: "WebLoaderData/GameInterstitial.js" },
    { local: "WebLoaderData/logo.png" },
    { local: `${APP_NAME}-${version}.js` },
    { local: `${APP_NAME}-${version}.wasm` },
  ];
}

/** Unduh `url` (mengikuti redirect) dan streaming-kan ke `target`. */
async function fetchTo(url, target) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} — ${url}`);
  mkdirSync(dirname(target), { recursive: true });
  await pipeline(Readable.fromWeb(res.body), createWriteStream(target));
}

export function cleanStaleFiles(version) {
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

export function writeRedirects(version) {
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

export function writeHeaders(version) {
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
  console.log("sinkronisasi client regrowtopia (self-hosted di repo ini)");
  console.log(`  sumber pemulihan : ${SELF_CACHE_BASE}`);
  mkdirSync(playDir, { recursive: true });

  // 1. RTLoader.js = orakel versi (lokal dulu; barunya dari raw repo ini).
  const rtTarget = join(playDir, rtLoaderPath);
  let rtText = existsSync(rtTarget) ? readFileSync(rtTarget, "utf-8") : null;
  if (force || !rtText) {
    try {
      const res = await fetch(`${SELF_CACHE_BASE}/${rtLoaderPath}`, { redirect: "follow" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const remote = await res.text();
      const remoteVersion = detectVersion(remote);
      if (!remoteVersion) throw new Error("tidak memuat versi");
      if (!rtText || force || compareVersions(remoteVersion, detectVersion(rtText)) > 0) {
        rtText = remote;
        console.log("  > WebLoaderData/RTLoader.js diambil dari raw repo ini");
      }
    } catch (err) {
      if (!rtText) {
        console.error(`  x RTLoader.js tidak ada lokal dan ${SELF_CACHE_BASE} tidak terjangkau (${err.message})`);
        console.error('    Jalankan GitHub Action "Sync web client cache" di repo ini, atau');
        console.error("    pastikan checkout Anda memuat public/play/ (file client di-commit ke repo).");
        process.exit(1);
      }
      console.warn(`  ! raw repo tidak terjangkau (${err.message}) — memakai file lokal`);
    }
  }

  const version = detectVersion(rtText);
  if (!version) {
    console.error("  x RTLoader.js lokal tidak memuat versi — jalankan ulang Action sync-client.");
    process.exit(1);
  }

  // 2. Patch RTLoader (idempotent) lalu tulis.
  const patched = patchRtLoader(rtText);
  mkdirSync(dirname(rtTarget), { recursive: true });
  writeFileSync(rtTarget, patched.text, "utf-8");
  if (patched.alreadyPatched) {
    console.log(`  > ${rtLoaderPath} (versi ${version}; sudah dipatch)`);
  } else if (patched.failed) {
    console.log(`  > ${rtLoaderPath} (versi ${version})`);
    console.warn(
      "    ! anchor patch RTLoader tidak ditemukan — override websocketUrl lokal tidak akan berfungsi (produksi tetap aman)",
    );
  } else {
    console.log(`  > ${rtLoaderPath} (versi ${version}; patch websocket override diterapkan)`);
  }

  // 3. Pastikan semua file client ada; pulihkan yang hilang dari raw repo ini.
  let ok = true;
  for (const entry of clientEntries(version)) {
    if (entry.local === rtLoaderPath) continue; // sudah ditangani di atas
    const target = join(playDir, entry.local);
    if (!force && existsSync(target)) {
      console.log(`  = ${entry.local} (sudah ada, lewati)`);
      continue;
    }
    try {
      await fetchTo(`${SELF_CACHE_BASE}/${entry.local}`, target);
      console.log(`  > ${entry.local} OK (raw repo ini)`);
    } catch (err) {
      console.error(`  x ${entry.local}: ${err.message}`);
      ok = false;
    }
  }

  // 4. Patch glue .js dengan URL SHIM (idempotent — dipasang di awal file,
  //    berlaku untuk main thread dan pthread worker).
  const glueName = `${APP_NAME}-${version}.js`;
  const gluePath = join(playDir, glueName);
  if (existsSync(gluePath)) {
    const glueText = readFileSync(gluePath, "utf-8");
    const shim = patchGlueUrlShim(glueText);
    writeFileSync(gluePath, shim.text, "utf-8");
    console.log(
      shim.alreadyPatched
        ? `  > ${glueName} (URL shim server_data sudah terpasang)`
        : `  > ${glueName} (URL shim server_data dipasang — rewrite ke origin halaman)`,
    );
  } else {
    console.warn(`  ! ${glueName} tidak ada — URL shim tidak dipasang`);
    ok = false;
  }

  cleanStaleFiles(version);
  writeRedirects(version);
  writeHeaders(version);

  // 5. Paket data 341 MB: BANGUN LOKAL dari aset public/growtopia — tanpa
  //    unduhan dari mana pun. Aset byte-exact di-commit ke repo oleh Action
  //    "Sync web client cache"; metadata (offset + sha256) tertanam di .js.
  const dataName = `${APP_NAME}-${version}.data`;
  const dataPath = join(playDir, dataName);
  const dataExists = existsSync(dataPath);
  if (!dataExists || wantData) {
    if (!dataExists) {
      console.log("");
      console.log(`paket data ${dataName} belum ada — membangun dari aset lokal public/growtopia…`);
    }
    try {
      const { buildDataIfNeeded } = await import("./build-data.mjs");
      await buildDataIfNeeded({ force: wantData && dataExists });
    } catch (err) {
      console.warn(`  ! ${String(err.message || err).split("\n").join("\n    ")}`);
      if (!existsSync(dataPath)) {
        console.warn("    Alternatif: unduh sekali dari GitHub Release repo ini (stabil, resume):");
        console.warn(`      curl -L -C - -o public/play/${dataName} ${RELEASE_BASE}/client-v${version}/${dataName}`);
        console.warn("    Produksi: hosting file di VPS GrowServer lalu set PUBLIC_DATA_URL.");
      }
      if (wantData) ok = false;
    }
  }

  if (!ok) process.exit(1);
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
