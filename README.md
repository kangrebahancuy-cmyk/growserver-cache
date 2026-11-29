# growserver-cache — Situs Web GrowServer

Situs web untuk GrowServer: landing page, panel status server, dan **web client ReGrowtopia** sehingga pemain bisa main langsung dari browser tanpa install apa pun.

```
Browser (situs ini, mis. https://growserver-cache.netlify.app)
 ├─ /                          landing page + panel status (GET /status GrowServer)
 ├─ /play                      web client ReGrowtopia (Emscripten/WASM)
 │   ├─ POST /growtopia/server_data.php   → alamat server (bridge wss)
 │   ├─ GET  /play/ReGrowtopia-<versi>.data → paket aset 341 MB (hosting di VPS)
 │   └─ wss://<server>:443/               → ENet over WebSocket (subprotocol "binary")
 └─ GrowServer (VPS Anda)
     ├─ Caddy :443        TLS + proxy websocket → localhost:17903, /status → :17900
     ├─ bridge :17903     websocket↔UDP ENet (src/services/websocket-server.ts)
     ├─ game :17091 / http :17900 / login :17901 / cdn :17902
     └─ file ReGrowtopia-<versi>.data disajikan lewat Caddy + CORS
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

2. **Unduh paket data 341 MB** (sekali saja, untuk tes lokal). Versi client saat ini **1.53** — versi 1.52 sudah dihapus dari server CreativePS. Sumber mirror GitHub (stabil, mendukung resume):

   ```bash
   curl -L -C - -o public/play/ReGrowtopia-1.53.data https://github.com/kangrebahancuy-cmyk/play.creativeps.eu/releases/download/client-v1.53/ReGrowtopia-1.53.data
   ```

   Alternatif langsung dari CreativePS (bila jaringan Anda bisa menjangkaunya):

   ```bash
   curl -L -C - -o public/play/ReGrowtopia-1.53.data https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.53.data
   ```

   Jika muncul `curl: (7) Failed to connect`, lihat tabel Troubleshooting di bawah.

3. **Jalankan situs:**

   ```bash
   pnpm install
   pnpm dev
   ```

   > pnpm 10 memblokir build script dependency (`esbuild`, `sharp`) secara default. Repo ini sudah mengizinkan keduanya lewat `pnpm.onlyBuiltDependencies` di `package.json`. Jika error `ERR_PNPM_IGNORED_BUILDS` masih muncul (mis. clone lama), jalankan `pnpm approve-builds` lalu pilih `esbuild` + `sharp`.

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
| `CLIENT_SOURCE_BASE` | Sumber utama file web client | situs live CreativePS |
| `CLIENT_MIRROR_BASE` | Sumber cadangan file web client | repo `play.creativeps.eu` Anda |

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
   PUBLIC_DATA_URL=https://play.growserverku.com/data/ReGrowtopia-1.53.data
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
   sudo curl -L -C - -o /var/www/growserver-data/ReGrowtopia-1.53.data \
     https://github.com/kangrebahancuy-cmyk/play.creativeps.eu/releases/download/client-v1.53/ReGrowtopia-1.53.data
   ```

   Ganti `1.53` sesuai versi client yang berlaku (jalankan `pnpm sync:client` untuk melihat versi terkini; alternatif sumber: `https://play.creativeps.eu/creativegrowtopia_web/ReGrowtopia-1.53.data`).

4. Arahkan DNS `play.growserverku.com` (dan `login.` / `cdn.` bila dipakai) ke IP VPS, lalu jalankan `bun run start` (atau `start:local` untuk dev).

## File Web Client

File client (`ReGrowtopia-<versi>.js`, `.wasm`, `WebLoaderData/`) **tidak disimpan di repo ini** — `scripts/sync-client.mjs` mengunduhnya saat `pnpm dev`/`pnpm build`:

