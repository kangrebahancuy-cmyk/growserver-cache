/**
 * Konfigurasi situs GrowServer.
 *
 * Semua nilai bisa dioverride lewat environment variables (lihat .env.example).
 * Default diarahkan ke GrowServer lokal (127.0.0.1) supaya `pnpm dev`
 * langsung bisa dipakai untuk tes lokal.
 */
const env = import.meta.env;

export const SITE_CONFIG = {
  /** Nama server yang tampil di website */
  serverName: env.PUBLIC_SERVER_NAME || "GrowServer",

  /** Host publik GrowServer (dipakai di server_data.php) */
  gameHost: env.PUBLIC_GAME_HOST || "127.0.0.1",

  /** Port publik GrowServer (443 di produksi lewat Caddy, 17903 untuk lokal) */
  gamePort: env.PUBLIC_GAME_PORT || "17903",

  /** Halaman login GrowID di server */
  loginUrl: env.PUBLIC_LOGIN_URL || "http://127.0.0.1:17901/login",

  /** Halaman pendaftaran GrowID di server */
  registerUrl: env.PUBLIC_REGISTER_URL || env.PUBLIC_LOGIN_URL || "http://127.0.0.1:17901/register",

  /** Endpoint status server (GET /status di https-server GrowServer) */
  statusUrl: env.PUBLIC_STATUS_URL || "http://127.0.0.1:17900/status",

  /**
   * URL file data 341 MB di VPS. Kosong = file dicari di origin yang sama
   * (public/play/ReGrowtopia-<versi>.data, untuk tes lokal). Versi mengikuti
   * client yang disinkronkan scripts/sync-client.mjs.
   */
  dataUrl: env.PUBLIC_DATA_URL || "",

  /**
   * Override penuh URL WebSocket. Kosong = client memakai server|host:port
   * dari server_data.php (perilaku default, disarankan untuk produksi).
   */
  websocketUrl: env.PUBLIC_WEBSOCKET_URL || "",

  /**
   * URL WebSocket untuk dev lokal (ws:// tanpa TLS). Hanya dipakai saat
   * `astro dev` — build produksi selalu memakai konfigurasi di atas.
   */
  devWebsocketUrl: env.PUBLIC_DEV_WEBSOCKET_URL || "ws://127.0.0.1:17903/",
} as const;

/** Konten server_data.php yang dibaca web client ReGrowtopia. */
export function buildServerData(): string {
  return [
    `server|${SITE_CONFIG.gameHost}`,
    `port|${SITE_CONFIG.gamePort}`,
    `loginurl|${SITE_CONFIG.loginUrl}`,
    "meta|GrowServer_0",
    "RTENDMARKERBS1001",
    "",
  ].join("\n");
}
