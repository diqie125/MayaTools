# Maya Tools Remote API

The file `public/maya-tools-api.js` exposes browser-side image tools for Maya AI. After deploying this project, it is available at:

`https://YOUR-VERCEL-DOMAIN/maya-tools-api.js`

Maya loads it dynamically with `import()` only when an image-processing command is requested. Processing happens locally in the user's WebView; the image is not uploaded to a Maya backend. The first background-removal run downloads the AI model and can take around a minute. Subsequent runs may be faster because the browser can cache model assets.

v1.3.0: berkas model AI disimpan ke IndexedDB (diunduh sekali; hanya hilang bila data aplikasi dihapus). Ekspor tambahan: `modelCacheInfo`, `clearModelCache`.
v1.2.0: aman dijalankan di Web Worker (OffscreenCanvas), progres unduhan model tidak lagi turun ke 0.

Exports: `removeBackground`, `compressImage`, `resizeImage`, `replaceBackground`, `modelCacheInfo`, `clearModelCache`.
