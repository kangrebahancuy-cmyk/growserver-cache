# growserver-cache — Situs Web GrowServer

Situs web untuk GrowServer: landing page, panel status server, dan **web client ReGrowtopia** sehingga pemain bisa main langsung dari browser tanpa install apa pun.

```
Browser (situs ini, mis. https://growserver-cache.netlify.app)
 ├─ /                          landing page + panel status (GET /status GrowServer)
 ├─ /play                      web client ReGrowtopia (Emscripten/WASM)
 │   ├─ POST /growtopia/server_data.php   → alamat server (bridge wss)
 │   ├─ GET  /play/ReGrowtopia-<versi>.js/.wasm → client (self-hosted, di repo ini)
 │   ├─ GET  /play/ReGrowtopia-<versi>.data → paket aset 341 MB (dibangun lokal)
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

2. **Paket data 341 MB — TIDAK perlu diunduh.** `pnpm dev` membangunnya secara OTOMATIS dari aset `public/growtopia` yang sudah tersimpan di repo ini (asetnya disinkronkan byte-exact oleh Action "Sync web client cache"). Versi client saat ini **1.53**. Bila ingin membangun ulang manual:

   ```bash
   pnpm sync:data        # bangun ulang public/play/ReGrowtopia-1.53.data dari aset lokal
   ```

   File client lainnya (`.js`, `.wasm`, `WebLoaderData/`) juga **sudah tersimpan di repo ini** (`public/play/`) — jadi dev/build **tidak mengunduh apa pun dari internet**.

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
| `CLIENT_CACHE_BASE` | Sumber pemulihan file client | raw GitHub repo ini |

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

3. **Paket data 341 MB** — unduh sekali ke VPS dari **GitHub Release repo ini**:

   ```bash
   sudo mkdir -p /var/www/growserver-data
   sudo curl -L -C - -o /var/www/growserver-data/ReGrowtopia-1.53.data \
     https://github.com/kangrebahancuy-cmyk/growserver-cache/releases/download/client-v1.53/ReGrowtopia-1.53.data
   ```

   Ganti `1.53` sesuai versi client yang berlaku (lihat release terbaru di halaman Releases repo ini, atau jalankan `pnpm sync:client`).

4. Arahkan DNS `play.growserverku.com` (dan `login.` / `cdn.` bila dipakai) ke IP VPS, lalu jalankan `bun run start` (atau `start:local` untuk dev).

## File Web Client (Self-Hosted)

File client (`ReGrowtopia-<versi>.js`, `.wasm`, `WebLoaderData/`) **disimpan langsung di repo ini** (`public/play/`) dan disajikan same-origin oleh hosting statis — **dev, build, dan produksi tidak mengunduh apa pun dari CreativePS**.

- **Capture & commit otomatis**: GitHub Action [`sync-client.yml`](.github/workflows/sync-client.yml) menjalankan [`scripts/capture-client.mjs`](scripts/capture-client.mjs) yang mengunduh file client (sumber berurutan: repo sendiri → situs live CreativePS → mirror repo `play.creativeps.eu`), mem-patch `RTLoader.js` (override URL WebSocket untuk dev lokal), lalu meng-commit hasilnya ke `main`.
- **Mandiri secara default**: begitu file sudah ada di repo, Action berikutnya tidak menghubungi CreativePS sama sekali — versi lokal yang dipakai. Situs tetap jalan walau CreativePS mati.
- **Update versi manual**: saat CreativePS merilis versi baru (mis. 1.53 → 1.54), jalankan Action **"Sync web client cache"** dari tab Actions dengan input **force_latest** dicentang. File baru otomatis di-commit dan paket data barunya diterbitkan sebagai Release.
- **Paket data 341 MB tidak masuk git** (batas GitHub 100 MB/file), tapi **dibangun secara LOKAL** oleh [`scripts/build-data.mjs`](scripts/build-data.mjs) dari aset `public/growtopia`: metadata (daftar file + offset + sha256) tertanam di dalam `ReGrowtopia-<versi>.js`, dan file `.data` hanyalah konkatensi seluruh aset sesuai offset tersebut. Karena asetnya byte-exact, hasil bangunan lokal pun sha256-nya identik dengan paket resmi. Ini dijalankan otomatis oleh `pnpm dev` / `pnpm build` / `pnpm sync:data`.
- Action yang sama juga menerbitkan arsip `.data` sebagai **GitHub Release** (tag `client-v<versi>`) — berguna sebagai cadangan unduhan untuk VPS produksi (`PUBLIC_DATA_URL`). Catatan: URL release tidak menyertakan header CORS, jadi untuk dimainkan langsung dari browser tetap sediakan `PUBLIC_DATA_URL` dari VPS Anda.
- [`scripts/sync-client.mjs`](scripts/sync-client.mjs) (dijalankan otomatis sebelum `dev`/`build`) memverifikasi kelengkapan file, memulihkan yang hilang dari raw repo ini sendiri, membersihkan file versi lama, dan membuat `public/_redirects` + `public/_headers` sesuai versi.

## Struktur Penting

```
├── .github/workflows/sync-client.yml  Action: capture client + sinkron aset + release paket .data
├── scripts/capture-client.mjs         unduh client dari sumber eksternal (dipakai Action)
├── scripts/sync-client.mjs            verifikasi file + _redirects/_headers + build .data lokal
├── scripts/build-data.mjs             bangun paket .data dari aset public/growtopia (tanpa unduhan)
├── scripts/sync-assets.mjs            (runner) sinkronkan aset ke paket resmi — dipakai Action
├── src/config.ts                      konfigurasi pusat (env vars)
├── src/pages/index.astro              landing + panel status
├── src/pages/play.astro               halaman game (web client)
├── src/pages/growtopia/server_data.php.ts   endpoint server_data (GET/POST dev)
├── netlify/functions/server-data.mjs fungsi Netlify untuk server_data (semua metode)
├── api/server-data.js               fungsi Vercel (alternatif)
├── public/_headers                  COOP/COEP + cache (dibuat ulang oleh sync)
├── public/play/                     web client ReGrowtopia (di-commit oleh Action)
├── public/growtopia/                aset game byte-exact (di-commit oleh Action; sumber paket .data lokal)
├── netlify.toml / vercel.json       konfigurasi hosting
```

## Troubleshooting

| Gejala | Penyebab / solusi |
| --- | --- |
| `ERR_PNPM_IGNORED_BUILDS (esbuild, sharp)` saat `pnpm install` | pnpm 10 memblokir build script dependency. Sudah diizinkan lewat `pnpm.onlyBuiltDependencies` di `package.json` (pastikan `git pull`); bila masih muncul, jalankan `pnpm approve-builds` lalu pilih `esbuild` + `sharp`. |
| GitHub Action gagal mengunduh dari `play.creativeps.eu` | Situs CreativePS sedang tidak terjangkau. File client lama tetap aman di repo (situs tidak terpengaruh). Jalankan ulang Action lain waktu; untuk versi baru, centang `force_latest`. |
| Versi client berubah (mis. 1.53 → 1.54) | Jalankan Action "Sync web client cache" dengan `force_latest`, lalu `pnpm sync:data`, dan perbarui `PUBLIC_DATA_URL` di dashboard hosting ke versi baru. |
| "This build needs HTTPS (or localhost) and the server headers …" | Header COOP/COEP tidak aktif di `/play`. Di Netlify/Cloudflare sudah diatur `public/_headers`; hosting lain perlu konfigurasi manual. |
| Game terbuka tapi "Can't connect to Creative Growtopia servers" | `server_data.php` mengarah ke host/port yang salah, atau bridge GrowServer tidak berjalan. Cek `PUBLIC_GAME_HOST`/`PUBLIC_GAME_PORT` dan log GrowServer. |
| `curl` ke creativeps gagal `schannel: SEC_E_INTERNAL_ERROR` | Masalah TLS Windows (schannel), bukan masalah repo. Repo ini tidak butuh creativeps — paket data dibangun lokal dari `public/growtopia`. Bila tetap perlu file dari creativeps, unduh lewat browser. |
| Gagal membangun data ("aset belum lengkap") | Aset `public/growtopia` belum byte-exact — jalankan Action "Sync web client cache" lalu `git pull`, baru `pnpm sync:data`. Cadangan: unduh `.data` dari GitHub Release repo ini. |
| Panel status offline | GrowServer mati, `PUBLIC_STATUS_URL` salah, atau endpoint `/status` tidak bisa diakses publik. |
| Login ditolak ("Invalid GrowID or password") | Akun belum terdaftar (daftar lewat tautan Daftar) atau password salah. |
| Desktop client (exe/apk) tidak bisa connect | Alur desktop tidak berubah — cek hosts file dan `growtopia1.com` seperti di README GrowServer. |
