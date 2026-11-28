import type { APIRoute } from "astro";
import { buildServerData } from "../../config";

/**
 * Endpoint /growtopia/server_data.php
 *
 * Web client ReGrowtopia mengambil alamat server dari endpoint ini relatif
 * terhadap origin halaman (sama seperti client desktop dari growtopia1.com).
 * Client mem-POST form (protocol/version/platform) dan fetch bridge-nya
 * menolak redirect (redirect: "manual"), jadi endpoint ini harus membalas
 * 200 langsung — lihat netlify.toml untuk routing POST di produksi
 * (fungsi serverless netlify/functions/server-data.mjs).
 */

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
};

export const GET: APIRoute = () => {
  return new Response(buildServerData(), { headers });
};

export const POST: APIRoute = () => {
  return new Response(buildServerData(), { headers });
};
