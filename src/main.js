import './style.css';
import { removeBackground } from '@imgly/background-removal';
import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, HeadingLevel } from 'docx';

const $ = id => document.getElementById(id);
let file = null, img = null, tool = 'remove', output = null, outName = 'maya-result.png';

const info = {
  remove: ['Hapus background', 'Hilangkan latar belakang foto dengan AI.', 'PNG OUTPUT'],
  compress: ['Kompres gambar', 'Kurangi ukuran file dengan mengatur kualitas.', 'JPG / WEBP'],
  resize: ['Ubah resolusi', 'Atur dimensi gambar sesuai kebutuhan.', 'CUSTOM SIZE'],
  background: ['Ganti background', 'Hapus latar belakang lalu ganti warna.', 'COLOR BG']
};

function status(message, kind = '') {
  $('status').textContent = message;
  $('status').className = 'status ' + kind;
}
function size(bytes) {
  return bytes < 1048576 ? Math.round(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(2) + ' MB';
}
function setTool(nextTool) {
  tool = nextTool;
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === nextTool));
  Object.keys(info).forEach(k => $('settings-' + k).classList.toggle('hide', k !== nextTool));
  $('tool-title').textContent = info[nextTool][0];
  $('tool-desc').textContent = info[nextTool][1];
  $('format-tag').textContent = info[nextTool][2];
  $('process').textContent = ({
    remove: 'Hapus background →',
    compress: 'Kompres gambar →',
    resize: 'Ubah resolusi →',
    background: 'Ganti background →'
  })[nextTool];
  $('result').classList.add('hide');
}
document.querySelectorAll('.tool').forEach(b => b.onclick = () => setTool(b.dataset.tool));
document.querySelectorAll('.nav').forEach(b => b.onclick = () => {
  document.querySelectorAll('.nav').forEach(x => x.classList.toggle('active', x === b));
  const imagePage = b.dataset.page === 'image';
  $('image-page').classList.toggle('hide', !imagePage);
  $('docs-page').classList.toggle('hide', imagePage);
  $('heading').textContent = imagePage ? 'Image Studio' : 'Document Studio';
  $('crumb').textContent = imagePage ? 'IMAGE STUDIO' : 'DOCUMENT STUDIO';
});

$('pick').onclick = () => $('file').click();
$('file').onchange = e => load(e.target.files[0]);
$('replace').onclick = reset;

function load(selectedFile) {
  if (!selectedFile) return;
  if (!selectedFile.type.startsWith('image/')) return status('File bukan gambar.', 'error');
  if (selectedFile.size > 25 * 1024 * 1024) return status('Ukuran maksimal 25 MB.', 'error');

  file = selectedFile;
  output = null;
  const url = URL.createObjectURL(selectedFile);
  $('image-preview').src = url;
  $('filename').textContent = selectedFile.name;
  $('meta').textContent = `${selectedFile.type} · ${size(selectedFile.size)}`;
  $('drop').classList.add('hide');
  $('preview').classList.remove('hide');
  $('process').disabled = false;
  $('result').classList.add('hide');

  const previewImage = new Image();
  previewImage.onload = () => {
    img = previewImage;
    $('width').value = previewImage.naturalWidth;
    $('height').value = previewImage.naturalHeight;
  };
  previewImage.onerror = () => status('Gambar tidak dapat dibaca. Coba file lain.', 'error');
  previewImage.src = url;
  status('Gambar siap diproses.');
}

function reset() {
  file = img = output = null;
  $('file').value = '';
  $('drop').classList.remove('hide');
  $('preview').classList.add('hide');
  $('process').disabled = true;
  $('result').classList.add('hide');
  status('Pilih gambar untuk memulai.');
}

$('drop').ondragover = e => { e.preventDefault(); $('drop').classList.add('drag'); };
$('drop').ondragleave = () => $('drop').classList.remove('drag');
$('drop').ondrop = e => {
  e.preventDefault();
  $('drop').classList.remove('drag');
  load(e.dataTransfer.files[0]);
};
$('quality').oninput = e => $('qval').textContent = e.target.value + '%';

for (const button of document.querySelectorAll('[data-width]')) {
  button.onclick = () => {
    if (!img) return;
    const targetWidth = +button.dataset.width;
    const ratio = Math.min(1, targetWidth / Math.max(img.width, img.height));
    $('width').value = Math.round(img.width * ratio);
    $('height').value = Math.round(img.height * ratio);
  };
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Gagal membuat gambar.')), type, quality);
  });
}
function canvasFor(source, width = source.width, height = source.height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas tidak tersedia di browser ini.');
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

/*
 * Android WebView dengan memori terbatas dapat gagal ketika model AI
 * menerima foto resolusi sangat besar. Buat salinan maksimal 1280px
 * untuk inferensi; file asli tidak diubah.
 */
async function prepareImageForAI(sourceFile) {
  const bitmap = await createImageBitmap(sourceFile);
  const maxEdge = 1280;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) {
    bitmap.close?.();
    return sourceFile;
  }
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close?.();
    throw new Error('Canvas tidak tersedia untuk menyiapkan gambar.');
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return await canvasBlob(canvas, 'image/png');
}

