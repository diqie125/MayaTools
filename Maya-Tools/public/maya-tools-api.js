/* Maya Tools image API v2.0.0
 * ClearBackdrop is the primary background-removal engine.
 * IMG.LY runs locally only when the API quota is exhausted or the service is unavailable.
 */
import { removeBackground as imglyRemoveBackground } from 'https://esm.sh/@imgly/background-removal@1.5.6?bundle';

const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const VERCEL_UPLOAD_TARGET = 4 * 1024 * 1024;
const CLEARBACKDROP_ENDPOINT = 'https://mayatools.vercel.app/api/clearbackdrop';
const FALLBACK_REASON = 'Kuota ClearBackdrop sudah habis. Maya beralih ke model AI lokal.';

function report(onProgress, stage, message, percent) {
  if (typeof onProgress === 'function') onProgress({ stage, message, percent: Number.isFinite(percent) ? percent : null });
}
function validate(file) {
  if (!(file instanceof Blob) || !file.type || !file.type.startsWith('image/')) throw new Error('Lampirkan file gambar terlebih dahulu.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('Ukuran gambar maksimal 15 MB untuk ClearBackdrop.');
}
function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = e => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}
function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Gagal membuat file gambar.')), type, quality));
}
function drawToCanvas(source, width, height) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error('Canvas tidak tersedia di perangkat ini.');
  ctx.drawImage(source, 0, 0, width, height); return canvas;
}

async function prepareApiUpload(file, onProgress) {
  if (file.size <= VERCEL_UPLOAD_TARGET) return file;
  report(onProgress, 'prepare', 'Mengoptimalkan ukuran gambar untuk koneksi API...', null);
  const bitmap = await loadBitmap(file);
  const canvas = drawToCanvas(bitmap, bitmap.width, bitmap.height);
  // WebP retains transparency and is accepted by ClearBackdrop.
  for (const quality of [0.92, 0.86, 0.80, 0.74, 0.68]) {
    const compressed = await canvasBlob(canvas, 'image/webp', quality);
    if (compressed.size <= VERCEL_UPLOAD_TARGET) return compressed;
  }
  throw new Error('Gambar terlalu besar untuk dikirim melalui API. Coba gunakan gambar dengan ukuran file lebih kecil.');
}

