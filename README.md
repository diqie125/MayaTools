# Maya Tools

Project web tools terpisah untuk Maya AI. Versi awal menggunakan pemrosesan browser (client-side), tanpa VPS, database, atau backend yang harus terus hidup.

## Fitur
- Hapus background AI menggunakan `@imgly/background-removal`.
- Kompres JPG/PNG/WebP.
- Resize gambar dengan preset HD dan Full HD.
- Hapus background lalu ganti dengan warna solid.
- Membuat PDF dan DOCX dari teks.

## Deploy gratis ke Vercel
1. Buat repository GitHub baru bernama `maya-tools`.
2. Upload seluruh isi folder ini ke repository (jangan upload `node_modules`).
3. Buka https://vercel.com/ lalu pilih **Add New → Project**.
4. Import repository tersebut.
5. Framework Preset: **Vite**.
6. Build Command: `npm run build`.
7. Output Directory: `dist`.
8. Klik **Deploy**. Tidak perlu Environment Variables.

## Menjalankan lokal
Memerlukan Node.js 20+:

```bash
npm install
npm run dev
```

## Catatan
- Ini website statis, bukan backend/server pribadi.
- Pengolahan gambar, PDF, dan DOCX berjalan di browser.
- Model penghapus background diunduh ketika pertama kali digunakan. Butuh internet dan bisa cukup besar. Kinerja bergantung perangkat, RAM, browser/WebView, dan dukungan WebAssembly/WebGPU.
- Foto tidak dikirim ke server Maya Tools oleh aplikasi ini. Model AI diambil dari infrastruktur library pihak ketiga.
- Uji dahulu di Chrome Android. Android WebView mungkin memiliki batas memori atau kompatibilitas berbeda.
- Untuk menghubungkan ke Maya AI, kita perlu menambahkan modul integrasi/bridge. URL website saja belum membuat aplikasi chat bisa memanggil fungsi JavaScript di dalamnya secara otomatis.


## Perbaikan 1.0.1
- Model background removal dipin ke 1.5.6 dan memakai `isnet_quint8` yang lebih kecil.
- Inferensi dipaksa menggunakan CPU agar tidak bergantung pada WebGPU.
- Gambar besar diskalakan maksimal 1280px sebelum inferensi untuk mengurangi tekanan RAM.
- Status progres membedakan pemuatan model dan tahapan komputasi.