function progressLabel(key, current, total) {
  const stage = String(key || '').toLowerCase();
  const percent = total > 0 ? Math.min(100, Math.round(current / total * 100)) : 0;

  if (stage.includes('compute') || stage.includes('inference') || stage.includes('mask') || stage.includes('encode')) {
    const stageName = stage.includes('inference') ? 'AI sedang mengenali objek'
      : stage.includes('mask') ? 'Menyempurnakan tepi objek'
      : stage.includes('encode') ? 'Menyusun gambar hasil'
      : 'Menjalankan mesin AI';
    status(`${stageName}... ${percent}%`);
    return;
  }

  if (percent >= 100) {
    status('Model selesai dimuat. Menjalankan penghapusan background...');
  } else {
    status(`Mengunduh komponen AI: ${percent}%`);
  }
}

async function removeBgLocally(inputFile) {
  status('Menyiapkan gambar untuk AI...');
  const optimizedFile = await prepareImageForAI(inputFile);
  status('Memuat model AI ringan (pertama kali dapat memerlukan waktu)...');

  /*
   * isnet_quint8 adalah model quantized yang lebih kecil.
   * CPU dipilih agar tidak bergantung pada dukungan WebGPU Android WebView.
   */
  const config = {
    model: 'isnet_quint8',
    device: 'cpu',
    debug: true,
    progress: progressLabel
  };

  return await removeBackground(optimizedFile, config);
}

$('process').onclick = async () => {
  if (!file) return;
  $('process').disabled = true;
  $('result').classList.add('hide');

  try {
    let extension = 'png';
    let blob;

    if (tool === 'remove' || tool === 'background') {
      const transparent = await removeBgLocally(file);

      if (!(transparent instanceof Blob) || transparent.size === 0) {
        throw new Error('Mesin AI tidak menghasilkan gambar. Coba gambar lain atau browser Chrome.');
      }

      if (tool === 'remove') {
        const format = $('remove-format').value;
        if (format === 'image/png') {
          blob = transparent;
        } else {
          const bitmap = await createImageBitmap(transparent);
          blob = await canvasBlob(canvasFor(bitmap), format, 0.92);
          bitmap.close?.();
          extension = 'webp';
        }
      } else {
        status('Mengganti background dengan warna pilihan...');
        const foreground = await createImageBitmap(transparent);
        const canvas = document.createElement('canvas');
        canvas.width = foreground.width;
        canvas.height = foreground.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas tidak tersedia untuk mengganti background.');
        context.fillStyle = $('bgcolor').value;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(foreground, 0, 0);
        foreground.close?.();
        blob = await canvasBlob(canvas, 'image/png');
      }
    } else if (tool === 'compress') {
      const format = $('compress-format').value;
      blob = await canvasBlob(canvasFor(img), format, +$('quality').value / 100);
      extension = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
    } else {
      const width = Math.max(1, +$('width').value || 1280);
      let height = Math.max(1, +$('height').value || 720);
      if ($('ratio').checked) height = Math.round(width * img.naturalHeight / img.naturalWidth);
      blob = await canvasBlob(canvasFor(img, width, height), 'image/png');
    }

    output = blob;
    outName = `maya-${tool}-result.${extension}`;
    $('result-info').textContent = `${outName} · ${size(blob.size)}`;
    $('result').classList.remove('hide');
    status('Selesai! Hasil siap diunduh.', 'success');
  } catch (error) {
    console.error('[Maya Tools] Background/image processing error:', error);
    const message = error?.message || String(error) || 'Terjadi kesalahan tidak diketahui.';
    status(`Gagal memproses: ${message}`, 'error');
  } finally {
    $('process').disabled = false;
  }
};

$('download').onclick = () => {
  if (!output) return;
  const url = URL.createObjectURL(output);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = outName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

function safe(name) {
  return (name || 'dokumen-maya').toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-|-$/g, '') || 'dokumen-maya';
}
$('pdf').onclick = () => {
  const title = $('doc-title').value || 'Dokumen Maya';
  const body = $('doc-body').value || '';
  const pdf = new jsPDF();
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(title, 18, 22);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  const lines = pdf.splitTextToSize(body, 174);
  let y = 34;
  for (const line of lines) {
    if (y > 280) { pdf.addPage(); y = 20; }
    pdf.text(line, 18, y);
    y += 6;
  }
  pdf.save(safe(title) + '.pdf');
  $('doc-status').textContent = 'PDF berhasil dibuat.';
};
$('docx').onclick = async () => {
  try {
    const title = $('doc-title').value || 'Dokumen Maya';
    const body = $('doc-body').value || '';
    const doc = new Document({
      sections: [{
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
          ...body.split(/\n/).map(line => new Paragraph(line || ' '))
        ]
      }]
    });
    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safe(title) + '.docx';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $('doc-status').textContent = 'DOCX berhasil dibuat.';
  } catch (error) {
    $('doc-status').textContent = 'Gagal membuat DOCX: ' + error.message;
  }
};
