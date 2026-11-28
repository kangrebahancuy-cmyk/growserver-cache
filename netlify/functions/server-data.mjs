/**
 * Fungsi Netlify untuk /growtopia/server_data.php.
 *
 * Web client ReGrowtopia meng-POST form (protocol/version/platform) ke
 * endpoint ini dan fetch bridge-nya menolak redirect, jadi hosting statis
 * harus membalas 200 langsung untuk semua metode. netlify.toml mengarahkan
 * rute ini ke fungsi tersebut (status 200, force).
 *
 * Nilai konfigurasi dibaca dari environment variables Netlify — sama
 * persis dengan yang dipakai build Astro (lihat .env.example).
 */
export default async () => {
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

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
    body,
  };
};
