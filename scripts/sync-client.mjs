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
export const URL_SHIM = `/* GROWSERVER_URL_SHIM v3: rewrite URL server_data.php + trace transport & engine login flow.
   v1: rewrite URL server_data.php ke origin halaman (client membangun URL dari hostname
       tanpa port sehingga selalu gagal di dev).
   v2: log transport: request/respons server_data + koneksi WebSocket ENet.
   v3: log SEMUA request XHR/fetch (termasuk yang gagal diblokir COEP), hook
       WebAssembly import (invoke_*, _emscripten_async_wget2_data, ___cxa_throw),
       decode pesan status engine (invoke index 564 = format pesan), bungkus
       callback onload server_data (agar terlihat kapan engine menerimanya),
       tangkap error/rejection di semua realm (main + pthread worker). Tujuan:
       menemukan di persis tahap mana client macet di "Getting server address...". */
(function () {
  var g = typeof self !== "undefined" ? self : this;
  if (!g || g.__growserverUrlShimV3) return;
  g.__growserverUrlShimV3 = 1;
  var PATH = "/growtopia/server_data.php";
  var DBG = false;
  try {
    var h = location.hostname;
    DBG = h === "localhost" || h === "127.0.0.1" || h === "0.0.0.0" || h === "[::1]";
    if (/[?&]gsdebug(=|%3D)?(1|true|yes|on)?/i.test(location.search)) DBG = true;
  } catch (e) {}
  g.GROWSERVER_DEBUG = DBG;
  var T0 = Date.now();
  var loginPhase = false;      // aktif setelah respons server_data diterima engine
  var loginPhaseStart = 0;
  var invokeLog = [];           // jejak invoke_* selama login phase
  var invokeCount = 0;
  var LAST_ONLOAD_IDX = -1;
  function ts() { return ((Date.now() - T0) / 1000).toFixed(1) + "s"; }
  function dbg() {
    if (!DBG) return;
    try {
      var a = ["[gs " + ts() + "]"];
      for (var i = 0; i < arguments.length; i++) a.push(arguments[i]);
      console.log.apply(console, a);
    } catch (e) {}
  }
  function head(buf, n) {
    try {
      var u = new Uint8Array(buf).subarray(0, n || 120);
      var s = "";
      for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
      return s.replace(/\\r/g, "").replace(/\\n/g, "\\\\n");
    } catch (e) { return "?"; }
  }
  function hex(buf, n) {
    try {
      var u = new Uint8Array(buf).subarray(0, n || 16);
      var s = "";
      for (var i = 0; i < u.length; i++) s += ("0" + u[i].toString(16)).slice(-2) + " ";
      return s;
    } catch (e) { return "?"; }
  }
  function isWorker() {
    try { return typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope; } catch (e) { return false; }
  }
  dbg("shim v3 aktif realm=" + (isWorker() ? "worker" : "main") + " debug=" + DBG);

  // ---- baca string C dari memori wasm (aman: hanya ASCII printable) ----
  function readCStr(ptr, max) {
    try {
      if (!ptr || ptr < 64 || ptr > 0x7ffffff0) return null;
      var heap = g.HEAPU8;
      if (!heap || !heap.buffer) return null;
      if (ptr >= heap.length) return null;
      var s = "";
      var n = Math.min(max || 120, heap.length - ptr, 300);
      for (var i = 0; i < n; i++) {
        var c = heap[ptr + i];
        if (c === 0) break;
        if (c < 32 || c > 126) return null;
        s += String.fromCharCode(c);
      }
      return s.length >= 3 ? s : null;
    } catch (e) { return null; }
  }

  // ---- tangkap error di realm ini (worker crash = kandidat penyebab stuck) ----
  try {
    g.addEventListener("error", function (ev) {
      var extra = "";
      try { if (ev.error && ev.error.stack) extra = " stack=" + String(ev.error.stack).slice(0, 240); } catch (e) {}
      dbg("REALM ERROR: " + (ev.message || "(no message)") + " @" + (ev.filename || "?") + ":" + (ev.lineno || 0) + extra);
    });
    g.addEventListener("unhandledrejection", function (ev) {
      var r = ev && ev.reason;
      var msg = "";
      try { msg = r && (r.stack || r.message) ? String(r.stack || r.message) : String(r); } catch (e) { msg = "?"; }
      dbg("REALM UNHANDLED REJECTION: " + msg.slice(0, 300));
    });
  } catch (e) {}

  function rewrite(u) {
    try {
      var s = String(u);
      if (s.indexOf("growtopia/server_data.php") === -1) return u;
      var q = "";
      try { q = new URL(s, location.href).search || ""; } catch (e) {}
      return location.origin + PATH + q;
    } catch (e) { return u; }
  }

  // ---- fetch: rewrite + log SEMUA permintaan (sukses maupun gagal) ----
  if (typeof g.fetch === "function") {
    var of = g.fetch;
    g.fetch = function (input, init) {
      var u = "?";
      try { u = typeof input === "string" ? input : (input && input.url) || "?"; } catch (e) {}
      var r = rewrite(u);
      var rewritten = r !== u;
      if (rewritten) { dbg("fetch REWRITE " + u + " -> " + r); u = r; input = r; }
      var p = (typeof input === "string") ? of.call(g, input, init) : of.call(g, input, init);
      return p.then(function (res) {
        if (DBG) dbg("fetch RESP " + res.status + " " + u);
        return res;
      }, function (err) {
        dbg("fetch FAIL " + u + " : " + (err && err.message ? err.message : err));
        throw err;
      });
    };
  }

  // ---- XHR: rewrite + log semua aktivitas ----
  if (typeof g.XMLHttpRequest === "function" && g.XMLHttpRequest.prototype) {
    var oo = g.XMLHttpRequest.prototype.open;
    g.XMLHttpRequest.prototype.open = function () {
      var xhr = this;
      var method = String(arguments[0] || "?");
      var url = String(arguments[1] || "?");
      var orig = url;
      var r = rewrite(url);
      if (r !== url) {
        arguments[1] = r;
        url = r;
        dbg("XHR REWRITE " + orig + " -> " + r + " (" + method + ")");
        try {
          xhr.addEventListener("load", function () {
            try {
              if (xhr.responseType === "arraybuffer" && xhr.response) {
                dbg("XHR RESP " + xhr.status + " len=" + xhr.response.byteLength + " body=" + head(xhr.response));
              } else if (!xhr.responseType || xhr.responseType === "text") {
                dbg("XHR RESP " + xhr.status + " len=" + (xhr.responseText || "").length + " body=" + (xhr.responseText || "").slice(0, 140));
              } else {
                dbg("XHR RESP " + xhr.status + " responseType=" + xhr.responseType);
              }
            } catch (e) {}
          });
          xhr.addEventListener("error", function () { dbg("XHR NETWORK ERROR " + xhr.status + " " + url); });
        } catch (e) {}
      }
      var info = { method: method, url: url };
      try {
        xhr.addEventListener("loadend", function () {
          try {
            var st = xhr.status;
            if (loginPhase || st === 0 || st >= 400) {
              dbg("XHR DONE " + info.method + " " + info.url + " -> " + st + (xhr.__gsBlocked ? " (blocked)" : ""));
            }
          } catch (e) {}
        });
      } catch (e) {}
      return oo.apply(this, arguments);
    };
  }

  // ---- WebAssembly import hook: trace invoke_*, wget2, cxa_throw ----
  function wrapImports(imports) {
    try {
      var a = imports && imports.a;
      if (!a) return imports;
      for (var k in a) {
        (function (key, fn) {
          if (typeof fn !== "function") return;
          var want = false;
          if (key.indexOf("invoke_") === 0) want = true;
          else if (key === "_emscripten_async_wget2_data") want = true;
          else if (key === "___cxa_throw" || key === "___cxa_rethrow" || key === "__cxa_throw") want = true;
          if (!want) return;
          a[key] = function () {
            var args = arguments;
            try {
              if (key === "_emscripten_async_wget2_data") {
                dbg("WGET2 url=" + readCStr(args[0]) + " method=" + readCStr(args[1]) + " param=" + readCStr(args[2]) + " onloadIdx=" + args[5] + " onerrorIdx=" + args[6]);
                LAST_ONLOAD_IDX = args[5];
              } else if (key === "___cxa_throw" || key === "___cxa_rethrow" || key === "__cxa_throw") {
                dbg("C++ THROW ptr=" + args[0] + " (exception di engine — cek REALM ERROR berikutnya)");
              } else {
                var idx = args[0];
                invokeCount++;
                if (loginPhase && invokeLog.length < 500) invokeLog.push(key.slice(7) + " " + idx + "(" + Array.prototype.slice.call(args, 1, 6).join(",") + ")");
                if (idx === 564 && args.length >= 2) {
                  var s1 = readCStr(args[1], 160);
                  var s2 = readCStr(args[2], 80);
                  dbg("ENGINE STATUS: " + (s1 || ("?@" + args[1])) + (s2 ? " | " + s2 : ""));
                }
              }
            } catch (e) {}
            return fn.apply(this, args);
          };
        })(k, a[k]);
      }
      dbg("wasm imports dibungkus (invoke/wget2/cxa_throw)");
    } catch (e) {}
    return imports;
  }
  try {
    if (g.WebAssembly && g.WebAssembly.instantiateStreaming) {
      var OIS = g.WebAssembly.instantiateStreaming;
      g.WebAssembly.instantiateStreaming = function (resp, imports) {
        return OIS(resp, wrapImports(imports));
      };
    }
    if (g.WebAssembly && g.WebAssembly.instantiate) {
      var OI = g.WebAssembly.instantiate;
      g.WebAssembly.instantiate = function (x, y) {
        try {
          if (x && x.a) return OI(wrapImports(x), y);
          if (y && y.a) return OI(x, wrapImports(y));
        } catch (e) {}
        return OI.apply(this, arguments);
      };
    }
  } catch (e) {}

  // ---- getWasmTableEntry hook: bungkus callback onload server_data ----
  var gwtPatched = false;
  function patchGWT() {
    if (gwtPatched) return true;
    if (typeof g.getWasmTableEntry !== "function") return false;
    gwtPatched = true;
    var orig = g.getWasmTableEntry;
    g.getWasmTableEntry = function (idx) {
      var f = orig.call(this, idx);
      try {
        if (idx === LAST_ONLOAD_IDX && LAST_ONLOAD_IDX !== -1 && typeof f === "function" && !f.__gsWrapped) {
          var wrapped = function () {
            var a = arguments;
            dbg("ENGINE ONLOAD DIPANGGIL handle=" + a[0] + " userdata=" + a[1] + " len=" + a[3] + " body=" + readCStr(a[2], 130));
            loginPhase = true;
            loginPhaseStart = Date.now();
            try { var r = f.apply(this, a); dbg("ENGINE ONLOAD SELESAI diproses"); return r; }
            catch (e) { dbg("ENGINE ONLOAD THROW: " + (e && (e.stack || e.message) || e)); throw e; }
          };
          try { wrapped.__gsWrapped = 1; } catch (e) {}
          return wrapped;
        }
      } catch (e) {}
      return f;
    };
    dbg("getWasmTableEntry dibungkus");
    return true;
  }
  try {
    var tries = 0;
    var iv = setInterval(function () {
      if (patchGWT() || ++tries > 800) clearInterval(iv);
    }, 25);
  } catch (e) {}

  // ---- WebSocket wrap (log koneksi ENet) ----
  if (DBG && typeof g.WebSocket === "function") {
    var OW = g.WebSocket;
    function GSWrapped(url, protocols) {
      var w = protocols === undefined ? new OW(url) : new OW(url, protocols);
      var proto = protocols === undefined ? "" : Array.isArray(protocols) ? protocols.join(",") : String(protocols);
      dbg("WS NEW " + url + (proto ? " (subprotocol: " + proto + ")" : "") + (isWorker() ? " [worker]" : ""));
      var rf = 0, sf = 0;
      try {
        w.addEventListener("open", function () { dbg("WS OPEN " + url + " proto=" + w.protocol); });
        w.addEventListener("error", function () { dbg("WS ERROR " + url); });
        w.addEventListener("close", function (ev) { dbg("WS CLOSE " + url + " code=" + ev.code + " reason=" + (ev.reason || "")); });
        w.addEventListener("message", function (ev) {
          if (rf < 10) {
            var d = ev.data, n = d && d.byteLength;
            dbg("WS RECV [" + rf++ + "] " + url + " len=" + n + (n > 0 && n <= 64 ? " hex=" + hex(d) : ""));
          } else if (rf === 10) { rf++; dbg("WS RECV ... (log dihentikan setelah 10)"); }
        });
        var os = w.send.bind(w);
        w.send = function (data) {
          if (sf < 10) {
            var n = data && data.byteLength;
            dbg("WS SEND [" + sf++ + "] " + url + " len=" + n + (n > 0 && n <= 64 ? " hex=" + hex(data) : ""));
          }
          return os(data);
        };
      } catch (e) {}
      return w;
    }
    GSWrapped.prototype = OW.prototype;
    try {
      var ks = ["CONNECTING", "OPEN", "CLOSING", "CLOSED"];
      for (var ki = 0; ki < ks.length; ki++) GSWrapped[ks[ki]] = OW[ks[ki]];
    } catch (e) {}
    g.WebSocket = GSWrapped;
  }

  // ---- heartbeat: ringkasan berkala selama login phase ----
  try {
    setInterval(function () {
      if (!loginPhase) return;
      var dt = ((Date.now() - loginPhaseStart) / 1000).toFixed(0);
      if (invokeLog.length) {
        var tail = invokeLog.slice(-8).join(" | ");
        dbg("HEARTBEAT +" + dt + "s invoked=" + invokeCount + " terakhir: " + tail);
      } else {
        dbg("HEARTBEAT +" + dt + "s invoked=" + invokeCount + " (tidak ada invoke tercatat)");
      }
      if (Number(dt) > 120) loginPhase = false;
    }, 8000);
  } catch (e) {}
})();
/* /GROWSERVER_URL_SHIM */

`;


/** Pasang URL_SHIM di awal glue code (idempotent; v1/v2 lama diganti otomatis). */
const OLD_SHIM_RE = /\/\* GROWSERVER_URL_SHIM v[12]:[\s\S]*?\/\* \/GROWSERVER_URL_SHIM \*\/[\r\n]*/;
export function patchGlueUrlShim(text) {
  if (text.includes("GROWSERVER_URL_SHIM v3") && !OLD_SHIM_RE.test(text)) return { text, alreadyPatched: true };
  const upgraded = OLD_SHIM_RE.test(text);
  text = text.replace(OLD_SHIM_RE, "");
  return { text: URL_SHIM + text, upgraded };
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
        : shim.upgraded
          ? `  > ${glueName} (URL shim server_data di-upgrade v1 -> v2 — debug transport aktif di localhost)`
          : `  > ${glueName} (URL shim server_data dipasang — rewrite ke origin halaman; debug transport aktif di localhost)`,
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
