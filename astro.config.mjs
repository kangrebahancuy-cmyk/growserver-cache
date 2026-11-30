// @ts-check
import { defineConfig } from 'astro/config';

// Header cross-origin isolation hanya dibutuhkan di halaman /play (web client
// memakai SharedArrayBuffer, sehingga dokumennya harus crossOriginIsolated).
// Di produksi header ini disajikan host statis (lihat public/_headers dan
// vercel.json).
//
// Di dev server, vite.server.headers TIDAK berlaku untuk halaman HTML yang
// dirender Astro — hanya untuk file statis yang disajikan Vite (hasil uji di
// Astro 5.18: /play/ tidak menerima header apa pun dari vite.server.headers,
// sedangkan /play/RTLoader.js menerima). Karena itu header dipasang lewat
// middleware plugin Vite yang berjalan sebelum handler dev Astro merender
// halaman; enforce 'pre' memastikan middleware ini terdaftar paling awal.
const coopCoepForPlay = () => ({
  name: 'play-coop-coep',
  enforce: 'pre',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = req.url ?? '';
      if (url === '/play' || url === '/play/' || url.startsWith('/play/') || url.startsWith('/play?')) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      }
      next();
    });
  },
});

// https://astro.build/config
export default defineConfig({
  // Web client ReGrowtopia memuat file-nya dengan path relatif
  // (WebLoaderData/..., ReGrowtopia-<versi>.js/.data), jadi halaman play harus
  // diakses di /play/ (dengan trailing slash). Di produksi, redirect
  // /play -> /play/ diatur di public/_redirects (Netlify) dan vercel.json.
  // Dev server Astro tidak me-redirect /play, jadi buka /play/ langsung.
  trailingSlash: 'always',
  vite: {
    plugins: [coopCoepForPlay()],
  },
});
