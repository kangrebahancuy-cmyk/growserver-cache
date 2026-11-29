#!/usr/bin/env node
/**
 * Menangkap (capture) file web client ReGrowtopia untuk di-commit ke
 * public/play/ repo ini. Dijalankan oleh GitHub Action
 * `.github/workflows/sync-client.yml` — BUKAN oleh dev/build lokal.
 *
 * Sumber per-file (berurutan): file lokal repo (hasil commit sebelumnya)
 * → situs live CreativePS → mirror repo play.creativeps.eu.
 *
 * - Mode default (tanpa FORCE_LATEST): versi yang sudah ada di repo MENANG;
 *   situs live hanya dihubungi bila ada file yang hilang. Dengan begitu
 *   situs dan build TIDAK bergantung pada CreativePS.
 * - FORCE_LATEST=1: versi tertinggi dari sumber eksternal yang menang —
 *   dipakai untuk update manual saat CreativePS merilis versi baru.
 *
 * Paket data 341 MB (ReGrowtopia-<versi>.data) TIDAK diunduh di sini —
 * asetnya disinkronkan oleh scripts/sync-assets.mjs, dan arsip .data
 * diunggah sebagai GitHub Release (lihat sync-client.yml).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  APP_NAME,
  compareVersions,
  detectVersion,
  patchRtLoader,
  writeHeaders,
  cleanStaleFiles,
} from "./sync-client.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const playDir = join(root, "public", "play");
const rtLoaderPath = "WebLoaderData/RTLoader.js";

const forceLatest = /^(1|true|yes)$/i.test(process.env.FORCE_LATEST || "");
const trimSlash = (s) => s.replace(/\/+$/, "");

const LIVE_BASE = trimSlash(
  process.env.CLIENT_SOURCE_BASE || "https://play.creativeps.eu/creativegrowtopia_web",
);
const MIRROR_BASE = trimSlash(
  process.env.CLIENT_MIRROR_BASE ||
    "https://raw.githubusercontent.com/kangrebahancuy-cmyk/play.creativeps.eu/main/creativegrowtopia_web",
);

async function fetchUrl(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

/** Validasi kasar isi file agar halaman error CDN tidak ikut ter-commit. */
function looksValid(relPath, bytes) {
  const head = Array.from(bytes.slice(0, 8));
  const startsWith = (...sig) => sig.every((b, i) => head[i] === b);
  if (relPath.endsWith(".wasm")) return startsWith(0x00, 0x61, 0x73, 0x6d); // \0asm
  if (relPath.endsWith(".png")) return startsWith(0x89, 0x50, 0x4e, 0x47); // \x89PNG
  if (relPath === rtLoaderPath) {
    const text = Buffer.from(bytes).toString("utf-8");
    return !!detectVersion(text);
  }
  if (relPath.endsWith("GameInterstitial.js")) return bytes.length > 500;
  if (new RegExp(`^${APP_NAME}-[\\d.]+\\.js$`).test(relPath)) {
    return bytes.length > 100_000 && head[0] !== 0x3c; // bukan "<!DOCTYPE" error page
  }
  return bytes.length > 0;
}