- **Versi terdeteksi otomatis** dari `WebLoaderData/RTLoader.js` (saat ini 1.53). Update client di sisi CreativePS (mis. 1.52 → 1.53) ditangani tanpa mengubah apa pun — versi 1.52 memang sudah dihapus dari server mereka.
- Sumber utama: situs live CreativePS. Bila tidak terjangkau (mis. diblokir ISP), otomatis fallback ke **mirror** di repo `play.creativeps.eu` (`CLIENT_MIRROR_BASE`), lalu ke file lokal yang sudah ada (mode offline) — `pnpm dev` tetap jalan.
- Mirror di-refresh otomatis oleh **GitHub Actions** di repo `play.creativeps.eu` (`.github/workflows/mirror-client.yml`), yang juga menerbitkan **paket data 341 MB sebagai GitHub Release** — sumber unduhan paling stabil untuk jaringan yang tidak bisa menjangkau play.creativeps.eu.
- Script ini juga mem-patch `RTLoader.js` (override URL WebSocket untuk dev lokal, kompatibel LF/CRLF) dan membuat `public/_redirects` + `public/_headers` sesuai versi client.
- Paksa unduh ulang semua file: `pnpm sync:client:force`.

## Struktur Penting

```
├── scripts/sync-client.mjs          unduh + patch web client, generate _redirects/_headers
├── src/config.ts                    konfigurasi pusat (env vars)
├── src/pages/index.astro            landing + panel status
├── src/pages/play.astro             halaman game (web client)
├── src/pages/growtopia/server_data.php.ts   endpoint server_data (GET/POST dev)
├── netlify/functions/server-data.mjs fungsi Netlify untuk server_data (semua metode)
├── api/server-data.js               fungsi Vercel (alternatif)
├── public/_headers                  COOP/COEP + cache (dibuat ulang oleh sync)
├── netlify.toml / vercel.json       konfigurasi hosting
└── public/growtopia/                aset CDN fallback (path /growtopia/...)
```

## Troubleshooting

| Gejala | Penyebab / solusi |
| --- | --- |
| `ERR_PNPM_IGNORED_BUILDS (esbuild, sharp)` saat `pnpm install` | pnpm 10 memblokir build script dependency. Sudah diizinkan lewat `pnpm.onlyBuiltDependencies` di `package.json` (pastikan `git pull`); bila masih muncul, jalankan `pnpm approve-builds` lalu pilih `esbuild` + `sharp`. |
| `curl: (7) Failed to connect to play.creativeps.eu:443` | Jaringan/DNS Anda tidak menjangkau CreativePS. Pakai URL mirror GitHub (langkah 2), atau coba `ipconfig /flushdns`, pin IP Cloudflare (`curl --resolve play.creativeps.eu:443:104.21.79.160 ...`), atau VPN. |
| `ReGrowtopia-1.52.data` 404 / versi client berubah | CreativePS sudah menghapus versi 1.52; client sekarang 1.53. Script sync mendeteksi versi otomatis — jalankan `pnpm sync:client:force`, lalu unduh paket data versi baru sesuai keluaran script. |
| "This build needs HTTPS (or localhost) and the server headers …" | Header COOP/COEP tidak aktif di `/play`. Di Netlify/Cloudflare sudah diatur `public/_headers`; hosting lain perlu konfigurasi manual. |
| Game terbuka tapi "Can't connect to Creative Growtopia servers" | `server_data.php` mengarah ke host/port yang salah, atau bridge GrowServer tidak berjalan. Cek `PUBLIC_GAME_HOST`/`PUBLIC_GAME_PORT` dan log GrowServer. |
| Gagal mengunduh data (341 MB) | File `ReGrowtopia-<versi>.data` belum ada: lokal → unduh ke `public/play/` (langkah 2); produksi → set `PUBLIC_DATA_URL` dan pastikan Caddy menyajikannya dengan CORS. |
| Panel status offline | GrowServer mati, `PUBLIC_STATUS_URL` salah, atau endpoint `/status` tidak bisa diakses publik. |
| Login ditolak ("Invalid GrowID or password") | Akun belum terdaftar (daftar lewat tautan Daftar) atau password salah. |
| Desktop client (exe/apk) tidak bisa connect | Alur desktop tidak berubah — cek hosts file dan `growtopia1.com` seperti di README GrowServer. |
