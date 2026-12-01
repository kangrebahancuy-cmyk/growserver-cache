/**
 * Fungsi Netlify untuk /growtopia/server_data.php.
 *
 * Web client ReGrowtopia meng-POST form (protocol/version/platform) ke
 * endpoint ini dan fetch bridge-nya menolak redirect, jadi hosting statis
 * harus membalas 200 langsung untuk semua metode. netlify.toml mengarahkan
 * rute ini ke fungsi tersebut (status 200, force).
 *
 * Isi respons harus persis sama dengan buildServerData() di src/config.ts:
 * parser di dalam .wasm client 1.53 hanya menerima field `server` dengan
 * nilai "ws.creativeps.eu" (hardcoded di wasm), dan `loginurl`/`meta`
 * tidak dibaca client ini. Koneksi ENet web client diarahkan lewat
 * Module.websocket.url di halaman /play, bukan lewat field `server`.
 */
export default async () => {
  const port = process.env.PUBLIC_GAME_PORT || "17903";

  const body = [
    "server|ws.creativeps.eu",
    `port|${port}`,
    "RTENDMARKERBS1001",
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
