// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // Web client ReGrowtopia memuat file-nya dengan path relatif
  // (WebLoaderData/..., ReGrowtopia-1.52.js/.data), jadi halaman play harus
  // diakses di /play/ (dengan trailing slash). Mode 'always' membuat dev
  // server otomatis mengarahkan /play -> /play/. Di produksi, redirect
  // serupa diatur di public/_redirects (Netlify) dan vercel.json.
  trailingSlash: 'always',
  // Header cross-origin isolation hanya dibutuhkan di halaman /play (web
  // client memakai SharedArrayBuffer). Di produksi header ini disajikan
  // host statis (lihat public/_headers dan vercel.json); untuk dev server
  // kita set lewat vite.server.headers.
  vite: {
    server: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },
  },
});
