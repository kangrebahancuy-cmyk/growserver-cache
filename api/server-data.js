/**
 * Fungsi Vercel untuk /growtopia/server_data.php (alternatif hosting selain
 * Netlify). Web client ReGrowtopia meng-POST form ke endpoint ini dan fetch
 * bridge-nya menolak redirect, jadi harus membalas 200 langsung.
 * vercel.json mengarahkan rute ini ke fungsi tersebut.
 *
 * Nilai konfigurasi dibaca dari environment variables Vercel — sama persis
 * dengan yang dipakai build Astro (lihat .env.example).
 */
export default function handler(req, res) {
  const host = process.env.PUBLIC_GAME_HOST || "127.0.0.1";
  const port = process.env.PUBLIC_GAME_PORT || "17903";
  const loginUrl = process.env.PUBLIC_LOGIN_URL || "http://127.0.0.1:17901/login";

  const body = [
    `server|${host}`,
    `port|${port}`,
    `loginurl|${loginUrl}`,
    "meta|GrowServer_0",
    "RTENDMARKERBS1001",
    "",
  ].join("\n");

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(body);
}
