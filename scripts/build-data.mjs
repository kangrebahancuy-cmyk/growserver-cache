#!/usr/bin/env node
/**
 * Bangun paket data web client (ReGrowtopia-<versi>.data) SECARA LOKAL dari
 * aset yang sudah ada di public/growtopia — TANPA mengunduh apa pun dari
 * CreativePS.
 *
 * Cara kerja:
 * - Metadata paket (daftar file + offset start/end + package_uuid) tertanam
 *   di dalam ReGrowtopia-<versi>.js pada panggilan `})({files:[…]})`.
 * - File .data sendiri hanyalah hasil konkatensi isi semua file sesuai
 *   urutan offset tersebut — tanpa header/trailer apa pun.
 * - Script ini membaca metadata dari .js lokal, memeriksa bahwa setiap file
 *   aset ada di public/growtopia dengan ukuran yang persis, lalu merangkai
 *   file demi file menjadi public/play/ReGrowtopia-<versi>.data.
 *
 * Usage:
 *   node scripts/build-data.mjs            # bangun bila belum ada
 *   node scripts/build-data.mjs --force    # bangun ulang walau sudah ada
 *
 * Dipanggil otomatis oleh scripts/sync-client.mjs (pnpm dev / pnpm build /
 * pnpm sync:data) bila paket .data belum ada dan aset lokal lengkap.
 */
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const playDir = join(root, "public", "play");
const assetsDir = join(root, "public", "growtopia");
const APP_NAME = "ReGrowtopia";

/** Deteksi versi client dari RTLoader.js. */
export function detectVersion(text) {
  return text.match(/var gameVersion = "([^"]+)"/)?.[1] || "";
}

/** Ambil metadata paket yang tertanam di glue code .js (object literal JS). */
export function extractMetadata(jsSource) {
  const i = jsSource.indexOf("})({files:");
  if (i < 0) throw new Error("metadata paket tidak ditemukan di dalam file .js");
  const start = i + 3; // loncati '})('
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
  // Literal JS dengan key tanpa kutip — murni data; tolak bila berisi kode.
  if (/[\r\n;=()]|function|=>/.test(literal.replace(/\\./g, ""))) {
    throw new Error("metadata paket berisi karakter tak terduga — tolak evaluasi");
  }
  return eval("(" + literal + ")");
}

/**
 * Bangun public/play/ReGrowtopia-<versi>.data dari aset lokal.
 * Melempar Error (tanpa process.exit) supaya bisa dipanggil script lain.
 */
export async function buildDataIfNeeded({ force = false } = {}) {
  const rtPath = join(playDir, "WebLoaderData", "RTLoader.js");
  if (!existsSync(rtPath)) throw new Error("WebLoaderData/RTLoader.js tidak ada — jalankan pnpm sync:client dulu");
  const version = detectVersion(readFileSync(rtPath, "utf-8"));
  if (!version) throw new Error("versi client tidak terdeteksi dari RTLoader.js");
  const jsPath = join(playDir, `${APP_NAME}-${version}.js`);
  if (!existsSync(jsPath)) throw new Error(`${APP_NAME}-${version}.js tidak ada di public/play/`);
  const dataName = `${APP_NAME}-${version}.data`;
  const dataPath = join(playDir, dataName);
  if (existsSync(dataPath) && !force) {
    console.log(`= ${dataName} sudah ada (pakai --force untuk bangun ulang)`);
    return dataPath;
  }

  console.log(`membangun ${dataName} dari aset lokal public/growtopia (tanpa unduhan)`);
  const meta = extractMetadata(readFileSync(jsPath, "utf-8"));
  const files = meta.files;
  if (!Array.isArray(files) || files.length === 0) throw new Error("metadata paket kosong / tidak dikenali");
  console.log(`  metadata : ${files.length} file, total ${meta.remote_package_size} byte (${(meta.remote_package_size / 1048576).toFixed(1)} MiB)`);

  // 1. Pastikan setiap file aset ada dan ukurannya persis.
  const missing = [];
  const mismatched = [];
  for (const f of files) {
    const rel = f.filename.replace(/^\//, "");
    const p = join(assetsDir, rel);
    const want = f.end - f.start;
    let size;
    try {
      size = statSync(p).size;
    } catch {
      missing.push(rel);
      continue;
    }
    if (size !== want) mismatched.push(`${rel} (harus ${want} byte, ada ${size} byte)`);
  }
  if (missing.length || mismatched.length) {
    const lines = ["aset di public/growtopia belum lengkap / versinya berbeda:"];
    if (missing.length) {
      lines.push(`  - ${missing.length} file hilang, contoh: ${missing.slice(0, 3).join(", ")}`);
    }
    if (mismatched.length) {
      lines.push(`  - ${mismatched.length} file ukurannya tidak cocok, contoh: ${mismatched[0]}`);
    }
    lines.push("Jalankan GitHub Action \"Sync web client cache\" di repo ini lalu git pull, atau unduh paket .data dari GitHub Release repo ini.");
    throw new Error(lines.join("\n"));
  }

  // 2. Rangkai paket .data sesuai urutan offset.
  mkdirSync(playDir, { recursive: true });
  await new Promise((resolve, reject) => {
    const out = createWriteStream(dataPath);
    const hash = createHash("sha256");
    let written = 0;
    let lastPct = -1;
    out.on("error", reject);
    for (const f of files) {
      const p = join(assetsDir, f.filename.replace(/^\//, ""));
      const content = readFileSync(p); // ukuran sudah diverifikasi di atas
      out.write(content);
      hash.update(content);
      written += content.length;
      const pct = Math.floor((written / meta.remote_package_size) * 100);
      if (pct !== lastPct && pct % 5 === 0) {
        lastPct = pct;
        process.stdout.write(`  progres ${pct}% (${(written / 1048576).toFixed(0)} MiB)\r`);
      }
    }
    out.end(() => {
      process.stdout.write("\n");
      if (written !== meta.remote_package_size) {
        reject(new Error(`total byte tidak cocok: ${written} != ${meta.remote_package_size}`));
        return;
      }
      console.log(`  > ${dataName} selesai: ${written} byte`);
      const sha = hash.digest("hex");
      const wantSha = String(meta.package_uuid || "").replace(/^sha256-/, "");
      if (wantSha) {
        if (sha === wantSha) {
          console.log(`  > sha256 cocok dengan package_uuid (${sha.slice(0, 16)}…) — paket identik dengan resmi`);
        } else {
          console.warn(`  ! sha256 berbeda dengan package_uuid (${sha.slice(0, 16)}… != ${wantSha.slice(0, 16)}…)`);
          console.warn("    Ini wajar bila aset di public/growtopia adalah snapshot versi lain;");
          console.warn("    paket tetap valid asal seluruh file lolos pemeriksaan ukuran.");
        }
      }
      resolve(dataPath);
    });
  });
  return dataPath;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  buildDataIfNeeded({ force: process.argv.includes("--force") }).catch((err) => {
    console.error(`x ${err.message}`);
    process.exit(1);
  });
}
