# growserver-cache — Situs Web GrowServer

Situs web untuk GrowServer: landing page, panel status server, dan **web client ReGrowtopia** sehingga pemain bisa main langsung dari browser tanpa install apa pun.

```
Browser (situs ini, mis. https://growserver-cache.netlify.app)
 ├─ /                          landing page + panel status (GET /status GrowServer)
 ├─ /play                      web client ReGrowtopia (Emscripten/WASM)
 │   ├─ POST /growtopia/server_data.php   → alamat server (bridge wss)
 │   ├─ GET  /play/ReGrowtopia-1.52.data  → paket aset 341 MB (hosting di VPS)
 │   └─ wss://<server>:443/               → ENet over WebSocket (subprotocol "binary")
 └─ GrowServer (VPS Anda)
     ├─ Caddy :443        TLS + proxy websocket → localhost:17903, /status → :17900
     ├─ bridge :17903     websocket↔UDP ENet (src/services/websocket-server.ts)
     ├─ game :17091 / http :17900 / login :17901 / cdn :17902
     └─ file ReGrowtopia-1.52.data disajikan lewat Caddy + CORS
```

Dokumentasi lengkap sisi server: [`docs/web-client.md`](https://github.com/kangrebahancuy-cmyk/GrowServer/blob/main/docs/web-client.md) di repo GrowServer.

## Prasyarat

- **GrowServer** (repo `kangrebahancuy-cmyk/GrowServer`) sudah memuat WebSocket ENet bridge — jalankan `bun run dev` di VPS/komputer server.
- Node.js 18+ dan pnpm (`npm i -g pnpm`).
- Domain publik untuk server (untuk produksi). Untuk tes lokal cukup `127.0.0.1`.

## Menjalankan Secara Lokal

1. **Jalankan GrowServer** (di terminal terpisah):

   ```bash
   cd GrowServer
   bun run dev
   # bridge websocket berjalan di ws://127.0.0.1:17903
   ```

2. **Unduh paket data 341 MB** (sekali saja, untuk tes lokal):

   ```bash
   curl -L -o public/play/ReGrowtopia-1.52.data \
     https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.52.data
   ```

3. **Jalankan situs:**

   ```bash
   pnpm install
   pnpm dev
   ```

4. Buka `http://localhost:4321` — panel status harusnya hijau (online). Lalu klik **Main Sekarang** atau buka `http://localhost:4321/play`.

5. Daftar akun lewat tautan **Daftar** (halaman login server di `http://127.0.0.1:17901`), lalu login lewat dialog dalam game (`I have a GrowID`).

> Saat `astro dev`, halaman play otomatis mengarahkan koneksi game ke `ws://127.0.0.1:17903/` (tanpa TLS). Build produksi memakai alamat dari `server_data.php`.

## Konfigurasi

Semua konfigurasi lewat environment variables (lihat [`.env.example`](.env.example)). Untuk lokal, buat file `.env`. Untuk Netlify/Vercel, set di dashboard hosting.

| Variabel | Kegunaan | Default (lokal) |
| --- | --- | --- |
| `PUBLIC_SERVER_NAME` | Nama server di website | `GrowServer` |
| `PUBLIC_GAME_HOST` | Host publik GrowServer untuk `server_data.php` | `127.0.0.1` |
| `PUBLIC_GAME_PORT` | Port publik (443 di produksi) | `17903` |
| `PUBLIC_LOGIN_URL` | Halaman login server | `http://127.0.0.1:17901/login` |
| `PUBLIC_REGISTER_URL` | Halaman daftar server | `http://127.0.0.1:17901/register` |
| `PUBLIC_STATUS_URL` | Endpoint status (`GET /status`) | `http://127.0.0.1:17900/status` |
| `PUBLIC_DATA_URL` | URL file data 341 MB di VPS | kosong (pakai file lokal) |
| `PUBLIC_WEBSOCKET_URL` | Override penuh URL wss (kasus khusus) | kosong |
| `CLIENT_SOURCE_BASE` | Sumber file web client | repo `play.creativeps.eu` Anda |

## Deploy ke Netlify

1. Push repo ini ke GitHub, lalu buat site baru di Netlify dari repo tersebut.
2. Netlify otomatis membaca `netlify.toml` (build `pnpm build`, publish `dist`).
3. Set environment variables (daftar di atas) di **Site settings → Environment variables** sesuai alamat VPS Anda, contoh:

   ```
   PUBLIC_GAME_HOST=play.growserverku.com
   PUBLIC_GAME_PORT=443
   PUBLIC_LOGIN_URL=https://login.growserverku.com/login
   PUBLIC_REGISTER_URL=https://login.growserverku.com/register
   PUBLIC_STATUS_URL=https://play.growserverku.com/status
   PUBLIC_DATA_URL=https://play.growserverku.com/data/ReGrowtopia-1.52.data
   ```

4. Deploy. `server_data.php` dilayani oleh fungsi serverless untuk semua metode HTTP; header COOP/COEP diatur oleh `public/_headers`.

Vercel juga didukung (`vercel.json` + `api/server-data.js`).

## Setup Sisi Server (Produksi)

Di VPS GrowServer:

1. `configs/server.toml` — isi bagian `[web]`:

   ```toml
   [web]
   enabled = true
   port = 17903
   public_host = "play.growserverku.com"   # domain publik Anda
   public_port = 443
   ```

   Dan `[server]`:

   ```toml
   [server]
   host = "play.growserverku.com"
   login_domain = "login.growserverku.com"
   ```

2. **Caddy** — aktifkan contoh blok `play.yourdomain.com` di akhir `src/resources/caddy/Caddyfile` (disalin ke `configs/caddy/Caddyfile` saat setup), ganti domainnya, lalu reload Caddy. Blok itu menangani:
   - upgrade websocket → `localhost:17903` (bridge)
   - `/status` → `localhost:17900`
   - `/data/*` → file server untuk paket 341 MB dengan CORS

3. **Paket data 341 MB** — unduh sekali ke VPS:

   ```bash
   sudo mkdir -p /var/www/growserver-data
   sudo curl -L -o /var/www/growserver-data/ReGrowtopia-1.52.data \
     https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.52.data
   ```

4. Arahkan DNS `play.growserverku.com` (dan `login.` / `cdn.` bila dipakai) ke IP VPS, lalu jalankan `bun run start` (atau `start:local` untuk dev).

## File Web Client

File client (`ReGrowtopia-1.52.js`, `.wasm`, `WebLoaderData/`) **tidak disimpan di repo ini** — `scripts/sync-client.mjs` mengunduhnya saat `pnpm dev`/`pnpm build` dari repo `play.creativeps.eu` milik Anda (`CLIENT_SOURCE_BASE`).

- Update client: commit file baru ke repo `play.creativeps.eu`, lalu `pnpm sync:client:force`.
- Script ini juga mempatch `RTLoader.js` agar halaman play bisa meng-override URL WebSocket (untuk dev lokal) dan membuat `public/_redirects` (redirect file data) berdasarkan `PUBLIC_DATA_URL`.

## Struktur Penting

```
├── scripts/sync-client.mjs          unduh + patch web client, generate _redirects
├── src/config.ts                    konfigurasi pusat (env vars)
├── src/pages/index.astro            landing + panel status
├── src/pages/play.astro             halaman game (web client)
├── src/pages/growtopia/server_data.php.ts   endpoint server_data (GET/POST dev)
├── netlify/functions/server-data.mjs fungsi Netlify untuk server_data (semua metode)
├── api/server-data.js               fungsi Vercel (alternatif)
├── public/_headers                  COOP/COEP + cache (Netlify/Cloudflare)
├── netlify.toml / vercel.json       konfigurasi hosting
└── public/growtopia/                aset CDN fallback (path /growtopia/...)
```

## Troubleshooting

| Gejala | Penyebab / solusi |
| --- | --- |
| "This build needs HTTPS (or localhost) and the server headers …" | Header COOP/COEP tidak aktif di `/play`. Di Netlify/Cloudflare sudah diatur `public/_headers`; hosting lain perlu konfigurasi manual. |
| Game terbuka tapi "Can't connect to Creative Growtopia servers" | `server_data.php` mengarah ke host/port yang salah, atau bridge GrowServer tidak berjalan. Cek `PUBLIC_GAME_HOST`/`PUBLIC_GAME_PORT` dan log GrowServer. |
| Gagal mengunduh data (341 MB) | File `ReGrowtopia-1.52.data` belum ada: lokal → unduh ke `public/play/`; produksi → set `PUBLIC_DATA_URL` dan pastikan Caddy menyajikannya dengan CORS. |
| Panel status offline | GrowServer mati, `PUBLIC_STATUS_URL` salah, atau endpoint `/status` tidak bisa diakses publik. |
| Login ditolak ("Invalid GrowID or password") | Akun belum terdaftar (daftar lewat tautan Daftar) atau password salah. |
| Desktop client (exe/apk) tidak bisa connect | Alur desktop tidak berubah — cek hosts file dan `growtopia1.com` seperti di README GrowServer. |