async function removeWithClearBackdrop(file, onProgress) {
  report(onProgress, 'api', 'Menghubungkan ke ClearBackdrop API...', null);
  let apiFile;
  try { apiFile = await prepareApiUpload(file, onProgress); }
  catch (err) { err.useLocalFallback = true; err.fallbackMessage = 'Gambar terlalu besar untuk gateway API. Maya beralih ke model AI lokal.'; throw err; }
  const form = new FormData();
  form.append('image', apiFile, apiFile === file ? (file.name || 'maya-image') : 'maya-optimized.webp');
  let response;
  try {
    response = await fetch(CLEARBACKDROP_ENDPOINT, { method: 'POST', body: form });
  } catch (err) {
    err.useLocalFallback = true;
    err.fallbackMessage = 'ClearBackdrop tidak dapat dijangkau. Maya beralih ke model AI lokal.';
    throw err;
  }

  const remaining = Number(response.headers.get('X-RateLimit-Remaining'));
  if (Number.isFinite(remaining) && remaining >= 0 && remaining <= 10) {
    report(onProgress, 'quota-warning', `Kuota ClearBackdrop hampir habis (tersisa sekitar ${remaining} permintaan per jam). Maya masih menggunakan API untuk proses ini.`, null);
  }

  if (response.status === 429 || response.status === 413) {
    const err = new Error(FALLBACK_REASON);
    err.useLocalFallback = true;
    if (response.status === 413) err.fallbackMessage = 'Ukuran kiriman melewati batas gateway. Maya beralih ke model AI lokal.';
    throw err;
  }
  if (response.status >= 500) {
    const err = new Error('Layanan ClearBackdrop sedang bermasalah. Maya mencoba model AI lokal.');
    err.useLocalFallback = true;
    throw err;
  }
  if (!response.ok) {
    let detail = '';
    try { const data = await response.json(); detail = data.error || data.message || ''; } catch (_) {}
    if (response.status === 401 || response.status === 403) throw new Error('API key ClearBackdrop tidak valid atau aksesnya dicabut. Periksa Environment Variable CLEARBACKDROP_API_KEY di Vercel.');
    if (response.status === 413) throw new Error('Ukuran gambar melebihi batas ClearBackdrop (15 MB).');
    throw new Error(detail || `ClearBackdrop gagal (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  if (!blob || !blob.size) throw new Error('ClearBackdrop mengembalikan gambar kosong.');
  report(onProgress, 'api-done', 'Background berhasil dihapus menggunakan ClearBackdrop API.', 100);
  return blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' });
}

async function removeWithLocalModel(file, onProgress, reason) {
  report(onProgress, 'fallback', reason || FALLBACK_REASON, null);
  report(onProgress, 'model', 'Memeriksa model AI lokal...', null);
  const result = await imglyRemoveBackground(file, {
    device: 'cpu', model: 'isnet_quint8', output: { format: 'image/png', quality: 0.9 },
    progress: (key, current, total) => {
      const percent = total > 0 ? Math.round(current / total * 100) : null;
      report(onProgress, 'model', percent === null ? 'Menyiapkan model AI lokal...' : `Mengunduh model AI lokal: ${percent}%`, percent);
    }
  });
  report(onProgress, 'finalize', 'Menyusun hasil dari model lokal...', null);
  return result;
}

export async function removeBackground(file, { onProgress } = {}) {
  validate(file);
  report(onProgress, 'prepare', 'Menyiapkan gambar...', null);
  try {
    return await removeWithClearBackdrop(file, onProgress);
  } catch (err) {
    if (!err || !err.useLocalFallback) throw err;
    return await removeWithLocalModel(file, onProgress, err.fallbackMessage || err.message || FALLBACK_REASON);
  }
}

export async function compressImage(file, { format = 'image/jpeg', quality = 0.78, maxDimension = 1920, onProgress } = {}) {
  validate(file); report(onProgress, 'prepare', 'Membaca gambar...', null);
  const bitmap = await loadBitmap(file), scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = drawToCanvas(bitmap, Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  report(onProgress, 'process', 'Mengoptimalkan ukuran file...', null);
  const blob = await canvasBlob(canvas, format, Math.max(0.1, Math.min(1, quality)));
  report(onProgress, 'finalize', 'Menyiapkan file hasil...', null); return blob;
}
export async function resizeImage(file, { width = 1280, height = 720, keepRatio = true, onProgress } = {}) {
  validate(file); report(onProgress, 'prepare', 'Membaca dimensi gambar...', null);
  const bitmap = await loadBitmap(file); width = Math.max(1, Math.round(width)); height = Math.max(1, Math.round(height));
  if (keepRatio) height = Math.round(width * bitmap.height / bitmap.width);
  report(onProgress, 'process', 'Mengubah resolusi gambar...', null);
  const blob = await canvasBlob(drawToCanvas(bitmap, width, height), 'image/png');
  report(onProgress, 'finalize', 'Menyiapkan hasil...', null); return blob;
}
export async function replaceBackground(file, { color = '#ffffff', onProgress } = {}) {
  const transparent = await removeBackground(file, { onProgress });
  report(onProgress, 'process', 'Mengganti warna background...', null);
  const fg = await loadBitmap(transparent), canvas = document.createElement('canvas');
  canvas.width = fg.width; canvas.height = fg.height;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(fg, 0, 0);
  report(onProgress, 'finalize', 'Menyiapkan hasil...', null); return canvasBlob(canvas, 'image/png');
}
