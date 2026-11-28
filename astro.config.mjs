// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // Header cross-origin isolation hanya dibutuhkan di halaman /play (web client
  // ReGrowtopia memakai SharedArrayBuffer). Di produksi, header ini disajikan
  // oleh host statis (lihat public/_headers dan vercel.json). Untuk dev server,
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
