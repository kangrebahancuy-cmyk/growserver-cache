#!/usr/bin/env node
/**
 * Syncs the ReGrowtopia web client (the copy in the play.creativeps.eu
 * repository) into public/play/ and generates the hosting redirect rules.
 *
 * - Downloads the loader, engine and asset files (~5.7 MB total).
 * - Patches WebLoaderData/RTLoader.js so the play page can override the
 *   WebSocket URL (used for local ws:// testing; production relies on
 *   /growtopia/server_data.php).
 * - Regenerates public/_redirects (trailing slash for /play, data package
 *   redirect from PUBLIC_DATA_URL).
 *
 * The 341 MB ReGrowtopia-1.52.data asset pack is NEVER downloaded here.
 * For local testing, fetch it once with:
 *   curl -L -o public/play/ReGrowtopia-1.52.data \
 *     https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.52.data
 * In production, host it on the GrowServer VPS and set PUBLIC_DATA_URL.
 *
 * Usage:
 *   node scripts/sync-client.mjs            # download missing files only
 *   node scripts/sync-client.mjs --force    # re-download everything
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const force = process.argv.includes("--force");
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const playDir = join(root, "public", "play");

const CLIENT_SOURCE_BASE =
  process.env.CLIENT_SOURCE_BASE || "https://raw.githubusercontent.com/kangrebahancuy-cmyk/play.creativeps.eu/main/creativegrowtopia_web";

const FILES = [
  { remote: "ReGrowtopia-1.52.js", local: "ReGrowtopia-1.52.js", kind: "text" },
  { remote: "ReGrowtopia-1.52.wasm", local: "ReGrowtopia-1.52.wasm", kind: "binary" },
  { remote: "WebLoaderData/RTLoader.js", local: "WebLoaderData/RTLoader.js", kind: "rtloader" },
  { remote: "WebLoaderData/GameInterstitial.js", local: "WebLoaderData/GameInterstitial.js", kind: "text" },
  { remote: "WebLoaderData/logo.png", local: "WebLoaderData/logo.png", kind: "binary" },
];

const RTLOADER_ANCHOR = "var Module = {\n\tdownloadDataPackage: DownloadGameData,";
const RTLOADER_PATCH =
  "var Module = {\n" +
  "\t/* growserver web bridge: websocket url override (window.GROWSERVER_CLIENT_CONFIG in the play page) */\n" +
  "\twebsocket: (window.GROWSERVER_CLIENT_CONFIG && window.GROWSERVER_CLIENT_CONFIG.websocketUrl) ? { url: window.GROWSERVER_CLIENT_CONFIG.websocketUrl } : undefined,\n" +
  "\tdownloadDataPackage: DownloadGameData,";

async function download(entry) {
  const url = `${CLIENT_SOURCE_BASE}/${entry.remote}`;
  const target = join(playDir, entry.local);

  if (!force && existsSync(target)) {
    console.log(`  = ${entry.local} (sudah ada, lewati)`);
    return;
  }

  console.log(`  > ${entry.local} ...`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`gagal mengunduh ${url}: HTTP ${response.status}`);
  }

  mkdirSync(dirname(target), { recursive: true });

  if (entry.kind === "binary") {
    const bytes = new Uint8Array(await response.arrayBuffer());
    writeFileSync(target, bytes);
  } else {
    let text = await response.text();
    if (entry.kind === "rtloader") {
      if (text.includes("GROWSERVER_CLIENT_CONFIG")) {
        console.log("    (rtloader sudah dipatch, patch dilewati)");
      } else if (text.includes(RTLOADER_ANCHOR)) {
        text = text.replace(RTLOADER_ANCHOR, RTLOADER_PATCH);
        console.log("    (patch websocket override diterapkan)");
      } else {
        console.warn("    ! anchor patch RTLoader tidak ditemukan — file dipakai tanpa patch");
        console.warn("    ! override websocketUrl lokal tidak akan berfungsi (produksi tetap aman)");
      }
    }
    writeFileSync(target, text, "utf-8");
  }
}

function writeRedirects() {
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
      `/play/ReGrowtopia-1.52.data ${dataUrl} 302`,
      "",
    );
  }

  writeFileSync(join(root, "public", "_redirects"), lines.join("\n") + "\n", "utf-8");
  console.log(dataUrl ? `  _redirects: /play/ReGrowtopia-1.52.data -> ${dataUrl}` : "  _redirects: tanpa redirect data package (PUBLIC_DATA_URL kosong)");
}

async function main() {
  console.log(`sinkronisasi client regrowtopia dari:`);
  console.log(`  ${CLIENT_SOURCE_BASE}`);
  mkdirSync(playDir, { recursive: true });

  for (const entry of FILES) {
    await download(entry);
  }

  await writeRedirects();

  const dataFile = join(playDir, "ReGrowtopia-1.52.data");
  if (!existsSync(dataFile) && !(process.env.PUBLIC_DATA_URL || "").trim()) {
    console.log("");
    console.log("PERHATIAN: ReGrowtopia-1.52.data (341 MB) belum ada.");
    console.log("Untuk tes lokal, unduh sekali:");
    console.log("  curl -L -o public/play/ReGrowtopia-1.52.data \\");
    console.log("    https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.52.data");
    console.log("Untuk produksi, hosting di VPS GrowServer lalu set PUBLIC_DATA_URL.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
