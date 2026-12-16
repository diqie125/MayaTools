# Maya Tools — ClearBackdrop API + Local fallback

## Environment Variable wajib

Di Vercel buka **Project → Settings → Environment Variables**, lalu tambahkan:

- Name: `CLEARBACKDROP_API_KEY`
- Value: API key ClearBackdrop milikmu
- Environment: Production (tambahkan Preview/Development juga bila diperlukan)

Simpan lalu lakukan **Redeploy**. Jangan menaruh API key di `public/`, `src/`, aplikasi Android, atau file yang dikirim ke pengguna.

## Alur penghapusan background

1. Maya mengirim gambar ke `/api/clearbackdrop` di domain Maya Tools.
2. Vercel meneruskan gambar ke `https://clearbackdrop.com/api/v1/remove-background` dengan header `X-API-Key` dari Environment Variable.
3. Jika sisa kuota per jam `X-RateLimit-Remaining` <= 10, Maya memberi peringatan tetapi tetap menyelesaikan permintaan lewat API.
4. Jika ClearBackdrop mengembalikan HTTP 429, Maya memberi tahu pengguna dan otomatis menjalankan `@imgly/background-removal` secara lokal.
5. Jika layanan API tidak dapat dijangkau atau mengembalikan 5xx, Maya juga mencoba model lokal.
6. Jika model lokal belum tersimpan di cache perangkat, progres unduhan ditampilkan. Setelah selesai, hasil diproses tanpa mengulang permintaan API.

Kesalahan API key (401/403) tidak dialihkan diam-diam ke model lokal; Maya menampilkan instruksi untuk memperbaiki Environment Variable.

## Batas ClearBackdrop

Dokumentasi saat integrasi: upload maksimum 15 MB di sisi ClearBackdrop. Karena batas payload Vercel, gambar yang lebih besar dari 4 MB dioptimalkan di perangkat menjadi WebP sebelum dikirim; gambar yang tetap melewati batas gateway dialihkan ke model lokal. Free key: 80 gambar/hari dan 40/jam. Header `X-RateLimit-Remaining` menunjukkan sisa kuota per jam; status 429 menandakan batas telah tercapai.

## Endpoint

- `POST /api/clearbackdrop` — proxy aman untuk menghapus background.
- `GET` tidak disediakan pada endpoint proxy ini.
- `GET https://clearbackdrop.com/api/v1/quota` tersedia langsung di ClearBackdrop untuk pemeriksaan kuota manual.

Setelah deploy, Maya Android memuat `https://mayatools.vercel.app/maya-tools-api.js`.
