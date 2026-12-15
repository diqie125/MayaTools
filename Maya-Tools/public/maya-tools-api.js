/* Maya Tools remote API v1.2.0 — all image processing runs in the caller's browser/WebView. */
import { removeBackground as imglyRemoveBackground } from 'https://esm.sh/@imgly/background-removal@1.5.6?bundle';

const MAX_INPUT_BYTES = 25 * 1024 * 1024;
function report(onProgress, stage, message, percent) {
  if (typeof onProgress === 'function') onProgress({ stage, message, percent: Number.isFinite(percent) ? percent : null });
}
function loadBitmap(file) {
  return createImageBitmap(file).catch(() => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = e => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  }));
}
/* Canvas aman untuk Web Worker: memakai document bila ada, kalau tidak OffscreenCanvas. */
function makeCanvas(width, height) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  throw new Error('Canvas tidak tersedia di perangkat ini.');
}
function canvasBlob(canvas, type, quality) {
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Gagal membuat file gambar.')), type, quality));
}
function drawToCanvas(source, width, height) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error('Canvas tidak tersedia di perangkat ini.');
  ctx.drawImage(source, 0, 0, width, height); return canvas;
}
function validate(file) {
  if (!(file instanceof Blob) || !file.type.startsWith('image/')) throw new Error('Lampirkan file gambar terlebih dahulu.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('Ukuran gambar maksimal 25 MB.');
}
export async function removeBackground(file, { onProgress } = {}) {
  validate(file);
  report(onProgress, 'prepare', 'Menyiapkan gambar...', null);
  report(onProgress, 'model', 'Memuat model AI. Proses pertama bisa memerlukan waktu...', 0);
  const files = {}; let maxPercent = 0;
  const result = await imglyRemoveBackground(file, {
    device: 'cpu', model: 'isnet_quint8', output: { format: 'image/png', quality: 0.9 },
    progress: (key, current, total) => {
      if (String(key).startsWith('compute:')) { report(onProgress, 'process', 'Memproses gambar di perangkat...', null); return; }
      files[key] = { current, total };
      let cur = 0, tot = 0;
      for (const k in files) { cur += files[k].current || 0; tot += files[k].total || 0; }
      if (tot <= 0) { report(onProgress, 'model', 'Mengunduh model AI...', null); return; }
      maxPercent = Math.max(maxPercent, Math.min(100, Math.round(cur / tot * 100)));
      report(onProgress, 'model', `Mengunduh model AI: ${maxPercent}%`, maxPercent);
    }
  });
  report(onProgress, 'finalize', 'Menyusun hasil transparan...', null);
  return result;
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
  const fg = await loadBitmap(transparent), canvas = makeCanvas(fg.width, fg.height);
  const ctx = canvas.getContext('2d'); ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(fg, 0, 0);
  report(onProgress, 'finalize', 'Menyiapkan hasil...', null); return canvasBlob(canvas, 'image/png');
}
