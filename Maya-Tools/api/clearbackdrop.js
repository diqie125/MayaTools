// Vercel Serverless Function: keeps CLEARBACKDROP_API_KEY on the server.
export const config = { api: { bodyParser: false } };
const API_URL = 'https://clearbackdrop.com/api/v1/remove-background';
const MAX_BYTES = 15 * 1024 * 1024;

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-Cache, X-Model-Used');
  res.setHeader('Cache-Control', 'no-store');
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size > MAX_BYTES + 1024 * 1024) { reject(new Error('Ukuran upload terlalu besar.')); req.destroy(); return; } chunks.push(chunk); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function extractImage(body, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) throw new Error('Format multipart tidak valid.');
  const boundary = Buffer.from('--' + (match[1] || match[2]));
  let cursor = 0;
  while ((cursor = body.indexOf(boundary, cursor)) !== -1) {
    cursor += boundary.length;
    if (body[cursor] === 45 && body[cursor + 1] === 45) break;
    if (body[cursor] === 13 && body[cursor + 1] === 10) cursor += 2;
    const headerEnd = body.indexOf(Buffer.from('\r\n\r\n'), cursor);
    if (headerEnd < 0) break;
    const headers = body.subarray(cursor, headerEnd).toString('utf8');
    const dataStart = headerEnd + 4;
    let dataEnd = body.indexOf(boundary, dataStart);
    if (dataEnd < 0) break;
    if (dataEnd >= 2 && body[dataEnd - 2] === 13 && body[dataEnd - 1] === 10) dataEnd -= 2;
    if (/name="image"/i.test(headers)) {
      const filenameMatch = /filename="([^"]*)"/i.exec(headers);
      const typeMatch = /content-type:\s*([^\r\n]+)/i.exec(headers);
      const bytes = body.subarray(dataStart, dataEnd);
      if (!bytes.length) throw new Error('File gambar kosong.');
      if (bytes.length > MAX_BYTES) throw new Error('Ukuran gambar maksimal 15 MB.');
      return { bytes, filename: filenameMatch ? filenameMatch[1] : 'maya-image', mime: typeMatch ? typeMatch[1].trim() : 'application/octet-stream' };
    }
    cursor = dataEnd + 2;
  }
  throw new Error('File gambar tidak ditemukan pada permintaan.');
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const apiKey = process.env.CLEARBACKDROP_API_KEY;
  if (!apiKey) return res.status(424).json({ error: 'CLEARBACKDROP_API_KEY belum dipasang di Vercel Environment Variables.' });
  try {
    const raw = await readBody(req);
    const image = extractImage(raw, req.headers['content-type']);
    const form = new FormData();
    form.append('image', new Blob([image.bytes], { type: image.mime }), image.filename);
    const upstream = await fetch(API_URL, { method: 'POST', headers: { 'X-API-Key': apiKey }, body: form });
    ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'X-Cache', 'X-Model-Used'].forEach(name => {
      const value = upstream.headers.get(name); if (value !== null) res.setHeader(name, value);
    });
    if (!upstream.ok) {
      const body = await upstream.text(); let message = body;
      try { const parsed = JSON.parse(body); message = parsed.error || parsed.message || body; } catch (_) {}
      return res.status(upstream.status).json({ error: message || `ClearBackdrop HTTP ${upstream.status}` });
    }
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', upstream.headers.get('Content-Type') || 'image/png');
    res.setHeader('Content-Length', String(buffer.length));
    return res.status(200).send(buffer);
  } catch (error) {
    console.error('ClearBackdrop proxy error:', error);
    return res.status(400).json({ error: error.message || 'Permintaan gambar tidak valid.' });
  }
}