async function grab(relPath) {
  let lastError;
  for (const [base, src] of [
    [LIVE_BASE, "live creativeps"],
    [MIRROR_BASE, "mirror repo"],
  ]) {
    try {
      const res = await fetchUrl(`${base}/${relPath}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!looksValid(relPath, bytes)) throw new Error("konten tidak valid (bukan file client)");
      const target = join(playDir, relPath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      return src;
    } catch (err) {
      lastError = new Error(`${err.message} — ${base}/${relPath}`);
    }
  }
  throw lastError;
}

async function acquireRtLoader(localVersion) {
  // Kandidat: lokal (bila ada) + live + mirror. Yang menang: versi
  // tertinggi. Mode default: lokal selalu menang dari yang lebih lama,
  // tapi kandidat eksternal yang LEBIH BARU tetap diabaikan kecuali
  // FORCE_LATEST — supaya situs tidak bergantung pada ritme rilis CreativePS.
  const candidates = [];
  if (existsSync(join(playDir, rtLoaderPath))) {
    const text = readFileSync(join(playDir, rtLoaderPath), "utf-8");
    const version = detectVersion(text);
    if (version) candidates.push({ text, src: "lokal", version });
  }
  if (forceLatest || !localVersion) {
    for (const [base, src] of [
      [LIVE_BASE, "live"],
      [MIRROR_BASE, "mirror"],
    ]) {
      try {
        const res = await fetchUrl(`${base}/${rtLoaderPath}`);
        const text = await res.text();
        const version = detectVersion(text);
        if (version) candidates.push({ text, src, version });
        else console.warn(`  ! RTLoader dari ${src} tidak memuat versi — dilewati`);
      } catch {
        /* sumber tidak terjangkau — lanjut */
      }
    }
  }
  if (!candidates.length) throw new Error("RTLoader.js tidak tersedia (lokal, live, dan mirror gagal)");
  candidates.sort((a, b) => compareVersions(b.version, a.version));
  const winner = candidates[0];
  if (winner.src !== "lokal" && localVersion && !forceLatest && compareVersions(winner.version, localVersion) < 0) {
    // tidak akan terjadi (sort menurunkan), jaga-jaga saja
    return candidates.find((c) => c.src === "lokal") || winner;
  }
  return winner;
}

async function main() {
  console.log("capture web client regrowtopia");
  console.log(`  live   : ${LIVE_BASE}`);
  console.log(`  mirror : ${MIRROR_BASE}`);
  console.log(`  mode   : ${forceLatest ? "FORCE_LATEST (ambil versi terbaru eksternal)" : "repo-first (mandiri)"}`);
  mkdirSync(playDir, { recursive: true });

  const localVersion = existsSync(join(playDir, rtLoaderPath))
    ? detectVersion(readFileSync(join(playDir, rtLoaderPath), "utf-8"))
    : "";
  if (localVersion && !forceLatest) {
    console.log(`  versi lokal: ${localVersion} — dipakai apa adanya (tidak menghubungi live)`);
  }

  const rt = await acquireRtLoader(localVersion);
  const version = rt.version;
  if (!version) throw new Error("versi client tidak terdeteksi");

  // Tulis + patch RTLoader.
  const patched = patchRtLoader(rt.text);
  mkdirSync(dirname(join(playDir, rtLoaderPath)), { recursive: true });
  writeFileSync(join(playDir, rtLoaderPath), patched.text, "utf-8");
  console.log(
    `  > ${rtLoaderPath} (versi ${version}, sumber ${rt.src}${patched.alreadyPatched ? "; sudah dipatch" : patched.failed ? "; PATCH GAGAL" : "; dipatch"})`,
  );
  if (patched.failed) {
    console.warn("    ! anchor patch tidak ditemukan — override websocketUrl dev lokal tidak aktif (produksi aman)");
  }

  // File client lainnya: pakai yang lokal bila versinya cocok, selebihnya ambil.
  const entries = [
    "WebLoaderData/GameInterstitial.js",
    "WebLoaderData/logo.png",
    `${APP_NAME}-${version}.js`,
    `${APP_NAME}-${version}.wasm`,
  ];
  const keepLocal = !forceLatest && rt.src === "lokal";
  let ok = true;
  for (const relPath of entries) {
    const target = join(playDir, relPath);
    if (keepLocal && existsSync(target)) {
      console.log(`  = ${relPath} (lokal, lewati)`);
      continue;
    }
    try {
      const src = await grab(relPath);
      console.log(`  > ${relPath} OK (${src})`);
    } catch (err) {
      console.error(`  x ${relPath}: ${err.message}`);
      ok = false;
    }
  }

  cleanStaleFiles(version);
  writeHeaders(version);
  writeFileSync(join(root, ".client-version"), version, "utf-8");
  console.log(`  versi tertulis ke .client-version: ${version}`);

  if (!ok) {
    console.error("Capture tidak lengkap — periksa sumber live/mirror lalu jalankan ulang Action.");
    process.exit(1);
  }
  console.log("capture selesai.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
