@echo off
setlocal
REM ============================================================
REM  growserver-cache kit - web client mandiri + bangun .data lokal
REM  Jalankan dari folder root repo growserver-cache.
REM ============================================================
set "BASE=https://raw.githubusercontent.com/kangrebahancuy-cmyk/play.creativeps.eu/main/growserver-cache-kit/files"
cd /d "%~dp0"
echo [1/3] Mengunduh file kit dari GitHub...
curl -fsSL -o ".gitignore" "%BASE%/.gitignore"
curl -fsSL -o ".env.example" "%BASE%/.env.example"
curl -fsSL -o "package.json" "%BASE%/package.json"
curl -fsSL -o "README.md" "%BASE%/README.md"
curl -fsSL -o "public\_headers" "%BASE%/public/_headers"
if not exist "scripts" mkdir "scripts"
curl -fsSL -o "scripts\build-data.mjs" "%BASE%/scripts/build-data.mjs"
curl -fsSL -o "scripts\capture-client.mjs" "%BASE%/scripts/capture-client.mjs"
curl -fsSL -o "scripts\sync-assets.mjs" "%BASE%/scripts/sync-assets.mjs"
curl -fsSL -o "scripts\sync-client.mjs" "%BASE%/scripts/sync-client.mjs"
if not exist ".github\workflows" mkdir ".github\workflows"
curl -fsSL -o ".github\workflows\sync-client.yml" "%BASE%/workflow/sync-client.yml"
if not exist "scripts\sync-client.mjs" (
  echo.
  echo GAGAL mengunduh. Cek koneksi internet lalu jalankan ulang setup.cmd,
  echo atau unduh manual dari:
  echo https://github.com/kangrebahancuy-cmyk/play.creativeps.eu/tree/main/growserver-cache-kit
  exit /b 1
)
echo [2/3] Membuat .env lokal - default GrowServer di 127.0.0.1...
if not exist ".env" copy ".env.example" ".env" >nul
echo [3/3] Selesai! Sekarang jalankan perintah berikut satu per satu:
echo.
echo   git add .
echo   git commit -m "kit: web client mandiri + bangun data lokal"
echo   git push
echo.
echo Lalu buka https://github.com/kangrebahancuy-cmyk/growserver-cache/actions
echo dan tunggu Action "Sync web client cache" selesai - tanda hijau.
echo Setelah hijau, jalankan:
echo.
echo   git pull
echo   pnpm dev
echo.
echo pnpm dev otomatis MEMBANGUN file data 341 MB dari aset
echo public\growtopia - tanpa unduh dari creativeps.
endlocal
