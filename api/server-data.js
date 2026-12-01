/**
 * Fungsi Vercel untuk /growtopia/server_data.php (alternatif hosting selain
 * Netlify). Web client ReGrowtopia meng-POST form ke endpoint ini dan fetch
 * bridge-nya menolak redirect, jadi harus membalas 200 langsung.
 * vercel.json mengarahkan rute ini ke fungsi tersebut.
 *
 * Isi respons harus persis sama dengan buildServerData() di src/config.ts:
 * parser di dalam .wasm client 1.53 hanya menerima field `server` dengan
 * nilai "ws.creativeps.eu" (hardcoded di wasm), dan `loginurl`/`meta`
 * tidak dibaca client ini.
 */
export default function handler(req, res) {
  const port = process.env.PUBLIC_GAME_PORT || "17903";

  const body = [
    "server|ws.creativeps.eu",
    `port|${port}`,
    "RTENDMARKERBS1001",
  ].join("\n");

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(body);
}
